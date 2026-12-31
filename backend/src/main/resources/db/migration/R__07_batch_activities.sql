CREATE OR REPLACE FUNCTION fn_validate_activity_batch(
 p_actor uuid, p_type text, p_results jsonb, p_lat double precision, p_lng double precision, p_today date
) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE r jsonb;
BEGIN
 IF jsonb_typeof(p_results) IS DISTINCT FROM 'array' OR jsonb_array_length(p_results) = 0 THEN
  RAISE EXCEPTION 'Pilih minimal satu lead.' USING ERRCODE='P0400';
 END IF;
 IF (SELECT count(*) <> count(DISTINCT x->>'leadId') FROM jsonb_array_elements(p_results) x) THEN
  RAISE EXCEPTION 'Lead tidak boleh duplikat.' USING ERRCODE='P0400';
 END IF;
 FOR r IN SELECT * FROM jsonb_array_elements(p_results) LOOP
  IF nullif(r->>'leadId','') IS NULL OR nullif(r->>'activityResultId','') IS NULL THEN
   RAISE EXCEPTION 'Lead dan hasil aktivitas wajib diisi.' USING ERRCODE='P0400';
  END IF;
  PERFORM fn_validate_followup_preflight(p_actor,(r->>'leadId')::uuid,p_type,r->>'activityResultId',p_lat,p_lng,p_today);
  IF nullif(r->>'nextActionDate','')::date < p_today THEN
   RAISE EXCEPTION 'Tanggal tindak lanjut tidak boleh sebelum hari ini.' USING ERRCODE='P0400';
  END IF;
 END LOOP;
 RETURN true;
END $$;

CREATE OR REPLACE FUNCTION fn_submit_activity(
 p_actor uuid, p_type text, p_description text, p_results jsonb, p_photo_keys text[],
 p_location text, p_lat double precision, p_lng double precision, p_today date, p_now timestamptz
) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE r jsonb; v_result jsonb; v_first uuid; v_current uuid; v_results jsonb := '[]';
BEGIN
 -- Lock the whole selection in a stable order before any write or status revalidation.
 PERFORM id FROM leads WHERE id IN (SELECT (x->>'leadId')::uuid FROM jsonb_array_elements(p_results) x) ORDER BY id FOR UPDATE;
 PERFORM fn_validate_activity_batch(p_actor,p_type,p_results,p_lat,p_lng,p_today);
 FOR r IN SELECT * FROM jsonb_array_elements(p_results) LOOP
  v_result := fn_submit_lead_followup(p_actor,(r->>'leadId')::uuid,p_type,r->>'activityResultId',
   nullif(r->>'nextActionDate','')::date,r->>'remarks',p_photo_keys,p_location,p_lat,p_lng,p_today,p_now);
  v_current := (v_result->>'activityId')::uuid;
  IF v_first IS NULL THEN
   v_first := v_current;
   UPDATE activities SET description = nullif(btrim(p_description),'') WHERE id=v_first;
  ELSE
   UPDATE lead_activities SET activity_id=v_first WHERE activity_id=v_current;
   DELETE FROM activities WHERE id=v_current;
  END IF;
  v_results := v_results || jsonb_build_array(jsonb_build_object('leadId',r->>'leadId','status',v_result->>'statusAfter'));
 END LOOP;
 RETURN jsonb_build_object('activityId',v_first,'results',v_results,'photoKeys',p_photo_keys);
END $$;

CREATE OR REPLACE FUNCTION fn_create_own_lead_with_channel(
 p_actor uuid, p_reference_no text, p_client_name text, p_customer_category_key text,
 p_segment_key text, p_product_key text, p_lead_type_key text, p_currency_code text,
 p_amount numeric, p_remarks text, p_today date, p_now timestamptz, p_channel uuid
) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE v_id uuid; v_channel uuid := coalesce(p_channel,'baf00000-0000-4000-8000-000000000002');
BEGIN
 IF NOT EXISTS(SELECT 1 FROM lead_channels WHERE id=v_channel AND is_active) THEN
  RAISE EXCEPTION 'Channel tidak valid.' USING ERRCODE='P0400';
 END IF;
 v_id := fn_create_own_lead(p_actor,p_reference_no,p_client_name,p_customer_category_key,p_segment_key,
  p_product_key,p_lead_type_key,p_currency_code,p_amount,p_remarks,p_today,p_now);
 UPDATE leads SET channel_id=v_channel,
  source_lead_id=(SELECT src.id FROM leads l JOIN lead_types lt ON lt.id=l.lead_type_id
    JOIN source_lead src ON src.code=CASE WHEN upper(lt.code)='CAMPAIGN' THEN 'campaign' ELSE 'own_lead' END
    WHERE l.id=v_id)
 WHERE id=v_id;
 RETURN v_id;
END $$;
