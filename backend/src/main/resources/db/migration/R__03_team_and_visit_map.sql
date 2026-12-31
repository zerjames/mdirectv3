-- R__03_team_and_visit_map.sql: Team Monitoring & Visit Map JSONB Read Functions
SET search_path = public;

-- 4.1 fn_team_monitoring
CREATE OR REPLACE FUNCTION fn_team_monitoring(
    p_actor uuid,
    p_start_date date DEFAULT NULL,
    p_end_date date DEFAULT NULL,
    p_status text DEFAULT 'ALL',
    p_branch_id uuid DEFAULT NULL,
    p_search text DEFAULT NULL,
    p_head_user_id uuid DEFAULT NULL,
    p_today date DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
    v_today date := COALESCE(p_today, (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date);
    v_end date := COALESCE(p_end_date, v_today);
    v_start date := COALESCE(p_start_date, v_end - 6);
    v_tmp date;
    v_range_days int;
    v_working_days int;
    v_status_filter text := UPPER(COALESCE(NULLIF(BTRIM(p_status), ''), 'ALL'));
    v_search text := NULLIF(BTRIM(COALESCE(p_search, '')), '');
    v_result jsonb;
BEGIN
    IF v_start > v_end THEN
        v_tmp := v_start;
        v_start := v_end;
        v_end := v_tmp;
    END IF;
    IF (v_end - v_start) > 365 THEN
        v_start := v_end - 365;
    END IF;
    v_range_days := (v_end - v_start) + 1;
    v_working_days := fn_count_working_days(v_start, v_end);

    WITH
    desc_users AS (
        SELECT user_id FROM fn_actor_descendants(p_actor)
    ),
    scoped_units AS (
        SELECT unit_id FROM fn_actor_scoped_units(p_actor)
    ),
    owner_ids AS (
        SELECT p_actor AS user_id
        UNION
        SELECT user_id FROM desc_users
    ),
    monitored AS (
        SELECT user_id FROM fn_actor_monitored_users(p_actor)
    ),
    actor_profile AS (
        SELECT
            vp.user_id,
            vp.username,
            vp.sales_account,
            vp.full_name,
            COALESCE(vp.position_name, 'Staff') AS position_name,
            vp.position_code,
            vp.position_id,
            vp.assignment_id,
            vp.unit_id,
            vp.unit_code,
            COALESCE(vp.unit_name, 'Bank Muamalat') AS unit_name,
            vp.region,
            fn_user_ui_role(vp.user_id) AS ui_role,
            vp.role_codes,
            (fn_user_ui_role(vp.user_id) IN ('HQ', 'SPV')) AS can_monitor_team,
            COALESCE(vp.unit_code, vp.sales_account) AS mkt_codes,
            vp.supervisor_sales_account,
            vp.supervisor_name,
            vp.supervisor_position_name,
            vp.attendance_today,
            vp.attendance_checked_in_at,
            vp.work_start_time,
            vp.cutoff_time,
            vp.timezone,
            vp.unread_content_count
        FROM v_user_profiles vp
        WHERE vp.user_id = p_actor
          AND vp.is_active = TRUE
        LIMIT 1
    ),
    approved_leave_today AS (
        SELECT DISTINCT uid AS user_id
        FROM (
            SELECT a.user_id AS uid
            FROM v_attendance_enriched a
            WHERE a.user_id IN (SELECT user_id FROM monitored)
              AND UPPER(a.work_mode_code) IN ('CUTI', 'LEAVE')
              AND a.business_date = v_today
            UNION
            SELECT lr.applicant_user_id AS uid
            FROM v_leave_requests_enriched lr
            WHERE lr.applicant_user_id IN (SELECT user_id FROM monitored)
              AND lr.status_code = 'APPROVED'
              AND lr.start_date <= v_today
              AND lr.end_date >= v_today
        ) t
    ),
    cuti_days_map AS (
        SELECT user_id, COUNT(DISTINCT leave_day)::int AS cuti_days
        FROM (
            SELECT a.user_id, a.business_date AS leave_day
            FROM v_attendance_enriched a
            WHERE a.user_id IN (SELECT user_id FROM monitored)
              AND UPPER(a.work_mode_code) IN ('CUTI', 'LEAVE')
              AND a.business_date BETWEEN v_start AND v_end
              AND fn_is_business_day(a.business_date)
            UNION
            SELECT lr.applicant_user_id AS user_id, d::date AS leave_day
            FROM v_leave_requests_enriched lr
            CROSS JOIN LATERAL generate_series(
                GREATEST(lr.start_date, v_start),
                LEAST(lr.end_date, v_end),
                interval '1 day'
            ) d
            WHERE lr.applicant_user_id IN (SELECT user_id FROM monitored)
              AND lr.status_code = 'APPROVED'
              AND lr.start_date <= v_end
              AND lr.end_date >= v_start
              AND fn_is_business_day(d::date)
        ) c
        GROUP BY user_id
    ),
    lead_counts AS (
        SELECT
            l.assigned_to_user_id AS user_id,
            COUNT(*) FILTER (
                WHERE l.status_class_code IN ('OPEN','PENDING')
                  AND EXISTS (
                      SELECT 1
                      FROM v_lead_activity_details la
                      WHERE la.lead_id = l.lead_id AND (la.occurred_at AT TIME ZONE 'Asia/Jakarta')::date = v_today
                  )
            )::int AS actioned_count,
            COUNT(*) FILTER (WHERE l.status_class_code IN ('OPEN','PENDING'))::int AS active_leads,
            COUNT(*) FILTER (WHERE l.status_class_code IN ('CLOSED_WON','CLOSED_LOST','CLOSED_BY_SYSTEM'))::int AS closed_total,
            COUNT(*) FILTER (WHERE l.status_class_code = 'CLOSED_WON')::int AS closed_won,
            COUNT(*) FILTER (WHERE l.status_class_code = 'CLOSED_LOST')::int AS closed_lost,
            COUNT(*) FILTER (WHERE l.status_class_code = 'CLOSED_BY_SYSTEM')::int AS closed_by_system,
            COUNT(*) FILTER (WHERE l.status_class_code IN ('OPEN','PENDING') AND l.due_date IS NOT NULL AND l.due_date < v_today)::int AS overdue_count
        FROM v_leads_enriched l
        WHERE l.assigned_to_user_id IN (SELECT user_id FROM monitored)
          AND (
              l.assigned_to_user_id IN (SELECT user_id FROM owner_ids)
              OR l.organization_unit_id IN (SELECT unit_id FROM scoped_units)
          )
          AND (l.created_at AT TIME ZONE 'Asia/Jakarta')::date <= v_end
          AND (
              l.status_class_code IN ('OPEN','PENDING')
              OR COALESCE((l.closed_at AT TIME ZONE 'Asia/Jakarta')::date, (l.created_at AT TIME ZONE 'Asia/Jakarta')::date) >= v_start
          )
        GROUP BY l.assigned_to_user_id
    ),
    activity_counts AS (
        SELECT
            a.performed_by AS user_id,
            COUNT(DISTINCT a.id) FILTER (WHERE a.kpi_channel = 'CALL')::int AS total_calls,
            COUNT(DISTINCT a.id) FILTER (WHERE a.kpi_channel = 'VISIT')::int AS total_visits
        FROM v_activity_enriched a
        WHERE a.performed_by IN (SELECT user_id FROM monitored)
          AND (a.occurred_at AT TIME ZONE 'Asia/Jakarta')::date BETWEEN v_start AND v_end
        GROUP BY a.performed_by
    ),
    att_today AS (
        SELECT DISTINCT ON (a.user_id)
            a.user_id,
            a.work_mode_code AS work_mode_code
        FROM v_attendance_enriched a
        WHERE a.user_id IN (SELECT user_id FROM monitored)
          AND a.business_date = v_today
        ORDER BY a.user_id, a.checked_in_at DESC
    ),
    member_base AS (
        SELECT
            vp.user_id,
            vp.username,
            vp.sales_account,
            vp.full_name AS name,
            COALESCE(vp.position_name, 'Staff') AS position,
            fn_user_ui_role(vp.user_id) AS role,
            vp.unit_id,
            vp.unit_code,
            COALESCE(vp.unit_name, 'Bank Muamalat') AS unit_name,
            vp.region,
            COALESCE(vp.unit_code, vp.sales_account) AS mkt_codes,
            COALESCE(lc.actioned_count, 0) AS actioned_count,
            COALESCE(lc.active_leads, 0) AS active_leads,
            COALESCE(lc.closed_total, 0) AS closed_total,
            (COALESCE(lc.active_leads, 0) + COALESCE(lc.closed_total, 0)) AS total_leads,
            LEAST(COALESCE(lc.closed_won, 0), COALESCE(lc.closed_total, 0)) AS closed_won,
            COALESCE(lc.closed_lost,0) AS closed_lost,
            COALESCE(lc.closed_by_system,0) AS closed_by_system,
            COALESCE(lc.overdue_count, 0) AS overdue_count,
            COALESCE(ac.total_calls, 0) AS total_calls,
            COALESCE(ac.total_visits, 0) AS total_visits,
            LEAST(v_working_days, COALESCE(cd.cuti_days, 0)) AS cuti_days,
            fn_count_user_working_days(vp.user_id, v_start, v_end) AS active_work_days,
            COALESCE(atd.work_mode_code, 'Belum Check-In') AS raw_attendance,
            (alt.user_id IS NOT NULL) AS has_approved_leave_today
        FROM monitored m
        JOIN v_user_profiles vp ON vp.user_id = m.user_id AND vp.is_active = TRUE
        LEFT JOIN lead_counts lc ON lc.user_id = m.user_id
        LEFT JOIN activity_counts ac ON ac.user_id = m.user_id
        LEFT JOIN cuti_days_map cd ON cd.user_id = m.user_id
        LEFT JOIN approved_leave_today alt ON alt.user_id = m.user_id
        LEFT JOIN att_today atd ON atd.user_id = m.user_id
    ),
    member_eval AS (
        SELECT
            mb.*,
            ct.target_value AS call_target, vt.target_value AS visit_target,
            (
                LOWER(BTRIM(mb.raw_attendance)) IN ('cuti', 'leave')
                OR mb.has_approved_leave_today
                OR (v_working_days > 0 AND mb.active_work_days = 0)
            ) AS on_leave,
            CASE
                WHEN (fn_calendar_coverage(v_start,v_end)->>'dataComplete')::boolean AND mb.active_work_days > 0 THEN ROUND(mb.total_calls::numeric / mb.active_work_days::numeric, 1)::double precision
                ELSE NULL::double precision
            END AS avg_call,
            CASE
                WHEN (fn_calendar_coverage(v_start,v_end)->>'dataComplete')::boolean AND mb.active_work_days > 0 THEN ROUND(mb.total_visits::numeric / mb.active_work_days::numeric, 1)::double precision
                ELSE NULL::double precision
            END AS avg_visit
        FROM member_base mb
        LEFT JOIN v_metric_targets ct ON ct.user_id=mb.user_id AND ct.metric_key='call'
        LEFT JOIN v_metric_targets vt ON vt.user_id=mb.user_id AND vt.metric_key='visit'
    ),
    member_classified AS (
        SELECT
            me.*,
            CASE
                WHEN me.on_leave THEN 'Cuti'
                WHEN UPPER(me.raw_attendance) = 'WFA' THEN 'WFH'
                ELSE me.raw_attendance
            END AS attendance_today,
            CASE
                WHEN me.on_leave THEN 'Cuti Resmi'
                WHEN me.call_target IS NULL AND me.visit_target IS NULL THEN 'Tanpa target'
                WHEN UPPER(me.raw_attendance) IN ('WFH', 'WFA') THEN 'WFH'
                WHEN UPPER(me.raw_attendance) = 'WFO' THEN 'WFO'
                WHEN NULLIF(BTRIM(me.raw_attendance), '') IS NULL OR LOWER(me.raw_attendance) LIKE '%belum%' THEN 'Belum Check-In'
                ELSE me.raw_attendance
            END AS attendance_display,
            CASE
                WHEN me.on_leave THEN 'cuti'
                WHEN UPPER(me.raw_attendance) IN ('WFH', 'WFA') THEN 'wfh'
                WHEN UPPER(me.raw_attendance) = 'WFO' THEN 'wfo'
                WHEN NULLIF(BTRIM(me.raw_attendance), '') IS NULL OR LOWER(me.raw_attendance) LIKE '%belum%' THEN 'missing'
                ELSE 'wfo'
            END AS attendance_tone,
            (NOT me.on_leave AND me.avg_call >= me.call_target) AS call_met,
            (NOT me.on_leave AND me.avg_visit >= me.visit_target) AS visit_met,
            CASE
                WHEN me.on_leave THEN 'CUTI'
                WHEN me.call_target IS NULL AND me.visit_target IS NULL THEN 'NO_TARGET'
                WHEN coalesce(me.avg_call >= me.call_target,me.call_target IS NULL) AND coalesce(me.avg_visit >= me.visit_target,me.visit_target IS NULL) THEN 'GREEN'
                WHEN me.avg_call >= me.call_target OR me.avg_visit >= me.visit_target THEN 'YELLOW'
                ELSE 'RED'
            END AS performance_status,
            CASE
                WHEN me.on_leave THEN 'Cuti'
                WHEN me.call_target IS NULL AND me.visit_target IS NULL THEN 'Tanpa target'
                WHEN coalesce(me.avg_call >= me.call_target,me.call_target IS NULL) AND coalesce(me.avg_visit >= me.visit_target,me.visit_target IS NULL) THEN 'Hijau'
                WHEN me.avg_call >= me.call_target OR me.avg_visit >= me.visit_target THEN 'Kuning'
                ELSE 'Merah'
            END AS status_label,
            CASE
                WHEN me.on_leave THEN 'Cuti Resmi · Dikecualikan'
                WHEN me.call_target IS NULL AND me.visit_target IS NULL THEN 'Tanpa target'
                WHEN coalesce(me.avg_call >= me.call_target,me.call_target IS NULL) AND coalesce(me.avg_visit >= me.visit_target,me.visit_target IS NULL) THEN 'Target Tercapai'
                WHEN me.avg_call >= me.call_target THEN 'Visit Kurang'
                WHEN me.avg_visit >= me.visit_target THEN 'Call Kurang'
                ELSE 'Call & Visit Kurang'
            END AS sublabel,
            ((me.avg_call / nullif(me.call_target,0)::double precision) + (me.avg_visit / nullif(me.visit_target,0)::double precision)) AS achievement_score
        FROM member_eval me
    ),
    member_ordered AS (
        SELECT
            mc.*,
            CASE mc.performance_status
                WHEN 'RED' THEN 0
                WHEN 'YELLOW' THEN 1
                WHEN 'GREEN' THEN 2
                ELSE 3
            END AS status_rank
        FROM member_classified mc
    ),
    hq_flag AS (
        SELECT (
            (SELECT ui_role FROM actor_profile) = 'HQ'
            AND EXISTS (SELECT 1 FROM member_ordered WHERE role = 'SPV')
        ) AS is_hq_drilldown
    ),
    head_summaries_all AS (
        SELECT
            h.user_id AS head_user_id,
            COALESCE(h.unit_id::text, h.unit_code, h.unit_name, h.user_id::text) AS unit_key,
            COALESCE(h.unit_name, h.mkt_codes, h.unit_code, 'Cabang') AS unit_name,
            h.attendance_display,
            h.attendance_tone,
            jsonb_build_object(
                'userId', h.user_id,
                'username', h.username,
                'salesAccount', h.sales_account,
                'nik', h.sales_account,
                'name', h.name,
                'position', h.position,
                'role', h.role,
                'unitId', h.unit_id,
                'unitCode', h.unit_code,
                'unitName', h.unit_name,
                'region', h.region,
                'mktCodes', h.mkt_codes,
                'attendanceToday', h.attendance_today,
                'attendanceDisplay', h.attendance_display,
                'attendanceTone', h.attendance_tone,
                'onLeave', h.on_leave
            ) AS head_json,
            h.name AS head_name,
            h.sales_account AS head_sales_account,
            h.position AS head_position,
            COALESCE(rm_agg.rm_count, 0) AS rm_count,
            COALESCE(rm_agg.red_count, 0) AS red_count,
            COALESCE(rm_agg.yellow_count, 0) AS yellow_count,
            COALESCE(rm_agg.green_count, 0) AS green_count,
            COALESCE(rm_agg.cuti_count, 0) AS cuti_count,
            COALESCE(rm_agg.total_leads, 0) AS total_leads,
            COALESCE(rm_agg.total_active_leads, 0) AS total_active_leads,
            COALESCE(rm_agg.total_closed_total, 0) AS total_closed_total,
            COALESCE(rm_agg.total_closed_won, 0) AS total_closed_won,
            COALESCE(rm_agg.total_closed_lost, 0) AS total_closed_lost,
            COALESCE(rm_agg.total_closed_by_system,0) AS total_closed_by_system
        FROM member_ordered h
        LEFT JOIN LATERAL (
            SELECT
                COUNT(*)::int AS rm_count,
                COUNT(*) FILTER (WHERE r.performance_status = 'RED')::int AS red_count,
                COUNT(*) FILTER (WHERE r.performance_status = 'YELLOW')::int AS yellow_count,
                COUNT(*) FILTER (WHERE r.performance_status = 'GREEN')::int AS green_count,
                COUNT(*) FILTER (WHERE r.performance_status = 'CUTI')::int AS cuti_count,
                COALESCE(SUM(r.total_leads), 0)::int AS total_leads,
                COALESCE(SUM(r.active_leads), 0)::int AS total_active_leads,
                COALESCE(SUM(r.closed_total), 0)::int AS total_closed_total,
                COALESCE(SUM(r.closed_won), 0)::int AS total_closed_won,
                COALESCE(SUM(r.closed_lost), 0)::int AS total_closed_lost,
                COALESCE(SUM(r.closed_by_system),0)::int AS total_closed_by_system
            FROM member_ordered r
            WHERE r.role = 'RM'
              AND (
                  (h.unit_id IS NOT NULL AND r.unit_id = h.unit_id)
                  OR (h.unit_id IS NULL AND h.unit_code IS NOT NULL AND r.unit_code = h.unit_code)
                  OR (h.unit_id IS NULL AND h.unit_code IS NULL AND r.unit_name = h.unit_name)
              )
        ) rm_agg ON TRUE
        WHERE h.role = 'SPV'
    ),
    active_head AS (
        SELECT *
        FROM head_summaries_all
        WHERE p_head_user_id IS NOT NULL
          AND head_user_id = p_head_user_id
        LIMIT 1
    ),
    head_search_filtered AS (
        SELECT *
        FROM head_summaries_all hs
        WHERE v_search IS NULL
           OR (hs.head_name || ' ' || hs.head_sales_account || ' ' || hs.unit_name || ' ' || hs.head_position) ILIKE ('%' || v_search || '%')
    ),
    head_final AS (
        SELECT *
        FROM head_search_filtered hs
        WHERE v_status_filter = 'ALL'
           OR (v_status_filter = 'RED' AND hs.red_count > 0)
           OR (v_status_filter = 'YELLOW' AND hs.yellow_count > 0)
           OR (v_status_filter = 'GREEN' AND hs.green_count > 0)
           OR (v_status_filter = 'CUTI' AND hs.cuti_count > 0)
        ORDER BY hs.red_count DESC, hs.yellow_count DESC, LOWER(hs.head_name) ASC
    ),
    scoped_rms AS (
        SELECT mo.*
        FROM member_ordered mo
        WHERE (
            p_head_user_id IS NULL
            OR NOT EXISTS (SELECT 1 FROM active_head)
            OR (
                mo.role = 'RM'
                AND EXISTS (
                    SELECT 1
                    FROM member_ordered h
                    WHERE h.user_id = p_head_user_id
                      AND (
                          (h.unit_id IS NOT NULL AND mo.unit_id = h.unit_id)
                          OR (h.unit_id IS NULL AND h.unit_code IS NOT NULL AND mo.unit_code = h.unit_code)
                          OR (h.unit_id IS NULL AND h.unit_code IS NULL AND mo.unit_name = h.unit_name)
                      )
                )
            )
        )
    ),
    branch_opts AS (
        SELECT DISTINCT ON (COALESCE(sr.unit_id::text, sr.unit_code, sr.unit_name))
            COALESCE(sr.unit_id::text, sr.unit_code, sr.unit_name) AS id,
            COALESCE(sr.unit_name, sr.mkt_codes, sr.unit_code, 'Cabang') AS label
        FROM scoped_rms sr
        WHERE COALESCE(sr.unit_id::text, sr.unit_code, sr.unit_name) IS NOT NULL
        ORDER BY COALESCE(sr.unit_id::text, sr.unit_code, sr.unit_name), sr.unit_name
    ),
    rm_base_filtered AS (
        SELECT *
        FROM scoped_rms sr
        WHERE (p_branch_id IS NULL OR sr.unit_id = p_branch_id)
          AND (
              v_search IS NULL
              OR (sr.name || ' ' || sr.sales_account || ' ' || COALESCE(sr.username, '') || ' ' || sr.unit_name || ' ' || sr.position) ILIKE ('%' || v_search || '%')
          )
    ),
    rm_final AS (
        SELECT *
        FROM rm_base_filtered rbf
        WHERE v_status_filter = 'ALL'
           OR rbf.performance_status = v_status_filter
        ORDER BY
            rbf.status_rank ASC,
            CASE WHEN rbf.performance_status IN ('RED', 'YELLOW') THEN rbf.achievement_score ELSE 0 END ASC,
            CASE WHEN rbf.performance_status IN ('RED', 'YELLOW') THEN rbf.avg_call ELSE 0 END ASC,
            CASE WHEN rbf.performance_status IN ('RED', 'YELLOW') THEN rbf.avg_visit ELSE 0 END ASC,
            CASE WHEN rbf.performance_status = 'GREEN' THEN rbf.achievement_score ELSE 0 END DESC,
            LOWER(rbf.name) ASC
    )
    SELECT jsonb_build_object(
        'workingDayStats',fn_calendar_coverage(v_start,v_end),
        'supervisor', (
            SELECT jsonb_build_object(
                'userId', ap.user_id,
                'username', ap.username,
                'salesAccount', ap.sales_account,
                'nik', ap.sales_account,
                'name', ap.full_name,
                'position', ap.position_name,
                'positionCode', ap.position_code,
                'positionId', ap.position_id,
                'assignmentId', ap.assignment_id,
                'unitId', ap.unit_id,
                'unitCode', ap.unit_code,
                'unitName', ap.unit_name,
                'region', ap.region,
                'role', ap.ui_role,
                'roles', to_jsonb(ap.role_codes),
                'canMonitorTeam', ap.can_monitor_team,
                'mktCodes', ap.mkt_codes,
                'uplineNik', ap.supervisor_sales_account,
                'uplineSalesAccount', ap.supervisor_sales_account,
                'uplineName', ap.supervisor_name,
                'uplinePositionName', ap.supervisor_position_name,
                'attendanceToday', ap.attendance_today,
                'attendanceCheckedInAt', ap.attendance_checked_in_at,
                'unreadContentCount', ap.unread_content_count
            )
            FROM actor_profile ap
        ),
        'members', COALESCE((
            SELECT jsonb_agg(
                jsonb_build_object(
                    'userId', rf.user_id,
                    'username', rf.username,
                    'salesAccount', rf.sales_account,
                    'nik', rf.sales_account,
                    'name', rf.name,
                    'position', rf.position,
                    'role', rf.role,
                    'unitId', rf.unit_id,
                    'unitCode', rf.unit_code,
                    'unitName', rf.unit_name,
                    'region', rf.region,
                    'mktCodes', rf.mkt_codes,
                    'attendanceToday', rf.attendance_today,
                    'attendanceDisplay', rf.attendance_display,
                    'attendanceTone', rf.attendance_tone,
                    'actionedCount', rf.actioned_count,
                    'totalLeads', rf.total_leads,
                    'activeLeads', rf.active_leads,
                    'closedTotal', rf.closed_total,
                    'closedWon', rf.closed_won,
                    'closedLost', rf.closed_lost, 'closedBySystem', rf.closed_by_system,
                    'activeCount', rf.active_leads,
                    'closedCount', rf.closed_total,
                    'closedWonCount', rf.closed_won,
                    'overdueCount', rf.overdue_count,
                    'totalCalls', rf.total_calls,
                    'totalVisits', rf.total_visits,
                    'rangeDays', v_range_days,
                    'cutiDays', rf.cuti_days,
                    'activeWorkDays', rf.active_work_days,
                    'avgCallPerDay', rf.avg_call, 'callTarget', rf.call_target,
                    'avgVisitPerDay', rf.avg_visit, 'visitTarget', rf.visit_target,
                    'callMet', rf.call_met,
                    'visitMet', rf.visit_met,
                    'onLeave', rf.on_leave,
                    'performanceStatus', rf.performance_status,
                    'statusLabel', rf.status_label,
                    'sublabel', rf.sublabel
                )
            )
            FROM rm_final rf
        ), '[]'::jsonb),
        'branchHeads', COALESCE((
            SELECT jsonb_agg(
                jsonb_build_object(
                    'head', hf.head_json,
                    'unitKey', hf.unit_key,
                    'unitName', hf.unit_name,
                    'attendanceDisplay', hf.attendance_display,
                    'attendanceTone', hf.attendance_tone,
                    'rmCount', hf.rm_count,
                    'redCount', hf.red_count,
                    'yellowCount', hf.yellow_count,
                    'greenCount', hf.green_count,
                    'cutiCount', hf.cuti_count,
                    'totalLeads', hf.total_leads,
                    'totalActiveLeads', hf.total_active_leads,
                    'totalClosedTotal', hf.total_closed_total,
                    'totalClosedWon', hf.total_closed_won,
                    'totalClosedLost', hf.total_closed_lost, 'totalClosedBySystem', hf.total_closed_by_system
                )
            )
            FROM head_final hf
        ), '[]'::jsonb),
        'activeBranchHead', (
            SELECT jsonb_build_object(
                'head', ah.head_json,
                'unitKey', ah.unit_key,
                'unitName', ah.unit_name,
                'attendanceDisplay', ah.attendance_display,
                'attendanceTone', ah.attendance_tone,
                'rmCount', ah.rm_count,
                'redCount', ah.red_count,
                'yellowCount', ah.yellow_count,
                'greenCount', ah.green_count,
                'cutiCount', ah.cuti_count,
                'totalLeads', ah.total_leads,
                'totalActiveLeads', ah.total_active_leads,
                'totalClosedTotal', ah.total_closed_total,
                'totalClosedWon', ah.total_closed_won,
                'totalClosedLost', ah.total_closed_lost, 'totalClosedBySystem', ah.total_closed_by_system
            )
            FROM active_head ah
        ),
        'branchOptions', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('id', bo.id, 'label', bo.label) ORDER BY LOWER(bo.label))
            FROM branch_opts bo
        ), '[]'::jsonb),
        'isHqDrillDown', (SELECT is_hq_drilldown FROM hq_flag),
        'statusCounts', CASE
            WHEN (SELECT is_hq_drilldown FROM hq_flag) AND NOT EXISTS (SELECT 1 FROM active_head) THEN (
                SELECT jsonb_build_object(
                    'ALL', COUNT(*)::int,
                    'RED', COUNT(*) FILTER (WHERE red_count > 0)::int,
                    'YELLOW', COUNT(*) FILTER (WHERE yellow_count > 0)::int,
                    'GREEN', COUNT(*) FILTER (WHERE green_count > 0)::int,
                    'CUTI', COUNT(*) FILTER (WHERE cuti_count > 0)::int
                )
                FROM head_search_filtered
            )
            ELSE (
                SELECT jsonb_build_object(
                    'ALL', COUNT(*)::int,
                    'RED', COUNT(*) FILTER (WHERE performance_status = 'RED')::int,
                    'YELLOW', COUNT(*) FILTER (WHERE performance_status = 'YELLOW')::int,
                    'GREEN', COUNT(*) FILTER (WHERE performance_status = 'GREEN')::int,
                    'CUTI', COUNT(*) FILTER (WHERE performance_status = 'CUTI')::int
                )
                FROM rm_base_filtered
            )
        END,
        'startDate', v_start,
        'endDate', v_end,
        'rangeDays', v_range_days,
        'workingDays', v_working_days,
        'callTargetPerDay', (SELECT avg(call_target) FROM member_eval WHERE role='RM'),
        'visitTargetPerDay', (SELECT avg(visit_target) FROM member_eval WHERE role='RM')
    ) INTO v_result;

    RETURN v_result;
