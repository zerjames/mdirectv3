-- R__04_dashboard_summary.sql: Dashboard Summary JSONB Read Function
SET search_path = public;

-- 4.2 fn_dashboard_summary
CREATE OR REPLACE FUNCTION fn_dashboard_summary(
    p_actor uuid,
    p_start_date date DEFAULT NULL,
    p_end_date date DEFAULT NULL,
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
    v_ui_role text;
    v_is_supervisor boolean;
    v_call_target int := 10;
    v_visit_target int := 2;
    v_team_json jsonb;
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
    v_ui_role := fn_user_ui_role(p_actor);
    v_is_supervisor := v_ui_role IN ('HQ', 'SPV');

    IF v_is_supervisor THEN
        v_team_json := fn_team_monitoring(p_actor, v_start, v_end, 'ALL', NULL, NULL, NULL, v_today);
    ELSE
        v_team_json := NULL;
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
        SELECT user_id FROM fn_actor_monitored_users(p_actor)
    ),
    scoped_users AS (
        SELECT user_id FROM monitored
        UNION
        SELECT p_actor AS user_id
        WHERE NOT EXISTS (SELECT 1 FROM monitored)
    ),
    rm_users AS (
        SELECT m.user_id
        FROM monitored m
        WHERE fn_user_ui_role(m.user_id) = 'RM'
    ),
    kpi_users AS (
        SELECT user_id FROM rm_users
        WHERE v_is_supervisor AND EXISTS (SELECT 1 FROM rm_users)
        UNION
        SELECT user_id FROM scoped_users
        WHERE NOT (v_is_supervisor AND EXISTS (SELECT 1 FROM rm_users))
    ),
    leave_on_day AS (
        SELECT DISTINCT uid AS user_id, leave_day
        FROM (
            SELECT a.user_id AS uid, a.business_date AS leave_day
            FROM attendance a
            JOIN work_modes wm ON wm.id = a.work_mode_id
            WHERE a.user_id IN (SELECT user_id FROM kpi_users)
              AND UPPER(wm.code) IN ('CUTI', 'LEAVE')
              AND (a.business_date BETWEEN v_start AND v_end OR a.business_date = v_today)
            UNION
            SELECT lr.applicant_user_id AS uid, d::date AS leave_day
            FROM leave_requests lr
            JOIN leave_statuses ls ON ls.id = lr.status_id
            CROSS JOIN LATERAL generate_series(
                GREATEST(lr.start_date, LEAST(v_start, v_today)),
                LEAST(lr.end_date, GREATEST(v_end, v_today)),
                interval '1 day'
            ) d
            WHERE lr.applicant_user_id IN (SELECT user_id FROM kpi_users)
              AND ls.code = 'APPROVED'
              AND lr.start_date <= GREATEST(v_end, v_today)
              AND lr.end_date >= LEAST(v_start, v_today)
        ) l
    ),
    kpi_meta AS (
        SELECT
            CASE
                WHEN v_is_supervisor THEN GREATEST(
                    1,
                    (
                        SELECT COUNT(*)::int
                        FROM kpi_users ku
                        WHERE NOT EXISTS (
                            SELECT 1 FROM leave_on_day lod
                            WHERE lod.user_id = ku.user_id AND lod.leave_day = v_today
                        )
                    )
                )
                ELSE 1
            END AS active_rm_count,
            CASE
                WHEN v_is_supervisor THEN v_working_days
                ELSE fn_count_user_working_days(p_actor, v_start, v_end)
            END AS active_days,
            CASE
                WHEN v_is_supervisor THEN COALESCE((
                    SELECT SUM(fn_count_user_working_days(ku.user_id, v_start, v_end))::int
                    FROM kpi_users ku
                ), 0)
                ELSE fn_count_user_working_days(p_actor, v_start, v_end)
            END AS man_working_days
    ),
    daily_act AS (
        SELECT
            (a.occurred_at AT TIME ZONE 'Asia/Jakarta')::date AS day_key,
            COUNT(DISTINCT a.id) FILTER (WHERE at.kpi_channel = 'VISIT')::int AS visit_cnt,
            COUNT(DISTINCT a.id) FILTER (WHERE at.kpi_channel = 'CALL')::int AS call_cnt
        FROM activities a
        JOIN activity_types at ON at.id = a.activity_type_id
        WHERE a.performed_by IN (SELECT user_id FROM scoped_users)
          AND (a.occurred_at AT TIME ZONE 'Asia/Jakarta')::date BETWEEN v_start AND v_end
        GROUP BY 1
    ),
    trend_series AS (
        SELECT
            d::date AS date_key,
            COALESCE(da.visit_cnt, 0) AS visit,
            COALESCE(da.call_cnt, 0) AS call,
            (COALESCE(da.visit_cnt, 0) + COALESCE(da.call_cnt, 0)) AS total,
            (d::date = v_today) AS is_today,
            (EXTRACT(ISODOW FROM d) IN (6, 7)) AS is_weekend,
            CASE
                WHEN NOT fn_is_business_day(d::date) THEN 0
                ELSE (
                    SELECT COUNT(*)::int
                    FROM kpi_users ku
                    WHERE NOT EXISTS (
                        SELECT 1 FROM leave_on_day lod
                        WHERE lod.user_id = ku.user_id AND lod.leave_day = d::date
                    )
                )
            END AS non_cuti_rm_count
        FROM generate_series(v_start, v_end, interval '1 day') AS d
        LEFT JOIN daily_act da ON da.day_key = d::date
        ORDER BY d::date ASC
    ),
    act_totals AS (
        SELECT
            COALESCE(SUM(call), 0)::int AS total_calls,
            COALESCE(SUM(visit), 0)::int AS total_visits
        FROM trend_series
    ),
    today_daily AS (
        SELECT
            (
                SELECT COUNT(*)::bigint
                FROM leads l
                WHERE l.created_by IN (SELECT user_id FROM scoped_users)
                  AND (l.created_at AT TIME ZONE 'Asia/Jakarta')::date = v_today
            ) AS leads_created,
            (
                SELECT COUNT(DISTINCT a.id)::bigint
                FROM activities a
                WHERE a.performed_by IN (SELECT user_id FROM scoped_users)
                  AND (a.occurred_at AT TIME ZONE 'Asia/Jakarta')::date = v_today
            ) AS follow_up_activities,
            (
                SELECT COUNT(DISTINCT la.lead_id)::bigint
                FROM activities a
                JOIN lead_activities la ON la.activity_id = a.id
                WHERE a.performed_by IN (SELECT user_id FROM scoped_users)
                  AND (a.occurred_at AT TIME ZONE 'Asia/Jakarta')::date = v_today
            ) AS leads_followed_up
    ),
    scoped_leads_raw AS (
        SELECT
            l.id AS lead_id,
            c.reference_no,
            c.name AS client_name,
            cc.name AS customer_category,
            cc.is_priority AS cat_is_priority,
            lt.name AS leads_type,
            seg.name AS segment,
            p.name AS product,
            l.amount,
            sc.code AS status_class_code,
            st.code AS status_code,
            st.name AS status_name,
            st.outcome_type,
            l.due_date,
            l.closed_at,
            l.created_at,
            (l.created_at AT TIME ZONE 'Asia/Jakarta')::date AS created_date_key,
            COALESCE((l.closed_at AT TIME ZONE 'Asia/Jakarta')::date, (l.created_at AT TIME ZONE 'Asia/Jakarta')::date) AS close_date_key,
            (sc.code <> 'CLOSED' AND l.due_date IS NOT NULL AND l.due_date < v_today) AS is_overdue,
            (sc.code = 'CLOSED' AND st.outcome_type = 'SYSTEM') AS is_closed_by_system,
            (sc.code = 'CLOSED' AND st.outcome_type = 'WON') AS is_closed_won,
            (
                cc.is_priority
                OR p.name ~* '(prioritas|priority)'
                OR seg.name ~* '(prioritas|priority)'
                OR lt.name ~* '(prioritas|priority)'
            ) AS is_priority_customer,
            EXISTS (
                SELECT 1
                FROM lead_activities la_t
                JOIN activities a_t ON a_t.id = la_t.activity_id
                WHERE la_t.lead_id = l.id
                  AND (a_t.occurred_at AT TIME ZONE 'Asia/Jakarta')::date = v_today
            ) AS actioned_today,
            fn_sanitize_location(vis.location_address) AS last_visit_location
        FROM leads l
        JOIN customers c ON c.id = l.customer_id
        JOIN customer_categories cc ON cc.id = c.customer_category_id
        JOIN segments seg ON seg.id = l.segment_id
        JOIN products p ON p.id = l.product_id
        JOIN lead_types lt ON lt.id = l.lead_type_id
        JOIN statuses st ON st.id = l.current_status_id
        JOIN status_classes sc ON sc.id = st.status_class_id
        LEFT JOIN LATERAL (
            SELECT a.location_address
            FROM lead_activities la
            JOIN activities a ON a.id = la.activity_id
            WHERE la.lead_id = l.id
              AND NULLIF(BTRIM(COALESCE(a.location_address, '')), '') IS NOT NULL
            ORDER BY a.occurred_at DESC, a.created_at DESC
            LIMIT 1
        ) vis ON TRUE
        WHERE (
            (NOT v_is_supervisor AND l.assigned_to_user_id = p_actor)
            OR (
                v_is_supervisor AND (
                    l.assigned_to_user_id IN (SELECT user_id FROM owner_ids)
                    OR l.organization_unit_id IN (SELECT unit_id FROM scoped_units)
                )
            )
        )
    ),
    lead_rate_stats AS (SELECT fn_lead_rates(array_agg(lead_id),v_end) rates FROM scoped_leads_raw),
    period_leads AS (
        SELECT *
        FROM scoped_leads_raw sl
        WHERE sl.created_date_key <= v_end
          AND (sl.status_class_code <> 'CLOSED' OR sl.close_date_key >= v_start)
    ),
    lead_agg AS (
        SELECT
            COUNT(*)::int AS total_leads,
            COUNT(*) FILTER (WHERE status_class_code <> 'CLOSED')::int AS active_count,
            COUNT(*) FILTER (WHERE status_class_code = 'CLOSED')::int AS closed_count,
            COUNT(*) FILTER (WHERE is_closed_won)::int AS closed_won_count,
            COUNT(*) FILTER (WHERE is_closed_won AND close_date_key BETWEEN v_start AND v_end)::int AS range_closed_won_count,
            COUNT(*) FILTER (WHERE fn_closed_result_class(status_class_code,outcome_type)='LOST')::int AS closed_lost_count,
            COUNT(*) FILTER (WHERE fn_closed_result_class(status_class_code,outcome_type)='NEUTRAL')::int AS closed_neutral_count,
            COUNT(*) FILTER (WHERE is_overdue)::int AS overdue_count,
            COUNT(*) FILTER (WHERE is_closed_by_system)::int AS closed_by_system_count,
            COUNT(*) FILTER (WHERE status_class_code = 'PENDING' AND NOT is_overdue)::int AS pending_count,
            COUNT(*) FILTER (WHERE status_class_code = 'OPEN' AND NOT is_overdue)::int AS open_count,
            COALESCE(SUM(amount) FILTER (WHERE is_closed_won), 0)::numeric(20,2) AS closed_won_amount,
            COALESCE(SUM(amount) FILTER (WHERE is_closed_won AND close_date_key BETWEEN v_start AND v_end), 0)::numeric(20,2) AS range_closed_won_amount,
            COALESCE(SUM(amount) FILTER (WHERE status_class_code <> 'CLOSED'), 0)::numeric(20,2) AS active_pipeline_amount,
            COALESCE(SUM(amount) FILTER (WHERE fn_closed_result_class(status_class_code,outcome_type)='LOST'), 0)::numeric(20,2) AS closed_lost_amount,
            COALESCE(SUM(amount) FILTER(WHERE fn_closed_result_class(status_class_code,outcome_type)='NEUTRAL'),0)::numeric(20,2) AS closed_neutral_amount,
            COALESCE(SUM(amount) FILTER (WHERE is_closed_by_system), 0)::numeric(20,2) AS closed_by_system_amount,
            COALESCE(SUM(amount) FILTER (WHERE status_class_code = 'PENDING' AND NOT is_overdue), 0)::numeric(20,2) AS pending_amount,
            COALESCE(SUM(amount) FILTER (WHERE status_class_code = 'OPEN' AND NOT is_overdue), 0)::numeric(20,2) AS open_amount,
            COALESCE(SUM(amount) FILTER (WHERE is_overdue), 0)::numeric(20,2) AS overdue_amount
        FROM period_leads
    ),
    product_top6 AS (
        SELECT
            COALESCE(NULLIF(BTRIM(product), ''), 'OTHERS') AS product,
            COALESCE(SUM(amount), 0)::numeric(20,2) AS pipeline,
            COALESCE(SUM(amount) FILTER (WHERE is_closed_won AND close_date_key BETWEEN v_start AND v_end), 0)::numeric(20,2) AS closing,
            COUNT(*)::int AS lead_count,
            COUNT(*) FILTER (WHERE is_closed_won AND close_date_key BETWEEN v_start AND v_end)::int AS won_lead_count
        FROM period_leads
        WHERE NOT (status_class_code = 'CLOSED' AND NOT is_closed_won)
        GROUP BY 1
        ORDER BY pipeline DESC, closing DESC, product ASC
        LIMIT 6
    ),
    rm_active_leads AS (
        SELECT
            sl.*,
            COALESCE(NULLIF(BTRIM(sl.reference_no), ''), UPPER(BTRIM(sl.client_name))) AS group_key,
            CASE
                WHEN sl.is_overdue THEN 0
                WHEN NOT sl.actioned_today THEN 1
                ELSE 2
            END AS priority_rank,
            CASE
                WHEN sl.is_overdue THEN CASE WHEN sl.is_priority_customer THEN 0 ELSE 1 END
                WHEN NOT sl.actioned_today THEN CASE WHEN sl.is_priority_customer THEN 2 ELSE 3 END
                ELSE CASE WHEN sl.is_priority_customer THEN 4 ELSE 5 END
            END AS lead_priority_score,
            CASE
                WHEN sl.is_overdue AND sl.due_date IS NOT NULL THEN GREATEST(0, (v_today - sl.due_date))::int
                ELSE 0
            END AS overdue_days
        FROM scoped_leads_raw sl
        WHERE NOT v_is_supervisor
          AND sl.status_class_code <> 'CLOSED'
    ),
    rm_customer_ranked AS (
        SELECT
            ral.*,
            ROW_NUMBER() OVER (
                PARTITION BY ral.group_key
                ORDER BY
                    CASE WHEN ral.is_overdue THEN 1 ELSE 0 END ASC,
                    ral.lead_priority_score ASC,
                    ral.due_date ASC NULLS LAST,
                    ral.amount DESC,
                    ral.lead_id DESC
            ) AS rn
        FROM rm_active_leads ral
    ),
    rm_customer_groups AS (
        SELECT
            g.group_key,
            p.client_name,
            p.reference_no,
            p.segment,
            p.customer_category,
            g.products,
            g.total_amount,
            p.priority_rank,
            g.is_muamalat_prioritas,
            CASE p.priority_rank
                WHEN 1 THEN CASE WHEN g.is_muamalat_prioritas THEN 0 ELSE 1 END
                WHEN 2 THEN CASE WHEN g.is_muamalat_prioritas THEN 2 ELSE 3 END
                ELSE CASE WHEN g.is_muamalat_prioritas THEN 4 ELSE 5 END
            END AS composite_rank,
            p.overdue_days,
            p.due_date,
            g.visit_location,
            p.lead_id AS primary_lead_id,
            g.lead_count
        FROM (
            SELECT
                group_key,
                ARRAY_AGG(DISTINCT BTRIM(product) ORDER BY BTRIM(product)) FILTER (WHERE NULLIF(BTRIM(product), '') IS NOT NULL) AS products,
                COALESCE(SUM(amount), 0)::numeric(20,2) AS total_amount,
                BOOL_OR(is_priority_customer) AS is_muamalat_prioritas,
                (ARRAY_AGG(last_visit_location ORDER BY created_at DESC) FILTER (WHERE last_visit_location IS NOT NULL))[1] AS visit_location,
                COUNT(*)::int AS lead_count
            FROM rm_active_leads
            GROUP BY group_key
        ) g
        JOIN rm_customer_ranked p ON p.group_key = g.group_key AND p.rn = 1
        ORDER BY
            CASE p.priority_rank
                WHEN 1 THEN CASE WHEN g.is_muamalat_prioritas THEN 0 ELSE 1 END
                WHEN 2 THEN CASE WHEN g.is_muamalat_prioritas THEN 2 ELSE 3 END
                ELSE CASE WHEN g.is_muamalat_prioritas THEN 4 ELSE 5 END
            END ASC,
            p.due_date ASC NULLS LAST,
            g.total_amount DESC
    ),
    team_attendance_agg AS (
        SELECT
            COUNT(*) FILTER (WHERE NOT (elem->>'onLeave')::boolean AND UPPER(COALESCE(elem->>'attendanceToday', '')) = 'WFO')::int AS wfo,
            COUNT(*) FILTER (WHERE NOT (elem->>'onLeave')::boolean AND UPPER(COALESCE(elem->>'attendanceToday', '')) IN ('WFH', 'WFA'))::int AS wfh,
            COUNT(*) FILTER (WHERE (elem->>'onLeave')::boolean OR LOWER(COALESCE(elem->>'attendanceToday', '')) IN ('cuti', 'leave'))::int AS cuti,
            COUNT(*) FILTER (
                WHERE NOT (elem->>'onLeave')::boolean
                  AND UPPER(COALESCE(elem->>'attendanceToday', '')) NOT IN ('WFO', 'WFH', 'WFA', 'CUTI', 'LEAVE')
            )::int AS belum_check_in,
            COUNT(*)::int AS total_members
        FROM jsonb_array_elements(COALESCE(v_team_json->'members', '[]'::jsonb)) elem
    ),
    actor_targets AS (
        SELECT COALESCE(jsonb_agg(
            jsonb_build_object(
                'targetId', t.id,
                'name', t.name,
                'targetValue', t.target_value,
                'description', t.description
            ) ORDER BY t.name
        ), '[]'::jsonb) AS targets_json
        FROM user_targets ut
        JOIN targets t ON t.id = ut.target_id AND t.is_active = TRUE
        WHERE ut.user_id = p_actor
    )
    SELECT jsonb_build_object(
        'leadRates', (SELECT rates FROM lead_rate_stats),
        'workingDayStats', fn_calendar_coverage(v_start,v_end) || jsonb_build_object('calendarDays',v_range_days,'businessDays',v_working_days,'effectiveDays',(SELECT man_working_days FROM kpi_meta)),
        'startDate', v_start,
        'endDate', v_end,
        'rangeDays', v_range_days,
        'workingDays', v_working_days,
        'activeDays', (SELECT active_days FROM kpi_meta),
        'activeRmCount', (SELECT active_rm_count FROM kpi_meta),
        'totalCalls', (SELECT total_calls FROM act_totals),
        'totalVisits', (SELECT total_visits FROM act_totals),
        'avgCallPerDay', CASE
            WHEN (fn_calendar_coverage(v_start,v_end)->>'dataComplete')::boolean AND (SELECT man_working_days FROM kpi_meta) > 0
                THEN ROUND((SELECT total_calls FROM act_totals)::numeric / (SELECT man_working_days FROM kpi_meta)::numeric, 1)::double precision
            ELSE NULL::double precision
        END,
        'avgVisitPerDay', CASE
            WHEN (fn_calendar_coverage(v_start,v_end)->>'dataComplete')::boolean AND (SELECT man_working_days FROM kpi_meta) > 0
                THEN ROUND((SELECT total_visits FROM act_totals)::numeric / (SELECT man_working_days FROM kpi_meta)::numeric, 1)::double precision
            ELSE NULL::double precision
        END,
        'callTargetPerDay', v_call_target,
        'visitTargetPerDay', v_visit_target,
        'chartCallTarget', CASE WHEN v_is_supervisor THEN v_call_target * (SELECT active_rm_count FROM kpi_meta) ELSE v_call_target END,
        'chartVisitTarget', CASE WHEN v_is_supervisor THEN v_visit_target * (SELECT active_rm_count FROM kpi_meta) ELSE v_visit_target END,
        'dailySummary', (
            SELECT jsonb_build_object(
                'leadsCreated', td.leads_created,
                'followUpActivities', td.follow_up_activities,
                'leadsFollowedUp', td.leads_followed_up
            )
            FROM today_daily td
        ),
        'activityTrend', COALESCE((
            SELECT jsonb_agg(
                jsonb_build_object(
                    'dateKey', ts.date_key,
                    'visit', ts.visit,
                    'call', ts.call,
                    'total', ts.total,
                    'isToday', ts.is_today,
                    'isWeekend', ts.is_weekend,
                    'nonCutiRmCount', ts.non_cuti_rm_count,
                    'callTargetLine', ts.non_cuti_rm_count * v_call_target,
                    'visitTargetLine', ts.non_cuti_rm_count * v_visit_target
                ) ORDER BY ts.date_key ASC
            )
            FROM trend_series ts
        ), '[]'::jsonb),
        'teamAttendance', (
            SELECT jsonb_build_object(
                'wfo', ta.wfo,
                'wfh', ta.wfh,
                'cuti', ta.cuti,
                'belumCheckIn', ta.belum_check_in,
                'present', ta.wfo + ta.wfh,
                'totalMembers', ta.total_members
            )
            FROM team_attendance_agg ta
        ),
        'closingSummary', (
            SELECT jsonb_build_object(
                'closedWonCount', la.closed_won_count,
                'closedWonAmount', la.closed_won_amount,
                'rangeClosedWonCount', la.range_closed_won_count,
                'rangeClosedWonAmount', la.range_closed_won_amount
            )
            FROM lead_agg la
        ),
        'pipelineDonut', (
            SELECT jsonb_build_object(
                'totalLeads', la.total_leads,
                'activeCount', la.active_count,
                'closedCount', la.closed_count,
                'closedWonCount', la.closed_won_count,
                'closedLostCount', la.closed_lost_count, 'closedNeutralCount', la.closed_neutral_count,
                'closedBySystemCount', la.closed_by_system_count,
                'overdueCount', la.overdue_count,
                'pendingCount', la.pending_count,
                'openCount', la.open_count,
                'activePipelineAmount', la.active_pipeline_amount,
                'closedWonAmount', la.closed_won_amount,
                'totalPipeline', (la.active_pipeline_amount + la.closed_won_amount),
                'successRate', (SELECT (rates#>>'{successRate,percent}')::numeric FROM lead_rate_stats),
                'segments', jsonb_build_array(
                    jsonb_build_object(
                        'key', 'closed',
                        'label', 'Closed Won',
                        'shortLabel', 'Closed Won',
                        'color', '#059669',
                        'count', la.closed_won_count,
                        'amount', la.closed_won_amount,
                        'pct', CASE WHEN la.total_leads > 0 THEN ROUND((la.closed_won_count::numeric * 100.0) / la.total_leads::numeric)::int ELSE 0 END
                    ),
                    jsonb_build_object(
                        'key', 'pending',
                        'label', 'Pending',
                        'shortLabel', 'Pending',
                        'color', '#C59B48',
                        'count', la.pending_count,
                        'amount', la.pending_amount,
                        'pct', CASE WHEN la.total_leads > 0 THEN ROUND((la.pending_count::numeric * 100.0) / la.total_leads::numeric)::int ELSE 0 END
                    ),
                    jsonb_build_object(
                        'key', 'open',
                        'label', 'Open',
                        'shortLabel', 'Open',
                        'color', '#5B2C91',
                        'count', la.open_count,
                        'amount', la.open_amount,
                        'pct', CASE WHEN la.total_leads > 0 THEN ROUND((la.open_count::numeric * 100.0) / la.total_leads::numeric)::int ELSE 0 END
                    ),
                    jsonb_build_object(
                        'key', 'overdue',
                        'label', 'Overdue',
                        'shortLabel', 'Overdue',
                        'color', '#DC2626',
                        'count', la.overdue_count,
                        'amount', la.overdue_amount,
                        'pct', CASE WHEN la.total_leads > 0 THEN ROUND((la.overdue_count::numeric * 100.0) / la.total_leads::numeric)::int ELSE 0 END
                    ),
                    jsonb_build_object(
                        'key', 'closed-lost',
                        'label', 'Closed Lost (termasuk System)',
                        'shortLabel', 'Closed Lost',
                        'color', '#9CA3AF',
                        'count', la.closed_lost_count,
                        'amount', la.closed_lost_amount,
                        'pct', CASE WHEN la.total_leads > 0 THEN ROUND((la.closed_lost_count::numeric * 100.0) / la.total_leads::numeric)::int ELSE 0 END
                    ),
                    jsonb_build_object('key','closed-neutral','label','Selesai aktivitas','shortLabel','Selesai','color','#94A3B8','count',la.closed_neutral_count,'amount',la.closed_neutral_amount,'pct',CASE WHEN la.total_leads>0 THEN round(100.0*la.closed_neutral_count/la.total_leads)::int ELSE 0 END)
                )
            )
            FROM lead_agg la
        ),
        'productPipeline', COALESCE((
            SELECT jsonb_agg(
                jsonb_build_object(
                    'product', pt.product,
                    'pipeline', pt.pipeline,
                    'closing', pt.closing,
                    'pipelineJt', (pt.pipeline / 1000000.0)::double precision,
                    'closingJt', (pt.closing / 1000000.0)::double precision,
                    'leadCount', pt.lead_count,
                    'wonLeadCount', pt.won_lead_count
                )
            )
            FROM product_top6 pt
        ), '[]'::jsonb),
        'priorityCustomers', COALESCE((
            SELECT jsonb_agg(
                jsonb_build_object(
                    'groupKey', cg.group_key,
                    'clientName', cg.client_name,
                    'referenceNo', cg.reference_no,
                    'segment', cg.segment,
                    'customerCategory', cg.customer_category,
                    'products', COALESCE(to_jsonb(cg.products), '[]'::jsonb),
                    'totalAmount', cg.total_amount,
                    'priorityRank', cg.priority_rank,
                    'compositeRank', cg.composite_rank,
                    'isMuamalatPrioritas', cg.is_muamalat_prioritas,
                    'overdueDays', cg.overdue_days,
                    'dueDate', cg.due_date,
                    'visitLocation', cg.visit_location,
                    'primaryLeadId', cg.primary_lead_id,
                    'leadCount', cg.lead_count
                )
            )
            FROM rm_customer_groups cg
        ), '[]'::jsonb),
        'priorityFilterCounts', (
            SELECT jsonb_build_object(
                'all', COUNT(*)::int,
                'priority', COUNT(*) FILTER (WHERE is_muamalat_prioritas)::int,
                'due', COUNT(*) FILTER (WHERE priority_rank IN (0, 1))::int
            )
            FROM rm_customer_groups
        ),
        'isHqBranchView', COALESCE((v_team_json->>'isHqDrillDown')::boolean, FALSE),
        'hqBranchHeads', COALESCE(v_team_json->'branchHeads', '[]'::jsonb),
        'downlineSummary', COALESCE(v_team_json->'members', '[]'::jsonb),
        'targets', (SELECT targets_json FROM actor_targets),
        'unreadContentCount', COALESCE((
            SELECT COUNT(*)::int
            FROM content_deliveries cd
            WHERE cd.user_id = p_actor AND cd.is_read = FALSE
        ), 0)
    ) INTO v_result;

    RETURN v_result;
END;
$$;


