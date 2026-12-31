-- R__06_write_procedures.sql: Phase 3 — 100% Database-Centric Write Procedures
SET search_path = public;

-- ============================================================================
-- 1. Write Helpers (User Resolution & Descendant Position Check)
-- ============================================================================

CREATE OR REPLACE FUNCTION fn_resolve_user_key(p_key text)
RETURNS uuid
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
    v_key text := NULLIF(BTRIM(COALESCE(p_key, '')), '');
    v_id uuid;
    v_cnt int;
BEGIN
    IF v_key IS NULL THEN
        RAISE EXCEPTION 'User tidak ditemukan.' USING ERRCODE = 'P0404';
    END IF;

    IF v_key ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        SELECT u.id INTO v_id FROM users u WHERE u.id = v_key::uuid AND u.is_active = TRUE;
        IF v_id IS NOT NULL THEN
            RETURN v_id;
        END IF;
    END IF;

    SELECT COUNT(*)::int, (ARRAY_AGG(u.id))[1]
    INTO v_cnt, v_id
    FROM users u
    WHERE u.is_active = TRUE
      AND (LOWER(u.username) = LOWER(v_key) OR LOWER(u.sales_account) = LOWER(v_key));

    IF v_cnt = 1 AND v_id IS NOT NULL THEN
        RETURN v_id;
    END IF;

    RAISE EXCEPTION 'User tidak ditemukan.' USING ERRCODE = 'P0404';
END;
$$;

