-- Optional local demo data. Run after migrations, init_seed.sql, and demo account setup.
-- Existing seeded leads (including user edits) and all other business data are preserved.
\set ON_ERROR_STOP on
BEGIN;
DO $$
DECLARE
 actor uuid; v_customer_id uuid; category_key text; customer_name text; ref text;
 names text[] := ARRAY['Ahmad Pratama','Siti Rahmawati','Budi Santoso','Dewi Lestari',
                      'Rizky Maulana','Nur Aisyah','Fajar Hidayat','Putri Maharani'];
 products text[] := ARRAY['DEP_HIJRAH','FIN_INVESTASI','FIN_MODAL_KERJA'];
 today date := (now() AT TIME ZONE 'Asia/Jakarta')::date;
 created_time timestamptz; activity_time timestamptz; system_time timestamptz;
 next_date date; v_lead_id uuid; v_channel_id uuid; v_source_id uuid; open_status uuid; system_status uuid;
 result_key text; activity_key text; results jsonb; counter int := 0; c int; p int;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('mdirect-demo-leads-v1'));
 SELECT id INTO actor FROM users WHERE username='demo.rm' AND is_active;
 IF actor IS NULL OR fn_user_ui_role(actor)<>'RM' THEN
  RAISE EXCEPTION 'Create the active demo.rm account and assignment before running this seed.';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM products pr WHERE pr.code=ANY(products) AND pr.is_active HAVING count(*)=3) THEN
  RAISE EXCEPTION 'Required demo product masters are missing or inactive.';
 END IF;
 SELECT id INTO open_status FROM statuses WHERE code='OPEN' AND is_active;
 SELECT id INTO system_status FROM statuses WHERE code='CLOSED_BY_SYSTEM' AND is_active;
 IF open_status IS NULL OR system_status IS NULL THEN RAISE EXCEPTION 'Required status masters are missing.'; END IF;
 FOR c IN 1..8 LOOP
  ref := 'DEMO-LEAD-CUST-'||lpad(c::text,3,'0');
  SELECT cust.id,cust.name,cust.customer_category_id::text INTO v_customer_id,customer_name,category_key
   FROM customers cust WHERE cust.reference_no=ref;
  IF v_customer_id IS NOT NULL AND NOT EXISTS(
   SELECT 1 FROM leads l WHERE l.customer_id=v_customer_id AND l.remarks LIKE 'DEMO-SEED-V1:%'
  ) THEN RAISE EXCEPTION 'Reserved reference % is already used by non-demo data; refusing to overwrite it.',ref; END IF;
  customer_name := coalesce(customer_name,names[c]);
  category_key := coalesce(category_key,'INDIVIDU');
  SELECT id INTO v_channel_id FROM lead_channels WHERE code=CASE WHEN c%2=1 THEN 'KEBUN' ELSE 'NON_KEBUN' END AND is_active;
  SELECT id INTO v_source_id FROM source_lead WHERE code=CASE WHEN c%2=1 THEN 'own_lead' ELSE 'campaign' END AND is_active;
  IF v_channel_id IS NULL OR v_source_id IS NULL THEN RAISE EXCEPTION 'Required channel/source masters are missing.'; END IF;
  created_time := ((today-c-10)+time '09:00') AT TIME ZONE 'Asia/Jakarta';
  activity_time := ((today-CASE WHEN c%2=1 THEN 0 ELSE 2 END)+time '09:00') AT TIME ZONE 'Asia/Jakarta';
  activity_time := activity_time + make_interval(hours=>c);
  SELECT min(day::date) INTO next_date FROM generate_series(today+1+(c%5),today+14,interval '1 day') day
   WHERE fn_is_business_day(day::date);
  results := '[]'::jsonb;
  FOR p IN 1..3 LOOP
   IF EXISTS(SELECT 1 FROM leads l JOIN customers cust ON cust.id=l.customer_id JOIN products pr ON pr.id=l.product_id
     WHERE cust.reference_no=ref AND pr.code=products[p] AND l.remarks LIKE 'DEMO-SEED-V1:%') THEN CONTINUE; END IF;
   v_lead_id := fn_create_own_lead_with_channel(actor,ref,customer_name,category_key,'LEADS_HO',products[p],
    CASE WHEN c%2=1 THEN 'OWN_LEAD' ELSE 'CAMPAIGN' END,'IDR',
    (c+1)*CASE p WHEN 1 THEN 10000000 WHEN 2 THEN 100000000 ELSE 50000000 END,
    'DEMO-SEED-V1: Data contoh nasabah dan lead fiktif.',today,created_time,v_channel_id);
   UPDATE leads l SET source_lead_id=v_source_id,created_at=created_time,updated_at=created_time,
    due_date=today+3+(c%5),expired_date=today+30 WHERE l.id=v_lead_id;
   UPDATE lead_events e SET created_at=created_time WHERE e.lead_id=v_lead_id;
   counter:=counter+1;
   result_key := CASE
    WHEN p=1 OR (c=5 AND p=2) THEN NULL
    WHEN p=2 OR c=5 THEN 'BUAT_JANJI_VISIT'
    WHEN c IN(1,6,7) THEN 'CLOSING_PRODUK'
    WHEN c=2 THEN 'TIDAK_TERTARIK'
    WHEN c=3 THEN 'PRESENTASI_PRODUK'
    ELSE 'CLOSED_BY_SYSTEM' END;
   IF result_key='CLOSED_BY_SYSTEM' THEN
    system_time := (today+time '08:00') AT TIME ZONE 'Asia/Jakarta';
    UPDATE leads l SET current_status_id=system_status,due_date=today-2,expired_date=today-1,
     closed_at=system_time,updated_at=system_time WHERE l.id=v_lead_id;
    INSERT INTO lead_events(lead_id,event_type_id,actor_user_id,previous_status_id,new_status_id,occurred_at,remarks)
     SELECT v_lead_id,et.id,NULL,open_status,system_status,system_time,'DEMO: Lead kadaluarsa ditutup oleh sistem.'
     FROM lead_event_types et WHERE et.code='LEAD_SYSTEM_CLOSED' AND et.is_active;
   ELSIF result_key IS NOT NULL THEN
    results := results || jsonb_build_array(jsonb_build_object('leadId',v_lead_id,'activityResultId',result_key,
     'nextActionDate',CASE WHEN result_key='BUAT_JANJI_VISIT' THEN next_date ELSE NULL END,
     'remarks',CASE result_key WHEN 'BUAT_JANJI_VISIT' THEN 'DEMO: Nasabah meminta jadwal pembahasan produk.'
       WHEN 'CLOSING_PRODUK' THEN 'DEMO: Nasabah menyetujui penawaran.'
       WHEN 'TIDAK_TERTARIK' THEN 'DEMO: Nasabah belum berminat melanjutkan.'
       ELSE 'DEMO: Presentasi produk selesai.' END));
   END IF;
   IF c=7 AND p=1 THEN
    UPDATE leads l SET due_date=today-2 WHERE l.id=v_lead_id;
   END IF;
  END LOOP;
  IF jsonb_array_length(results)>0 THEN
   activity_key := CASE WHEN c%2=1 THEN 'CALL' ELSE 'VISIT' END;
   PERFORM fn_submit_activity(actor,activity_key,'DEMO: Pembahasan beberapa produk dalam satu aktivitas nasabah.',results,
    ARRAY[]::text[],CASE WHEN c%2=0 THEN 'Lokasi DEMO Jakarta (simulasi)' ELSE NULL END,
    CASE WHEN c%2=0 THEN -6.200+c*0.003 ELSE NULL END,
    CASE WHEN c%2=0 THEN 106.810+c*0.003 ELSE NULL END,
    (activity_time AT TIME ZONE 'Asia/Jakarta')::date,activity_time);
  END IF;
 END LOOP;
 ASSERT (SELECT count(*)>=24 FROM leads l JOIN customers cust ON cust.id=l.customer_id
  WHERE cust.reference_no LIKE 'DEMO-LEAD-CUST-%' AND l.remarks LIKE 'DEMO-SEED-V1:%'), 'Expected 24 demo leads';
 RAISE NOTICE 'Created % new demo leads for demo.rm. Existing leads were preserved.',counter;
END $$;
COMMIT;
