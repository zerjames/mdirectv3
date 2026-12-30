-- R__01_working_days_and_helpers.sql: Working-Day Functions (Mon-Fri minus weekday CUTI) & Scope/Hierarchy Helpers
SET search_path = public;

-- ============================================================================
-- 1. Working-Day Functions (Monday-Friday ONLY, excluding Saturday & Sunday)
-- ============================================================================

CREATE OR REPLACE FUNCTION fn_count_working_days(p_start date, p_end date)
RETURNS integer
LANGUAGE sql
IMMUTABLE
AS $$
    SELECT CASE
        WHEN p_start IS NULL OR p_end IS NULL OR p_start > p_end THEN 0
        ELSE COALESCE((
            SELECT COUNT(*)::integer
            FROM generate_series(p_start, p_end, interval '1 day') AS d
            WHERE EXTRACT(ISODOW FROM d) BETWEEN 1 AND 5
        ), 0)
    END;
$$;

CREATE OR REPLACE FUNCTION fn_count_user_working_days(
    p_user_id uuid,
    p_start date,
    p_end date
)
RETURNS integer
LANGUAGE sql
STABLE
AS $$
    SELECT CASE
        WHEN p_user_id IS NULL OR p_start IS NULL OR p_end IS NULL OR p_start > p_end THEN 0
        ELSE GREATEST(
            0,
            fn_count_working_days(p_start, p_end) - COALESCE((
                SELECT COUNT(DISTINCT leave_day)::integer
                FROM (
                    SELECT a.business_date AS leave_day
                    FROM attendance a
                    JOIN work_modes wm ON wm.id = a.work_mode_id
                    WHERE a.user_id = p_user_id
                      AND wm.code = 'CUTI'
                      AND a.business_date BETWEEN p_start AND p_end
                      AND EXTRACT(ISODOW FROM a.business_date) BETWEEN 1 AND 5
                    UNION
                    SELECT d::date AS leave_day
                    FROM leave_requests lr
                    JOIN leave_statuses ls ON ls.id = lr.status_id
                    CROSS JOIN LATERAL generate_series(
                        GREATEST(lr.start_date, p_start),
                        LEAST(lr.end_date, p_end),
                        interval '1 day'
                    ) AS d
                    WHERE lr.applicant_user_id = p_user_id
                      AND ls.code = 'APPROVED'
                      AND lr.start_date <= p_end
                      AND lr.end_date >= p_start
                      AND EXTRACT(ISODOW FROM d) BETWEEN 1 AND 5
                ) weekday_cuti
            ), 0)
        )
    END;
$$;


-- ============================================================================
-- 3. Scope, Role & Formatting Helpers (PostgreSQL Single Source of Truth)
-- ============================================================================

CREATE OR REPLACE FUNCTION fn_actor_descendants(p_actor uuid)
RETURNS TABLE(user_id uuid)
LANGUAGE sql
STABLE
AS $$
    WITH RECURSIVE active AS (
        SELECT a.user_id, a.position_id
        FROM user_assignments a
        JOIN positions p ON p.id = a.position_id
        JOIN users u ON u.id = a.user_id
        JOIN organization_units ou ON ou.id = p.organization_unit_id
        WHERE u.is_active = TRUE
          AND p.is_active = TRUE
          AND ou.is_active = TRUE
          AND a.valid_from <= CURRENT_TIMESTAMP
          AND (a.valid_until IS NULL OR a.valid_until > CURRENT_TIMESTAMP)
    ),
    tree(id) AS (
        SELECT position_id FROM active WHERE active.user_id = p_actor
        UNION
        SELECT p.id
        FROM positions p
        JOIN tree t ON p.reports_to_position_id = t.id
        WHERE p.is_active = TRUE
    )
    SELECT DISTINCT a.user_id
    FROM active a
    JOIN tree t ON t.id = a.position_id
    WHERE a.user_id <> p_actor;
$$;

CREATE OR REPLACE FUNCTION fn_actor_scoped_units(p_actor uuid)
RETURNS TABLE(unit_id uuid)
LANGUAGE sql
STABLE
AS $$
    WITH RECURSIVE tree(id) AS (
        SELECT ou.id
        FROM user_monitoring_scopes s
        JOIN organization_units ou ON ou.id = s.organization_unit_id
        WHERE s.user_id = p_actor
          AND ou.is_active = TRUE
        UNION
        SELECT ou.id
        FROM organization_units ou
        JOIN tree t ON ou.parent_unit_id = t.id
        WHERE ou.is_active = TRUE
    )
    SELECT id AS unit_id FROM tree;
$$;

CREATE OR REPLACE FUNCTION fn_actor_monitored_users(p_actor uuid)
RETURNS TABLE(user_id uuid)
LANGUAGE sql
STABLE
AS $$
    SELECT d.user_id
    FROM fn_actor_descendants(p_actor) d
    UNION
    SELECT DISTINCT ua.user_id
    FROM user_assignments ua
    JOIN positions p ON p.id = ua.position_id
    JOIN users u ON u.id = ua.user_id
    WHERE p.organization_unit_id IN (SELECT su.unit_id FROM fn_actor_scoped_units(p_actor) su)
      AND p.is_active = TRUE
      AND u.is_active = TRUE
      AND ua.valid_from <= CURRENT_TIMESTAMP
      AND (ua.valid_until IS NULL OR ua.valid_until > CURRENT_TIMESTAMP)
      AND ua.user_id <> p_actor;
$$;

CREATE OR REPLACE FUNCTION fn_user_ui_role(p_user_id uuid)
RETURNS text
LANGUAGE sql
STABLE
AS $$
    SELECT CASE
        WHEN EXISTS (
            SELECT 1
            FROM user_monitoring_scopes s
            JOIN organization_units ou ON ou.id = s.organization_unit_id
            WHERE s.user_id = p_user_id
              AND ou.is_active = TRUE
        ) THEN 'HQ'
        WHEN EXISTS (
            SELECT 1
            FROM user_assignments a
            JOIN positions p ON p.id = a.position_id AND p.is_active = TRUE
            JOIN positions child ON child.reports_to_position_id = p.id AND child.is_active = TRUE
            WHERE a.user_id = p_user_id
              AND a.valid_from <= CURRENT_TIMESTAMP
              AND (a.valid_until IS NULL OR a.valid_until > CURRENT_TIMESTAMP)
        ) THEN 'SPV'
        ELSE 'RM'
    END;
$$;

CREATE OR REPLACE FUNCTION fn_sanitize_location(p_loc text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
    SELECT NULLIF(
        BTRIM(
            REGEXP_REPLACE(
                REGEXP_REPLACE(
                    COALESCE(p_loc, ''),
                    '\(?\s*-?\d{1,2}\.\d{3,}\s*,\s*-?\d{1,3}\.\d{3,}\s*\)?',
                    '',
                    'g'
                ),
                '\s{2,}',
                ' ',
                'g'
            ),
            ' ,-'
        ),
        ''
    );
$$;

CREATE OR REPLACE FUNCTION fn_format_date_label_id(p_date date, p_today date)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
    SELECT CASE
        WHEN p_date IS NULL THEN 'Tanggal Sebelumnya'
        WHEN p_date = p_today THEN 'Hari Ini'
        WHEN p_date = (p_today - 1) THEN 'Kemarin'
        ELSE LPAD(EXTRACT(DAY FROM p_date)::int::text, 2, '0') || ' ' ||
             (ARRAY['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'])[EXTRACT(MONTH FROM p_date)::int] || ' ' ||
             EXTRACT(YEAR FROM p_date)::int::text
    END;
$$;