CREATE OR REPLACE FUNCTION fn_actor_contains_descendant_position(
    p_actor uuid,
    p_position_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
    WITH RECURSIVE tree(id) AS (
        SELECT a.position_id
        FROM user_assignments a
        JOIN positions p ON p.id = a.position_id
        WHERE a.user_id = p_actor
          AND p.is_active = TRUE
          AND a.valid_from <= CURRENT_TIMESTAMP
          AND (a.valid_until IS NULL OR a.valid_until > CURRENT_TIMESTAMP)
        UNION
        SELECT p.id
        FROM positions p
        JOIN tree t ON p.reports_to_position_id = t.id
        WHERE p.is_active = TRUE
    )
    SELECT EXISTS(SELECT 1 FROM tree WHERE id = p_position_id);
$$;

-- ============================================================================
-- 2. fn_create_own_lead
-- ============================================================================

CREATE OR REPLACE FUNCTION fn_create_own_lead(
    p_actor uuid,
    p_reference_no text,
    p_client_name text,
    p_customer_category_key text DEFAULT 'INDIVIDU',
    p_segment_key text DEFAULT 'LEADS_HO',
    p_product_key text DEFAULT 'FUNDING',
    p_lead_type_key text DEFAULT 'OWN_LEAD',
    p_currency_code text DEFAULT 'IDR',
    p_amount numeric DEFAULT 0,
    p_remarks text DEFAULT NULL,
    p_today date DEFAULT NULL,
    p_now timestamptz DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
AS $$
DECLARE
    v_today date := COALESCE(p_today, (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date);
    v_now timestamptz := COALESCE(p_now, CURRENT_TIMESTAMP);
    v_unit_id uuid;
    v_cat_key text := COALESCE(NULLIF(BTRIM(p_customer_category_key), ''), 'INDIVIDU');
    v_seg_key text := COALESCE(NULLIF(BTRIM(p_segment_key), ''), 'LEADS_HO');
    v_prod_key text := COALESCE(NULLIF(BTRIM(p_product_key), ''), 'FUNDING');
    v_type_key text := COALESCE(NULLIF(BTRIM(p_lead_type_key), ''), 'OWN_LEAD');
    v_cat_id uuid;
    v_seg_id uuid;
    v_prod_id uuid;
    v_type_id uuid;
    v_open_status_id uuid;
    v_event_type_id uuid;
    v_customer_id uuid;
    v_lead_id uuid;
    v_cnt int;
    v_ref text := NULLIF(BTRIM(COALESCE(p_reference_no, '')), '');
    v_name text := NULLIF(BTRIM(COALESCE(p_client_name, '')), '');
BEGIN
    IF NOT EXISTS (SELECT 1 FROM users WHERE id = p_actor AND is_active = TRUE) THEN
        RAISE EXCEPTION 'User tidak ditemukan.' USING ERRCODE = 'P0404';
    END IF;
    IF v_ref IS NULL OR v_name IS NULL THEN
        RAISE EXCEPTION 'Nomor referensi dan nama nasabah wajib diisi.' USING ERRCODE = 'P0400';
    END IF;

    SELECT p.organization_unit_id INTO v_unit_id
    FROM user_assignments ua
    JOIN positions p ON p.id = ua.position_id AND p.is_active = TRUE
    JOIN organization_units ou ON ou.id = p.organization_unit_id AND ou.is_active = TRUE
    WHERE ua.user_id = p_actor
      AND ua.is_primary = TRUE
      AND ua.valid_from <= CURRENT_TIMESTAMP
      AND (ua.valid_until IS NULL OR ua.valid_until > CURRENT_TIMESTAMP)
    ORDER BY ua.valid_from DESC, ua.id
    LIMIT 1;
    IF v_unit_id IS NULL THEN
        RAISE EXCEPTION 'Pengguna belum memiliki penempatan utama aktif.' USING ERRCODE = 'P0409';
    END IF;

    SELECT COUNT(*)::int, (ARRAY_AGG(id))[1] INTO v_cnt, v_cat_id
    FROM customer_categories
    WHERE is_active = TRUE AND (LOWER(code) = LOWER(v_cat_key) OR LOWER(name) = LOWER(v_cat_key) OR id::text = v_cat_key);
    IF v_cnt <> 1 THEN
        RAISE EXCEPTION 'Data master tidak valid: CUSTOMER_CATEGORY' USING ERRCODE = 'P0400';
    END IF;

    SELECT COUNT(*)::int, (ARRAY_AGG(id))[1] INTO v_cnt, v_seg_id
    FROM segments
    WHERE is_active = TRUE AND (LOWER(code) = LOWER(v_seg_key) OR LOWER(name) = LOWER(v_seg_key) OR id::text = v_seg_key);
    IF v_cnt <> 1 THEN
        RAISE EXCEPTION 'Data master tidak valid: SEGMENT' USING ERRCODE = 'P0400';
    END IF;

    SELECT COUNT(*)::int, (ARRAY_AGG(id))[1] INTO v_cnt, v_prod_id
    FROM products
    WHERE is_active = TRUE AND (LOWER(code) = LOWER(v_prod_key) OR LOWER(name) = LOWER(v_prod_key) OR id::text = v_prod_key);
    IF v_cnt <> 1 THEN
        RAISE EXCEPTION 'Data master tidak valid: PRODUCT' USING ERRCODE = 'P0400';
    END IF;

    SELECT COUNT(*)::int, (ARRAY_AGG(id))[1] INTO v_cnt, v_type_id
    FROM lead_types
    WHERE is_active = TRUE AND (LOWER(code) = LOWER(v_type_key) OR LOWER(name) = LOWER(v_type_key) OR id::text = v_type_key);
    IF v_cnt <> 1 THEN
        RAISE EXCEPTION 'Data master tidak valid: LEAD_TYPE' USING ERRCODE = 'P0400';
    END IF;

    SELECT id INTO v_open_status_id FROM statuses WHERE is_active = TRUE AND UPPER(code) = 'OPEN' LIMIT 1;
    SELECT id INTO v_event_type_id FROM lead_event_types WHERE is_active = TRUE AND UPPER(code) = 'LEAD_CREATED' LIMIT 1;
    IF v_open_status_id IS NULL OR v_event_type_id IS NULL THEN
        RAISE EXCEPTION 'Konfigurasi master status/event tidak lengkap.' USING ERRCODE = 'P0500';
    END IF;

    INSERT INTO customers (reference_no, name, customer_category_id)
    VALUES (v_ref, UPPER(v_name), v_cat_id)
    ON CONFLICT (reference_no) DO UPDATE
        SET name = EXCLUDED.name,
            customer_category_id = EXCLUDED.customer_category_id
    RETURNING id INTO v_customer_id;

    INSERT INTO customer_segments (customer_id, segment_id)
    VALUES (v_customer_id, v_seg_id)
    ON CONFLICT DO NOTHING;

    INSERT INTO leads (
        customer_id, segment_id, product_id, organization_unit_id, lead_type_id,
        created_by, assigned_to_user_id, current_status_id, source_lead_id,
        amount, currency_code, due_date, expired_date, remarks
    ) VALUES (
        v_customer_id, v_seg_id, v_prod_id, v_unit_id, v_type_id,
        p_actor, p_actor, v_open_status_id,
        (SELECT id FROM source_lead WHERE code=CASE WHEN EXISTS(SELECT 1 FROM lead_types WHERE id=v_type_id AND UPPER(code)='CAMPAIGN') THEN 'campaign' ELSE 'own_lead' END),
        COALESCE(p_amount, 0), UPPER(COALESCE(NULLIF(BTRIM(p_currency_code), ''), 'IDR')),
        v_today + 7, v_today + 30, NULLIF(BTRIM(COALESCE(p_remarks, '')), '')
    )
    RETURNING id INTO v_lead_id;

    INSERT INTO lead_events (
        lead_id, event_type_id, actor_user_id, previous_owner_id, new_owner_id,
        previous_status_id, new_status_id, occurred_at, remarks
    ) VALUES (
        v_lead_id, v_event_type_id, p_actor, NULL, p_actor,
        NULL, v_open_status_id, v_now, 'Lead dibuat'
    );

    RETURN v_lead_id;
END;
$$;

-- ============================================================================
-- 3. fn_validate_followup_preflight & fn_submit_lead_followup
-- ============================================================================

CREATE OR REPLACE FUNCTION fn_validate_followup_preflight(
    p_actor uuid,
    p_lead_id uuid,
    p_activity_type_key text,
    p_activity_result_key text,
    p_visit_lat double precision DEFAULT NULL,
    p_visit_lng double precision DEFAULT NULL,
    p_today date DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
    v_today date := COALESCE(p_today, (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date);
    v_owner uuid;
    v_sc_code text;
    v_due date;
    v_exp date;
    v_req_geo boolean;
    v_cnt int;
    v_at_key text := NULLIF(BTRIM(COALESCE(p_activity_type_key, '')), '');
    v_st_key text := NULLIF(BTRIM(COALESCE(p_activity_result_key, '')), '');
BEGIN
    IF NOT EXISTS (SELECT 1 FROM users WHERE id = p_actor AND is_active = TRUE) THEN
        RAISE EXCEPTION 'User tidak ditemukan.' USING ERRCODE = 'P0404';
    END IF;

    SELECT l.assigned_to_user_id, sc.code, l.due_date, l.expired_date
    INTO v_owner, v_sc_code, v_due, v_exp
    FROM leads l
    JOIN statuses st ON st.id = l.current_status_id
    JOIN status_classes sc ON sc.id = st.status_class_id
    WHERE l.id = p_lead_id;

    IF v_owner IS NULL THEN
        RAISE EXCEPTION 'Lead tidak ditemukan.' USING ERRCODE = 'P0404';
    END IF;
    IF v_owner <> p_actor THEN
        RAISE EXCEPTION 'Anda tidak memiliki akses untuk tindakan ini.' USING ERRCODE = 'P0403';
    END IF;
    IF v_sc_code IN ('CLOSED_WON','CLOSED_LOST','CLOSED_BY_SYSTEM') THEN
        RAISE EXCEPTION 'Lead sudah berstatus Closed / Closed By System dan tidak dapat di-follow up lagi.' USING ERRCODE = 'P0409';
    END IF;
    IF (v_due IS NOT NULL AND v_due < v_today) OR (v_exp IS NOT NULL AND v_exp < v_today) THEN
        RAISE EXCEPTION 'Lead sudah melewati tenggat (Overdue) dan tidak dapat di-follow up lagi.' USING ERRCODE = 'P0409';
    END IF;

    IF v_at_key IS NULL THEN
        RAISE EXCEPTION 'Data master tidak valid: ACTIVITY_TYPE' USING ERRCODE = 'P0400';
    END IF;
    SELECT COUNT(*)::int, BOOL_OR(requires_geotag) INTO v_cnt, v_req_geo
    FROM activity_types
    WHERE is_active = TRUE AND (LOWER(code) = LOWER(v_at_key) OR LOWER(name) = LOWER(v_at_key) OR id::text = v_at_key);
    IF v_cnt <> 1 THEN
        RAISE EXCEPTION 'Data master tidak valid: ACTIVITY_TYPE' USING ERRCODE = 'P0400';
    END IF;

    IF v_st_key IS NULL THEN
        RAISE EXCEPTION 'Data master tidak valid: STATUS' USING ERRCODE = 'P0400';
    END IF;
    SELECT COUNT(*)::int INTO v_cnt
    FROM statuses s
    JOIN status_classes sc ON sc.id = s.status_class_id AND sc.is_active = TRUE
    WHERE s.is_active = TRUE
      AND s.is_selectable_result = TRUE
      AND UPPER(s.code) NOT LIKE 'DEMO-%'
      AND UPPER(s.name) NOT LIKE 'DEMO %'
      AND (LOWER(s.code) = LOWER(v_st_key) OR LOWER(s.name) = LOWER(v_st_key) OR s.id::text = v_st_key);
    IF v_cnt <> 1 THEN
        RAISE EXCEPTION 'Status hasil aktivitas tidak aktif.' USING ERRCODE = 'P0400';
    END IF;

    IF (p_visit_lat IS NULL) <> (p_visit_lng IS NULL)
       OR (p_visit_lat IS NOT NULL AND (p_visit_lat < -90 OR p_visit_lat > 90 OR p_visit_lng < -180 OR p_visit_lng > 180)) THEN
        RAISE EXCEPTION 'Koordinat lokasi tidak valid.' USING ERRCODE = 'P0400';
    END IF;
    IF v_req_geo AND p_visit_lat IS NULL THEN
        RAISE EXCEPTION 'Aktivitas kunjungan memerlukan geotag lokasi.' USING ERRCODE = 'P0400';
    END IF;

    RETURN TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION fn_submit_lead_followup(
    p_actor uuid,
    p_lead_id uuid,
    p_activity_type_key text,
    p_activity_result_key text,
    p_next_action_date date DEFAULT NULL,
    p_remarks text DEFAULT NULL,
    p_photo_keys text[] DEFAULT ARRAY[]::text[],
    p_visit_location text DEFAULT NULL,
    p_visit_lat double precision DEFAULT NULL,
    p_visit_lng double precision DEFAULT NULL,
    p_today date DEFAULT NULL,
    p_now timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
    v_today date := COALESCE(p_today, (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date);
    v_now timestamptz := COALESCE(p_now, CURRENT_TIMESTAMP);
    v_lead leads%ROWTYPE;
    v_cur_sc text;
    v_at_id uuid;
    v_req_geo boolean;
    v_st_id uuid;
    v_st_sc text;
    v_cnt int;
    v_at_key text := NULLIF(BTRIM(COALESCE(p_activity_type_key, '')), '');
    v_st_key text := NULLIF(BTRIM(COALESCE(p_activity_result_key, '')), '');
    v_clean_remarks text := NULLIF(BTRIM(COALESCE(p_remarks, '')), '');
    v_clean_loc text;
    v_activity_id uuid;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM users WHERE id = p_actor AND is_active = TRUE) THEN
        RAISE EXCEPTION 'User tidak ditemukan.' USING ERRCODE = 'P0404';
    END IF;

    SELECT * INTO v_lead FROM leads WHERE id = p_lead_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Lead tidak ditemukan.' USING ERRCODE = 'P0404';
    END IF;
    IF v_lead.assigned_to_user_id <> p_actor THEN
        RAISE EXCEPTION 'Anda tidak memiliki akses untuk tindakan ini.' USING ERRCODE = 'P0403';
    END IF;

    SELECT sc.code INTO v_cur_sc
    FROM statuses st JOIN status_classes sc ON sc.id = st.status_class_id
    WHERE st.id = v_lead.current_status_id;

    IF v_cur_sc IN ('CLOSED_WON','CLOSED_LOST','CLOSED_BY_SYSTEM') THEN
        RAISE EXCEPTION 'Lead sudah berstatus Closed / Closed By System dan tidak dapat di-follow up lagi.' USING ERRCODE = 'P0409';
    END IF;
    IF (v_lead.due_date IS NOT NULL AND v_lead.due_date < v_today)
       OR (v_lead.expired_date IS NOT NULL AND v_lead.expired_date < v_today) THEN
        RAISE EXCEPTION 'Lead sudah melewati tenggat (Overdue) dan tidak dapat di-follow up lagi.' USING ERRCODE = 'P0409';
    END IF;

    SELECT COUNT(*)::int, (ARRAY_AGG(id))[1], BOOL_OR(requires_geotag)
    INTO v_cnt, v_at_id, v_req_geo
    FROM activity_types
    WHERE is_active = TRUE AND (LOWER(code) = LOWER(v_at_key) OR LOWER(name) = LOWER(v_at_key) OR id::text = v_at_key);
    IF v_cnt <> 1 THEN
        RAISE EXCEPTION 'Data master tidak valid: ACTIVITY_TYPE' USING ERRCODE = 'P0400';
    END IF;

    SELECT COUNT(*)::int, (ARRAY_AGG(s.id))[1], (ARRAY_AGG(sc.code))[1]
    INTO v_cnt, v_st_id, v_st_sc
    FROM statuses s
    JOIN status_classes sc ON sc.id = s.status_class_id AND sc.is_active = TRUE
    WHERE s.is_active = TRUE
      AND s.is_selectable_result = TRUE
      AND UPPER(s.code) NOT LIKE 'DEMO-%'
      AND UPPER(s.name) NOT LIKE 'DEMO %'
      AND (LOWER(s.code) = LOWER(v_st_key) OR LOWER(s.name) = LOWER(v_st_key) OR s.id::text = v_st_key);
    IF v_cnt <> 1 THEN
        RAISE EXCEPTION 'Status hasil aktivitas tidak aktif.' USING ERRCODE = 'P0400';
    END IF;

    IF (p_visit_lat IS NULL) <> (p_visit_lng IS NULL)
       OR (p_visit_lat IS NOT NULL AND (p_visit_lat < -90 OR p_visit_lat > 90 OR p_visit_lng < -180 OR p_visit_lng > 180)) THEN
        RAISE EXCEPTION 'Koordinat lokasi tidak valid.' USING ERRCODE = 'P0400';
    END IF;
    IF v_req_geo AND p_visit_lat IS NULL THEN
        RAISE EXCEPTION 'Aktivitas kunjungan memerlukan geotag lokasi.' USING ERRCODE = 'P0400';
    END IF;

    v_clean_loc := CASE WHEN v_req_geo THEN fn_sanitize_location(p_visit_location) ELSE NULL END;

    INSERT INTO activities (
        performed_by, activity_type_id, occurred_at, description, photo_keys,
        latitude, longitude, location_address
    ) VALUES (
        p_actor, v_at_id, v_now, v_clean_remarks, COALESCE(p_photo_keys, ARRAY[]::text[]),
        CASE WHEN v_req_geo THEN p_visit_lat::numeric(9,6) ELSE NULL END,
        CASE WHEN v_req_geo THEN p_visit_lng::numeric(10,6) ELSE NULL END,
        v_clean_loc
    )
    RETURNING id INTO v_activity_id;

    INSERT INTO lead_activities (lead_id, activity_id, status_id, next_action_date, remarks)
    VALUES (p_lead_id, v_activity_id, v_st_id, p_next_action_date, v_clean_remarks);

    UPDATE leads
    SET current_status_id = v_st_id,
        due_date = COALESCE(p_next_action_date, due_date),
        closed_at = CASE WHEN v_st_sc IN ('CLOSED_WON','CLOSED_LOST','CLOSED_BY_SYSTEM') THEN v_now ELSE NULL END,
        updated_at = v_now
    WHERE id = p_lead_id;

    RETURN jsonb_build_object(
        'activityId', v_activity_id,
        'statusAfter', CASE WHEN v_st_sc IN ('CLOSED_WON','CLOSED_LOST','CLOSED_BY_SYSTEM') THEN 'Closed' WHEN v_st_sc='PENDING' THEN 'Pending' ELSE 'Open' END
    );
END;
$$;

-- ============================================================================
-- 4. fn_reassign_lead & fn_reassign_leads_bulk
-- ============================================================================

CREATE OR REPLACE FUNCTION fn_reassign_lead(
    p_actor uuid,
    p_lead_id uuid,
    p_target_user_key text,
    p_reason text DEFAULT NULL,
    p_now timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
    v_now timestamptz := COALESCE(p_now, CURRENT_TIMESTAMP);
    v_target_id uuid;
    v_lead leads%ROWTYPE;
    v_target_pos_id uuid;
    v_target_unit_id uuid;
    v_can_monitor boolean;
    v_in_desc boolean;
    v_in_unit boolean;
    v_event_type_id uuid;
    v_event_id uuid;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM users WHERE id = p_actor AND is_active = TRUE) THEN
        RAISE EXCEPTION 'User tidak ditemukan.' USING ERRCODE = 'P0404';
    END IF;

    v_target_id := fn_resolve_user_key(p_target_user_key);

    SELECT * INTO v_lead FROM leads WHERE id = p_lead_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Lead tidak ditemukan.' USING ERRCODE = 'P0404';
    END IF;

    v_can_monitor := EXISTS (SELECT 1 FROM fn_actor_descendants(p_actor))
                  OR EXISTS (SELECT 1 FROM fn_actor_scoped_units(p_actor));
    v_in_desc := EXISTS (SELECT 1 FROM fn_actor_descendants(p_actor) d WHERE d.user_id = v_lead.assigned_to_user_id);
    v_in_unit := EXISTS (SELECT 1 FROM fn_actor_scoped_units(p_actor) su WHERE su.unit_id = v_lead.organization_unit_id);

    IF NOT (v_can_monitor AND (v_in_desc OR v_in_unit)) THEN
        RAISE EXCEPTION 'Anda tidak memiliki akses untuk tindakan ini.' USING ERRCODE = 'P0403';
    END IF;

    SELECT ua.position_id, p.organization_unit_id INTO v_target_pos_id, v_target_unit_id
    FROM user_assignments ua
    JOIN positions p ON p.id = ua.position_id AND p.is_active = TRUE
    JOIN organization_units ou ON ou.id = p.organization_unit_id AND ou.is_active = TRUE
    WHERE ua.user_id = v_target_id
      AND ua.is_primary = TRUE
      AND ua.valid_from <= CURRENT_TIMESTAMP
      AND (ua.valid_until IS NULL OR ua.valid_until > CURRENT_TIMESTAMP)
    ORDER BY ua.valid_from DESC, ua.id
    LIMIT 1;

    IF v_target_pos_id IS NULL OR fn_user_ui_role(v_target_id) <> 'RM' THEN
        RAISE EXCEPTION 'Tujuan harus RM aktif dengan penempatan utama.' USING ERRCODE = 'P0400';
    END IF;

    IF NOT (
        (v_in_desc AND fn_actor_contains_descendant_position(p_actor, v_target_pos_id))
        OR (v_in_unit AND EXISTS (SELECT 1 FROM fn_actor_scoped_units(p_actor) su WHERE su.unit_id = v_target_unit_id))
    ) THEN
        RAISE EXCEPTION 'Anda tidak memiliki akses untuk tindakan ini.' USING ERRCODE = 'P0403';
    END IF;

    IF v_lead.assigned_to_user_id = v_target_id THEN
        RAISE EXCEPTION 'Lead sudah dimiliki RM tujuan.' USING ERRCODE = 'P0409';
    END IF;

    SELECT id INTO v_event_type_id FROM lead_event_types WHERE is_active = TRUE AND UPPER(code) = 'LEAD_REASSIGNED' LIMIT 1;
    IF v_event_type_id IS NULL THEN
        RAISE EXCEPTION 'Konfigurasi event LEAD_REASSIGNED tidak ditemukan.' USING ERRCODE = 'P0500';
    END IF;

    UPDATE leads
    SET assigned_to_user_id = v_target_id,
        organization_unit_id = v_target_unit_id,
        source_lead_id = (SELECT id FROM source_lead WHERE code = 'refer_lead'),
        updated_at = v_now
    WHERE id = p_lead_id;

    INSERT INTO lead_events (
        lead_id, event_type_id, actor_user_id, previous_owner_id, new_owner_id,
        previous_status_id, new_status_id, occurred_at, remarks
    ) VALUES (
        p_lead_id, v_event_type_id, p_actor, v_lead.assigned_to_user_id, v_target_id,
        v_lead.current_status_id, v_lead.current_status_id, v_now, NULLIF(BTRIM(COALESCE(p_reason, '')), '')
    )
    RETURNING id INTO v_event_id;

    RETURN jsonb_build_object(
        'eventId', v_event_id,
        'previousOwnerUserId', v_lead.assigned_to_user_id,
        'newOwnerUserId', v_target_id
    );
END;
$$;

CREATE OR REPLACE FUNCTION fn_reassign_leads_bulk(
    p_actor uuid,
    p_source_user_key text,
    p_target_user_key text,
    p_reason text DEFAULT NULL,
    p_today date DEFAULT NULL,
    p_now timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
    v_today date := COALESCE(p_today, (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date);
    v_now timestamptz := COALESCE(p_now, CURRENT_TIMESTAMP);
    v_source_id uuid;
    v_target_id uuid;
    v_source_unit_id uuid;
    v_target_pos_id uuid;
    v_target_unit_id uuid;
    v_target_name text;
    v_can_monitor boolean;
    v_in_desc boolean;
    v_in_unit boolean;
    v_on_leave boolean;
    v_event_type_id uuid;
    v_remarks text := COALESCE(NULLIF(BTRIM(COALESCE(p_reason, '')), ''), 'Pengalihan massal lead aktif karena RM sedang cuti');
    v_moved_ids uuid[];
    v_event_ids uuid[];
BEGIN
    IF NOT EXISTS (SELECT 1 FROM users WHERE id = p_actor AND is_active = TRUE) THEN
        RAISE EXCEPTION 'User tidak ditemukan.' USING ERRCODE = 'P0404';
    END IF;

    v_source_id := fn_resolve_user_key(p_source_user_key);
    v_target_id := fn_resolve_user_key(p_target_user_key);

    v_can_monitor := EXISTS (SELECT 1 FROM fn_actor_descendants(p_actor))
                  OR EXISTS (SELECT 1 FROM fn_actor_scoped_units(p_actor));
    IF NOT v_can_monitor THEN
        RAISE EXCEPTION 'Anda tidak memiliki akses untuk tindakan ini.' USING ERRCODE = 'P0403';
    END IF;

    IF v_source_id = v_target_id THEN
        RAISE EXCEPTION 'RM tujuan tidak boleh sama dengan RM asal.' USING ERRCODE = 'P0409';
    END IF;

    SELECT p.organization_unit_id INTO v_source_unit_id
    FROM user_assignments ua
    JOIN positions p ON p.id = ua.position_id AND p.is_active = TRUE
    JOIN organization_units ou ON ou.id = p.organization_unit_id AND ou.is_active = TRUE
    WHERE ua.user_id = v_source_id AND ua.is_primary = TRUE
      AND ua.valid_from <= CURRENT_TIMESTAMP AND (ua.valid_until IS NULL OR ua.valid_until > CURRENT_TIMESTAMP)
    ORDER BY ua.valid_from DESC, ua.id LIMIT 1;

    IF v_source_unit_id IS NULL OR fn_user_ui_role(v_source_id) <> 'RM' THEN
        RAISE EXCEPTION 'RM asal harus merupakan akun RM aktif dengan penempatan utama.' USING ERRCODE = 'P0400';
    END IF;

    SELECT ua.position_id, p.organization_unit_id, u.full_name
    INTO v_target_pos_id, v_target_unit_id, v_target_name
    FROM user_assignments ua
    JOIN positions p ON p.id = ua.position_id AND p.is_active = TRUE
    JOIN organization_units ou ON ou.id = p.organization_unit_id AND ou.is_active = TRUE
    JOIN users u ON u.id = ua.user_id AND u.is_active = TRUE
    WHERE ua.user_id = v_target_id AND ua.is_primary = TRUE
      AND ua.valid_from <= CURRENT_TIMESTAMP AND (ua.valid_until IS NULL OR ua.valid_until > CURRENT_TIMESTAMP)
    ORDER BY ua.valid_from DESC, ua.id LIMIT 1;

    IF v_target_pos_id IS NULL OR fn_user_ui_role(v_target_id) <> 'RM' THEN
        RAISE EXCEPTION 'Tujuan harus RM aktif dengan penempatan utama.' USING ERRCODE = 'P0400';
    END IF;

    v_in_desc := EXISTS (SELECT 1 FROM fn_actor_descendants(p_actor) d WHERE d.user_id = v_source_id);
    v_in_unit := EXISTS (SELECT 1 FROM fn_actor_scoped_units(p_actor) su WHERE su.unit_id = v_source_unit_id);

    IF NOT (
        (v_in_desc AND fn_actor_contains_descendant_position(p_actor, v_target_pos_id))
        OR (v_in_unit AND EXISTS (SELECT 1 FROM fn_actor_scoped_units(p_actor) su WHERE su.unit_id = v_target_unit_id))
    ) THEN
        RAISE EXCEPTION 'Anda tidak memiliki akses untuk tindakan ini.' USING ERRCODE = 'P0403';
    END IF;

    v_on_leave := EXISTS (
        SELECT 1 FROM attendance a JOIN work_modes wm ON wm.id = a.work_mode_id
        WHERE a.user_id = v_source_id AND a.business_date = v_today AND UPPER(wm.code) IN ('CUTI', 'LEAVE')
    ) OR EXISTS (
        SELECT 1 FROM leave_requests lr JOIN leave_statuses ls ON ls.id = lr.status_id
        WHERE lr.applicant_user_id = v_source_id AND ls.code = 'APPROVED'
          AND lr.start_date <= v_today AND lr.end_date >= v_today
    );
    IF NOT v_on_leave THEN
        RAISE EXCEPTION 'Transfer semua lead aktif hanya dapat dilakukan untuk RM yang sedang berstatus Cuti.' USING ERRCODE = 'P0409';
    END IF;

    SELECT id INTO v_event_type_id FROM lead_event_types WHERE is_active = TRUE AND UPPER(code) = 'LEAD_REASSIGNED' LIMIT 1;
    IF v_event_type_id IS NULL THEN
        RAISE EXCEPTION 'Konfigurasi event LEAD_REASSIGNED tidak ditemukan.' USING ERRCODE = 'P0500';
    END IF;

    WITH locked AS (
        SELECT l.id, l.current_status_id
        FROM leads l
        JOIN statuses st ON st.id = l.current_status_id
        JOIN status_classes sc ON sc.id = st.status_class_id
        WHERE l.assigned_to_user_id = v_source_id
          AND sc.code IN ('OPEN', 'PENDING')
        ORDER BY l.id
        FOR UPDATE OF l
    ),
    updated AS (
        UPDATE leads l
        SET assigned_to_user_id = v_target_id,
            organization_unit_id = v_target_unit_id,
            source_lead_id = (SELECT id FROM source_lead WHERE code = 'refer_lead'),
            updated_at = v_now
        FROM locked lk
        WHERE l.id = lk.id
        RETURNING l.id, lk.current_status_id
    ),
    inserted_events AS (
        INSERT INTO lead_events (
            lead_id, event_type_id, actor_user_id, previous_owner_id, new_owner_id,
            previous_status_id, new_status_id, occurred_at, remarks
        )
        SELECT u.id, v_event_type_id, p_actor, v_source_id, v_target_id,
               u.current_status_id, u.current_status_id, v_now, v_remarks
        FROM updated u
        RETURNING id, lead_id
    )
    SELECT ARRAY_AGG(lead_id ORDER BY lead_id), ARRAY_AGG(id ORDER BY lead_id)
    INTO v_moved_ids, v_event_ids
    FROM inserted_events;

    IF v_moved_ids IS NULL OR array_length(v_moved_ids, 1) IS NULL THEN
        RAISE EXCEPTION 'RM asal tidak memiliki lead aktif (Open/Pending) untuk dipindahkan.' USING ERRCODE = 'P0409';
    END IF;

    RETURN jsonb_build_object(
        'message', array_length(v_moved_ids, 1)::text || ' lead aktif berhasil dipindahkan ke ' || v_target_name,
        'movedCount', array_length(v_moved_ids, 1),
        'sourceOwnerUserId', v_source_id,
        'targetOwnerUserId', v_target_id,
        'movedLeadIds', to_jsonb(v_moved_ids),
        'eventIds', to_jsonb(v_event_ids)
    );
END;
$$;

-- ============================================================================
-- 5. fn_close_expired_leads (Set-Based)
-- ============================================================================

CREATE OR REPLACE FUNCTION fn_close_expired_leads(
    p_today date DEFAULT NULL,
    p_now timestamptz DEFAULT NULL,
    p_limit int DEFAULT 500
)
RETURNS integer
LANGUAGE plpgsql
AS $$
DECLARE
    v_today date := COALESCE(p_today, (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date);
    v_now timestamptz := COALESCE(p_now, CURRENT_TIMESTAMP);
    v_closed_status_id uuid;
    v_event_type_id uuid;
    v_closed_count int;
BEGIN
    SELECT id INTO v_closed_status_id FROM statuses WHERE is_active = TRUE AND UPPER(code) = 'CLOSED_BY_SYSTEM' LIMIT 1;
    SELECT id INTO v_event_type_id FROM lead_event_types WHERE is_active = TRUE AND UPPER(code) = 'LEAD_SYSTEM_CLOSED' LIMIT 1;
    IF v_closed_status_id IS NULL OR v_event_type_id IS NULL THEN
        RAISE EXCEPTION 'Konfigurasi status CLOSED_BY_SYSTEM / event LEAD_SYSTEM_CLOSED tidak ditemukan.' USING ERRCODE = 'P0500';
    END IF;

    WITH batch AS (
        SELECT l.id, l.current_status_id
        FROM leads l
        JOIN statuses st ON st.id = l.current_status_id
        JOIN status_classes sc ON sc.id = st.status_class_id
        WHERE sc.code IN ('OPEN','PENDING')
          AND (l.due_date < v_today OR l.expired_date < v_today)
        ORDER BY l.id
        LIMIT GREATEST(1, COALESCE(p_limit, 500))
        FOR UPDATE OF l SKIP LOCKED
    ),
    updated AS (
        UPDATE leads l
        SET current_status_id = v_closed_status_id,
            closed_at = v_now,
            updated_at = v_now
        FROM batch b
        WHERE l.id = b.id
        RETURNING l.id, b.current_status_id AS prev_status_id
    ),
    logged AS (
        INSERT INTO lead_events (
            lead_id, event_type_id, actor_user_id, previous_owner_id, new_owner_id,
            previous_status_id, new_status_id, occurred_at, remarks
        )
        SELECT u.id, v_event_type_id, NULL, NULL, NULL,
               u.prev_status_id, v_closed_status_id, v_now,
               'Lead melewati tenggat (due_date / expired_date)'
        FROM updated u
        RETURNING id
    )
    SELECT COUNT(*)::int INTO v_closed_count FROM logged;

    RETURN COALESCE(v_closed_count, 0);
END;
$$;

-- ============================================================================
-- 6. fn_decide_leave_request
-- ============================================================================

CREATE OR REPLACE FUNCTION fn_decide_leave_request(
    p_actor uuid,
    p_leave_id uuid,
    p_decision text,
    p_now timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
    v_now timestamptz := COALESCE(p_now, CURRENT_TIMESTAMP);
    v_decision text := UPPER(BTRIM(COALESCE(p_decision, '')));
    v_lr leave_requests%ROWTYPE;
    v_cur_status_code text;
    v_new_status_id uuid;
    v_cuti_mode_id uuid;
    v_holds_approver_seat boolean;
BEGIN
    IF v_decision NOT IN ('APPROVED', 'REJECTED') THEN
        RAISE EXCEPTION 'Keputusan harus APPROVED atau REJECTED.' USING ERRCODE = 'P0400';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM users WHERE id = p_actor AND is_active = TRUE) THEN
        RAISE EXCEPTION 'User tidak ditemukan.' USING ERRCODE = 'P0404';
    END IF;

    SELECT * INTO v_lr FROM leave_requests WHERE id = p_leave_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Pengajuan cuti tidak ditemukan.' USING ERRCODE = 'P0404';
    END IF;

    v_holds_approver_seat := EXISTS (
        SELECT 1
        FROM user_assignments ua
        JOIN positions p ON p.id = ua.position_id AND p.is_active = TRUE
        JOIN organization_units ou ON ou.id = p.organization_unit_id AND ou.is_active = TRUE
        WHERE ua.user_id = p_actor
          AND ua.position_id = v_lr.approver_position_id
          AND ua.valid_from <= CURRENT_TIMESTAMP
          AND (ua.valid_until IS NULL OR ua.valid_until > CURRENT_TIMESTAMP)
    );
    IF p_actor = v_lr.applicant_user_id OR NOT v_holds_approver_seat THEN
        RAISE EXCEPTION 'Anda tidak memiliki akses untuk tindakan ini.' USING ERRCODE = 'P0403';
    END IF;

    SELECT code INTO v_cur_status_code FROM leave_statuses WHERE id = v_lr.status_id;
    IF v_cur_status_code <> 'PENDING' THEN
        RAISE EXCEPTION 'Pengajuan sudah diputuskan.' USING ERRCODE = 'P0409';
    END IF;

    SELECT id INTO v_new_status_id FROM leave_statuses WHERE is_active = TRUE AND UPPER(code) = v_decision LIMIT 1;
    IF v_new_status_id IS NULL THEN
        RAISE EXCEPTION 'Konfigurasi status cuti tidak ditemukan.' USING ERRCODE = 'P0500';
    END IF;

    UPDATE leave_requests
    SET status_id = v_new_status_id,
        decided_by = p_actor,
        decided_at = v_now,
        updated_at = v_now
    WHERE id = p_leave_id;

    IF v_decision = 'APPROVED' THEN
        SELECT id INTO v_cuti_mode_id FROM work_modes WHERE is_active = TRUE AND UPPER(code) = 'CUTI' LIMIT 1;
        IF v_cuti_mode_id IS NULL THEN
            RAISE EXCEPTION 'Konfigurasi mode kerja CUTI tidak ditemukan.' USING ERRCODE = 'P0500';
        END IF;

        INSERT INTO attendance (user_id, business_date, work_mode_id, leave_request_id)
        SELECT v_lr.applicant_user_id, d::date, v_cuti_mode_id, v_lr.id
        FROM generate_series(v_lr.start_date, v_lr.end_date, interval '1 day') AS d
        ON CONFLICT (user_id, business_date) DO UPDATE
            SET work_mode_id = EXCLUDED.work_mode_id,
                leave_request_id = EXCLUDED.leave_request_id,
                updated_at = v_now;
    END IF;

    RETURN jsonb_build_object(
        'leaveRequestId', p_leave_id,
        'statusCode', v_decision,
        'message', CASE WHEN v_decision = 'APPROVED' THEN 'Pengajuan cuti disetujui.' ELSE 'Pengajuan cuti ditolak.' END
    );
END;
$$;

-- ============================================================================
-- 7. fn_checkin_attendance
-- ============================================================================

DROP FUNCTION IF EXISTS fn_checkin_attendance(uuid,text,date);
CREATE OR REPLACE FUNCTION fn_checkin_attendance(
    p_actor uuid,
    p_work_mode text,
    p_today date DEFAULT NULL,
    p_lat double precision DEFAULT NULL, p_lng double precision DEFAULT NULL, p_location text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
    v_today date := COALESCE(p_today, (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date);
    v_mode text := UPPER(BTRIM(COALESCE(p_work_mode, '')));
    v_existing_mode text;
    v_mode_id uuid;
    v_leave_id uuid := NULL;
    v_row jsonb;
BEGIN
    IF v_mode IN ('WFO','WFH') AND (p_lat IS NULL OR p_lng IS NULL OR NOT(p_lat BETWEEN -90 AND 90 AND p_lng BETWEEN -180 AND 180)) THEN
        RAISE EXCEPTION 'Izin lokasi dan koordinat GPS diperlukan untuk absen WFO/WFH.' USING ERRCODE='P0400';
    END IF;
    PERFORM id FROM users WHERE id=p_actor FOR UPDATE;
    IF v_mode = 'LEAVE' THEN
        v_mode := 'CUTI';
    END IF;
    IF v_mode NOT IN ('WFO', 'WFH', 'CUTI') THEN
        RAISE EXCEPTION 'Mode kehadiran harus WFO, WFH, atau CUTI.' USING ERRCODE = 'P0400';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM users WHERE id = p_actor AND is_active = TRUE) THEN
        RAISE EXCEPTION 'User tidak ditemukan.' USING ERRCODE = 'P0404';
    END IF;

    SELECT CASE WHEN UPPER(wm.code) = 'LEAVE' THEN 'CUTI' ELSE UPPER(wm.code) END
    INTO v_existing_mode
    FROM attendance a
    JOIN work_modes wm ON wm.id = a.work_mode_id
    WHERE a.user_id = p_actor AND a.business_date = v_today
    LIMIT 1;

    IF v_existing_mode IS NOT NULL THEN
        IF v_existing_mode <> v_mode THEN
            RAISE EXCEPTION 'Status kehadiran hari ini sudah terkunci dan tidak dapat diubah lagi.' USING ERRCODE = 'P0409';
        END IF;
    ELSE
        IF v_mode = 'CUTI' THEN
            SELECT lr.id INTO v_leave_id
            FROM leave_requests lr
            JOIN leave_statuses ls ON ls.id = lr.status_id
            WHERE lr.applicant_user_id = p_actor
              AND ls.code = 'APPROVED'
              AND lr.start_date <= v_today
              AND lr.end_date >= v_today
            ORDER BY lr.decided_at DESC NULLS LAST, lr.id
            LIMIT 1;
            IF v_leave_id IS NULL THEN
                RAISE EXCEPTION 'CUTI memerlukan pengajuan yang sudah disetujui untuk hari ini.' USING ERRCODE = 'P0400';
            END IF;
        END IF;

        SELECT id INTO v_mode_id FROM work_modes WHERE is_active = TRUE AND UPPER(code) = v_mode LIMIT 1;
        IF v_mode_id IS NULL THEN
            RAISE EXCEPTION 'Konfigurasi mode kerja tidak ditemukan.' USING ERRCODE = 'P0500';
        END IF;

        INSERT INTO attendance (user_id, business_date, work_mode_id, leave_request_id, latitude, longitude, location_name)
        VALUES (p_actor, v_today, v_mode_id, v_leave_id, CASE WHEN v_mode<>'CUTI' THEN p_lat END, CASE WHEN v_mode<>'CUTI' THEN p_lng END, fn_sanitize_location(p_location))
        ON CONFLICT (user_id, business_date) DO NOTHING;

        SELECT CASE WHEN UPPER(wm.code) = 'LEAVE' THEN 'CUTI' ELSE UPPER(wm.code) END
        INTO v_existing_mode
        FROM attendance a
        JOIN work_modes wm ON wm.id = a.work_mode_id
        WHERE a.user_id = p_actor AND a.business_date = v_today
        LIMIT 1;

        IF v_existing_mode IS NOT NULL AND v_existing_mode <> v_mode THEN
            RAISE EXCEPTION 'Status kehadiran hari ini sudah terkunci dan tidak dapat diubah lagi.' USING ERRCODE = 'P0409';
        END IF;
    END IF;

    SELECT jsonb_build_object(
        'checkedIn', TRUE,
        'attendanceId', a.id,
        'businessDate', a.business_date,
        'workModeId', a.work_mode_id,
        'workModeCode', wm.code,
        'workModeName', wm.name,
        'leaveRequestId', a.leave_request_id,
        'checkedInAt', a.created_at,
        'updatedAt', a.updated_at, 'latitude', a.latitude, 'longitude', a.longitude, 'locationName', a.location_name
    ) INTO v_row
    FROM attendance a
    JOIN work_modes wm ON wm.id = a.work_mode_id
    WHERE a.user_id = p_actor AND a.business_date = v_today
    LIMIT 1;

    RETURN v_row;
END;
$$;