END;
$$;


-- 4.4 fn_visit_map
CREATE OR REPLACE FUNCTION fn_visit_map(
    p_actor uuid,
    p_start_date date DEFAULT NULL,
    p_end_date date DEFAULT NULL,
    p_branch_id uuid DEFAULT NULL,
    p_rm_nik text DEFAULT NULL,
    p_status text DEFAULT 'ALL',
    p_today date DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
    v_start date := p_start_date;
    v_end date := p_end_date;
    v_tmp date;
    v_rm_nik text := NULLIF(BTRIM(COALESCE(p_rm_nik, '')), '');
    v_status text := UPPER(COALESCE(NULLIF(BTRIM(p_status), ''), 'ALL'));
    v_ui_role text := fn_user_ui_role(p_actor);
    v_result jsonb;
BEGIN
    IF v_start IS NOT NULL AND v_end IS NOT NULL AND v_start > v_end THEN
        v_tmp := v_start;
        v_start := v_end;
        v_end := v_tmp;
    END IF;
    IF v_rm_nik IS NOT NULL AND UPPER(v_rm_nik) = 'ALL' THEN
        v_rm_nik := NULL;
    END IF;

    WITH
    desc_users AS (
        SELECT user_id FROM fn_actor_descendants(p_actor)
    ),
    scoped_units AS (
        SELECT unit_id FROM fn_actor_scoped_units(p_actor)
    ),
    owner_ids AS (
        SELECT p_actor AS user_id
        UNION
        SELECT user_id FROM desc_users
    ),
    monitored AS (
        SELECT
            vp.user_id,
            vp.sales_account,
            vp.full_name,
            fn_user_ui_role(vp.user_id) AS ui_role,
            vp.unit_id,
            vp.unit_name,
            vp.region
        FROM fn_actor_monitored_users(p_actor) m
        JOIN v_user_profiles vp ON vp.user_id = m.user_id AND vp.is_active = TRUE
    ),
    date_scoped_visits AS (
        SELECT
            vp.visit_point_id AS id,
            vp.activity_id,
            vp.lead_id,
            vp.client_name,
            vp.rm_user_id,
            vp.rm_sales_account AS rm_nik,
            vp.rm_name,
            vp.branch_id,
            vp.branch_code,
            vp.branch_name,
            vp.branch_region,
            vp.bm_name,
            vp.product,
            vp.status,
            vp.status_code,
            vp.status_name,
            vp.closed_result,
            vp.status_class_code,
            CASE vp.status_class_code
                WHEN 'CLOSED_WON' THEN 'closed_won'
                WHEN 'CLOSED_LOST' THEN 'closed_lost'
                WHEN 'CLOSED_BY_SYSTEM' THEN 'closed_by_system'
                ELSE 'pending'
            END AS outcome,
            vp.amount,
            vp.activity_type,
            vp.activity_result,
            COALESCE(fn_sanitize_location(vp.visit_location), 'Lokasi Visit Terverifikasi') AS visit_location,
            vp.lat,
            vp.lng,
            vp.visited_at,
            CASE WHEN array_length(vp.photo_keys, 1) >= 1 THEN vp.photo_keys[1] ELSE NULL END AS first_photo_key
        FROM v_visit_points vp
        WHERE (
            vp.assigned_to_user_id IN (SELECT user_id FROM owner_ids)
            OR vp.organization_unit_id IN (SELECT unit_id FROM scoped_units)
        )
        AND (v_start IS NULL OR vp.visited_date >= v_start)
        AND (v_end IS NULL OR vp.visited_date <= v_end)
        AND vp.lat BETWEEN -90 AND 90
        AND vp.lng BETWEEN -180 AND 180
    ),
    bm_by_branch AS (
        SELECT DISTINCT ON (unit_id)
            unit_id AS branch_id,
            full_name AS bm_name
        FROM monitored
        WHERE ui_role = 'SPV' AND unit_id IS NOT NULL
        ORDER BY unit_id, LOWER(full_name)
    ),
    branch_options_cte AS (
        SELECT DISTINCT ON (branch_id)
            branch_id,
            branch_name,
            COALESCE(bm_name, (SELECT bb.bm_name FROM bm_by_branch bb WHERE bb.branch_id = src.branch_id LIMIT 1)) AS bm_name,
            region
        FROM (
            SELECT
                m.unit_id AS branch_id,
                m.unit_name AS branch_name,
                NULL::text AS bm_name,
                m.region
            FROM monitored m
            WHERE m.ui_role <> 'HQ' AND m.unit_id IS NOT NULL
            UNION ALL
            SELECT
                dv.branch_id,
                dv.branch_name,
                dv.bm_name,
                dv.branch_region AS region
            FROM date_scoped_visits dv
            WHERE dv.branch_id IS NOT NULL
        ) src
        ORDER BY branch_id, bm_name NULLS LAST
    ),
    rm_options_cte AS (
        SELECT DISTINCT ON (nik)
            nik,
            name,
            branch_id,
            branch_name
        FROM (
            SELECT
                m.sales_account AS nik,
                m.full_name AS name,
                m.unit_id AS branch_id,
                m.unit_name AS branch_name
            FROM monitored m
            WHERE (m.ui_role = 'RM' OR NOT EXISTS (SELECT 1 FROM monitored m2 WHERE m2.ui_role = 'RM'))
              AND (p_branch_id IS NULL OR m.unit_id = p_branch_id)
            UNION ALL
            SELECT
                dv.rm_nik AS nik,
                dv.rm_name AS name,
                dv.branch_id,
                dv.branch_name
            FROM date_scoped_visits dv
            WHERE (p_branch_id IS NULL OR dv.branch_id = p_branch_id)
        ) src
        WHERE NULLIF(BTRIM(nik), '') IS NOT NULL
        ORDER BY nik, name
    ),
    branch_rm_scoped AS (
        SELECT *
        FROM date_scoped_visits dv
        WHERE (p_branch_id IS NULL OR dv.branch_id = p_branch_id)
          AND (v_rm_nik IS NULL OR dv.rm_nik = v_rm_nik)
    ),
    status_counts_cte AS (
        SELECT
            COUNT(*)::int AS all_cnt,
            COUNT(*) FILTER (WHERE outcome = 'pending')::int AS pending_cnt,
            COUNT(*) FILTER (WHERE outcome = 'closed_won')::int AS closed_won_cnt,
            COUNT(*) FILTER (WHERE outcome = 'closed_lost')::int AS closed_lost_cnt,
            COUNT(*) FILTER (WHERE outcome = 'closed_by_system')::int AS closed_by_system_cnt
        FROM branch_rm_scoped
    ),
    filtered_points AS (
        SELECT *
        FROM branch_rm_scoped brs
        WHERE v_status = 'ALL'
           OR (v_status = 'PENDING' AND brs.outcome = 'pending')
           OR (v_status = 'CLOSED_WON' AND brs.outcome = 'closed_won')
           OR (v_status = 'CLOSED_LOST' AND brs.outcome = 'closed_lost')
           OR (v_status = 'CLOSED_BY_SYSTEM' AND brs.outcome = 'closed_by_system')
        ORDER BY brs.visited_at DESC, brs.activity_id, brs.lead_id
        LIMIT 300
    ),
    branch_clusters_cte AS (
        SELECT
            fp.branch_id,
            COALESCE(bo.branch_name, MAX(fp.branch_name), 'Cabang Bank Muamalat') AS branch_name,
            COALESCE(bo.bm_name, MAX(fp.bm_name)) AS bm_name,
            COALESCE(bo.region, MAX(fp.branch_region)) AS region,
            COUNT(*) FILTER (WHERE fp.outcome = 'pending')::int AS pending_count,
            COUNT(*) FILTER (WHERE fp.outcome = 'closed_won')::int AS closed_won_count,
            COUNT(*) FILTER (WHERE fp.outcome = 'closed_lost')::int AS closed_lost_count,
            COUNT(*) FILTER (WHERE fp.outcome = 'closed_by_system')::int AS closed_by_system_count,
            COUNT(*)::int AS total_count,
            COALESCE(SUM(fp.amount), 0)::numeric(20,2) AS total_amount,
            AVG(fp.lat)::double precision AS center_lat,
            AVG(fp.lng)::double precision AS center_lng
        FROM filtered_points fp
        LEFT JOIN branch_options_cte bo ON bo.branch_id = fp.branch_id
        WHERE fp.branch_id IS NOT NULL
        GROUP BY fp.branch_id, bo.branch_name, bo.bm_name, bo.region
        ORDER BY total_count DESC, LOWER(COALESCE(bo.branch_name, MAX(fp.branch_name), '')) ASC
    )
    SELECT jsonb_build_object(
        'points', COALESCE((
            SELECT jsonb_agg(
                jsonb_build_object(
                    'id', fp.id,
                    'leadId', fp.lead_id,
                    'clientName', fp.client_name,
                    'rmUserId', fp.rm_user_id,
                    'rmNik', fp.rm_nik,
                    'rmName', fp.rm_name,
                    'branchId', fp.branch_id,
                    'branchCode', fp.branch_code,
                    'branchName', fp.branch_name,
                    'branchRegion', fp.branch_region,
                    'bmName', fp.bm_name,
                    'product', fp.product,
                    'status', fp.status,
                    'statusCode', fp.status_code,
                    'statusName', fp.status_name,
                    'closedResult', fp.closed_result,
                    'outcome', fp.outcome,
                    'statusClassCode', fp.status_class_code,
                    'amount', fp.amount,
                    'activityType', fp.activity_type,
                    'activityResult', fp.activity_result,
                    'visitLocation', fp.visit_location,
                    'lat', fp.lat,
                    'lng', fp.lng,
                    'visitedAt', fp.visited_at,
                    'firstPhotoKey', fp.first_photo_key
                )
            )
            FROM filtered_points fp
        ), '[]'::jsonb),
        'statusCounts', (
            SELECT jsonb_build_object(
                'all', sc.all_cnt,
                'pending', sc.pending_cnt,
                'closedWon', sc.closed_won_cnt,
                'closedLost', sc.closed_lost_cnt, 'closedBySystem', sc.closed_by_system_cnt
            )
            FROM status_counts_cte sc
        ),
        'branchOptions', COALESCE((
            SELECT jsonb_agg(
                jsonb_build_object(
                    'branchId', bo.branch_id,
                    'branchName', bo.branch_name,
                    'bmName', bo.bm_name,
                    'region', bo.region
                ) ORDER BY LOWER(bo.branch_name)
            )
            FROM branch_options_cte bo
        ), '[]'::jsonb),
        'rmOptions', COALESCE((
            SELECT jsonb_agg(
                jsonb_build_object(
                    'nik', ro.nik,
                    'name', ro.name,
                    'branchId', ro.branch_id,
                    'branchName', ro.branch_name
                ) ORDER BY ro.nik
            )
            FROM rm_options_cte ro
        ), '[]'::jsonb),
        'branchClusters', COALESCE((
            SELECT jsonb_agg(
                jsonb_build_object(
                    'branchId', bc.branch_id,
                    'branchName', bc.branch_name,
                    'bmName', bc.bm_name,
                    'region', bc.region,
                    'pendingCount', bc.pending_count,
                    'closedWonCount', bc.closed_won_count,
                    'closedLostCount', bc.closed_lost_count, 'closedBySystemCount', bc.closed_by_system_count,
                    'totalCount', bc.total_count,
                    'totalAmount', bc.total_amount,
                    'centerLat', bc.center_lat,
                    'centerLng', bc.center_lng
                )
            )
            FROM branch_clusters_cte bc
        ), '[]'::jsonb),
        'isMultiBranch', (
            v_ui_role = 'HQ' OR (SELECT COUNT(*) FROM branch_options_cte) > 1
        )
    ) INTO v_result;

    RETURN v_result;
END;
$$;
