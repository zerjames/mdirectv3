INSERT INTO status_classes (code,name) VALUES
    ('CLOSED_WON', 'Closed'),
    ('CLOSED_LOST', 'Closed'),
    ('CLOSED_BY_SYSTEM', 'Closed')
ON CONFLICT (code) DO UPDATE SET name=excluded.name, is_active=true;

UPDATE leads l SET closed_at=NULL
FROM statuses s JOIN status_classes sc ON sc.id=s.status_class_id
WHERE l.current_status_id=s.id AND sc.code='CLOSED' AND s.outcome_type='NEUTRAL'
  AND l.closed_at IS NOT NULL;

UPDATE statuses s SET status_class_id=dest.id
FROM status_classes old, status_classes dest
WHERE old.id=s.status_class_id AND old.code='CLOSED'
  AND dest.code=CASE s.outcome_type
    WHEN 'WON' THEN 'CLOSED_WON'
    WHEN 'LOST' THEN 'CLOSED_LOST'
    WHEN 'SYSTEM' THEN 'CLOSED_BY_SYSTEM'
    ELSE 'PENDING' END;

DELETE FROM status_classes WHERE code='CLOSED';

DROP VIEW IF EXISTS v_leads_enriched, v_lead_pipeline, v_visit_points, v_leads_report;
ALTER TABLE statuses DROP COLUMN outcome_type, DROP COLUMN outcome_label;
DROP FUNCTION IF EXISTS fn_closed_result_class(text,text);

ALTER TABLE targets ADD COLUMN metric_key text, ADD COLUMN unit text, ADD COLUMN is_master boolean NOT NULL DEFAULT false,
    ALTER COLUMN target_value DROP NOT NULL;
CREATE UNIQUE INDEX target_master_key ON targets(metric_key) WHERE is_master;
INSERT INTO targets (metric_key, name, unit, target_value, is_master) VALUES
    ('call', 'Call / hari', 'per_day', 10, true),
    ('visit', 'Visit / hari', 'per_day', 2, true),
    ('followUpRate', 'Follow-up Rate', 'percent', NULL, true),
    ('successRate', 'Success Rate', 'percent', NULL, true),
    ('closing', 'Closing', 'idr_month', NULL, true),
    ('leads', 'Leads', 'count', NULL, true)
ON CONFLICT (metric_key) WHERE is_master DO NOTHING;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM users) THEN
    INSERT INTO user_targets (user_id, target_id)
    SELECT u.id, t.id FROM users u CROSS JOIN targets t
    WHERE u.is_active AND fn_user_ui_role(u.id) = 'RM'
      AND t.is_master AND t.metric_key IN ('call','visit') AND t.is_active
      AND NOT EXISTS (
        SELECT 1 FROM user_targets ut JOIN targets assigned ON assigned.id=ut.target_id
        WHERE ut.user_id=u.id AND assigned.metric_key=t.metric_key
      )
    ON CONFLICT DO NOTHING;
  END IF;
END $$;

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
    SELECT sc.code IN ('OPEN','PENDING') AND (v_lead.due_date IS NULL OR v_lead.due_date >= v_today)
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
