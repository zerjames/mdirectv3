INSERT INTO source_lead(code, name)
VALUES ('refer_lead', 'Refer Lead')
ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, is_active = TRUE;

UPDATE leads l
SET source_lead_id = src.id
FROM source_lead src
JOIN lead_types lt ON TRUE
WHERE src.code = CASE
    WHEN EXISTS (
        SELECT 1
        FROM lead_events e
        JOIN lead_event_types et ON et.id = e.event_type_id
        WHERE e.lead_id = l.id AND UPPER(et.code) = 'LEAD_REASSIGNED'
    ) THEN 'refer_lead'
    WHEN UPPER(lt.code) = 'CAMPAIGN' THEN 'campaign'
    ELSE 'own_lead'
END
AND lt.id = l.lead_type_id;

ALTER TABLE leads ALTER COLUMN source_lead_id SET NOT NULL;

CREATE OR REPLACE FUNCTION fn_update_lead_details(
    p_actor uuid,
    p_lead_id uuid,
    p_reference_no text,
    p_client_name text,
    p_customer_category_id uuid,
    p_segment_id uuid,
    p_product_id uuid,
    p_channel_id uuid,
    p_amount numeric,
    p_currency_code text,
    p_remarks text,
    p_today date DEFAULT NULL,
    p_now timestamptz DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql AS $$
DECLARE
    v_today date := COALESCE(p_today, (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date);
    v_now timestamptz := COALESCE(p_now, CURRENT_TIMESTAMP);
    v_lead leads%ROWTYPE;
    v_open boolean;
BEGIN
    SELECT * INTO v_lead FROM leads WHERE id = p_lead_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Lead tidak ditemukan.' USING ERRCODE = 'P0404';
    END IF;
    IF v_lead.assigned_to_user_id <> p_actor THEN
        RAISE EXCEPTION 'Anda tidak memiliki akses untuk mengubah lead ini.' USING ERRCODE = 'P0403';
    END IF;
    SELECT sc.code <> 'CLOSED' AND (v_lead.due_date IS NULL OR v_lead.due_date >= v_today)
           AND (v_lead.expired_date IS NULL OR v_lead.expired_date >= v_today)
    INTO v_open
    FROM statuses st JOIN status_classes sc ON sc.id = st.status_class_id
    WHERE st.id = v_lead.current_status_id;
    IF NOT COALESCE(v_open, FALSE) THEN
        RAISE EXCEPTION 'Lead tertutup atau kedaluwarsa tidak dapat diedit.' USING ERRCODE = 'P0409';
    END IF;
    IF NULLIF(BTRIM(p_reference_no), '') IS NULL OR NULLIF(BTRIM(p_client_name), '') IS NULL THEN
        RAISE EXCEPTION 'Nomor referensi dan nama nasabah wajib diisi.' USING ERRCODE = 'P0400';
    END IF;
    IF p_amount IS NULL OR p_amount < 0 THEN
        RAISE EXCEPTION 'Estimasi nominal tidak valid.' USING ERRCODE = 'P0400';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM customer_categories WHERE id = p_customer_category_id AND is_active)
       OR NOT EXISTS (SELECT 1 FROM segments WHERE id = p_segment_id AND is_active)
       OR NOT EXISTS (SELECT 1 FROM products WHERE id = p_product_id AND is_active)
       OR NOT EXISTS (SELECT 1 FROM lead_channels WHERE id = COALESCE(p_channel_id, (SELECT id FROM lead_channels WHERE code = 'NON_KEBUN')) AND is_active) THEN
        RAISE EXCEPTION 'Data kategori, segmen, produk, atau channel tidak valid.' USING ERRCODE = 'P0400';
    END IF;

    UPDATE customers
    SET reference_no = BTRIM(p_reference_no), name = BTRIM(p_client_name),
        customer_category_id = p_customer_category_id, updated_at = v_now
    WHERE id = v_lead.customer_id;
    UPDATE leads
    SET segment_id = p_segment_id, product_id = p_product_id,
        channel_id = COALESCE(p_channel_id, (SELECT id FROM lead_channels WHERE code = 'NON_KEBUN')),
        amount = p_amount, currency_code = UPPER(COALESCE(NULLIF(BTRIM(p_currency_code), ''), 'IDR')),
        remarks = NULLIF(BTRIM(COALESCE(p_remarks, '')), ''), updated_at = v_now
    WHERE id = p_lead_id;
    RETURN p_lead_id;
END;
$$;
