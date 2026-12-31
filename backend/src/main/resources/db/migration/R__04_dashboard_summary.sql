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
            FROM v_attendance_enriched a
            WHERE a.user_id IN (SELECT user_id FROM kpi_users)
              AND UPPER(a.work_mode_code) IN ('CUTI', 'LEAVE')
              AND (a.business_date BETWEEN v_start AND v_end OR a.business_date = v_today)
            UNION
            SELECT lr.applicant_user_id AS uid, d::date AS leave_day
            FROM v_leave_requests_enriched lr
            CROSS JOIN LATERAL generate_series(
                GREATEST(lr.start_date, LEAST(v_start, v_today)),
                LEAST(lr.end_date, GREATEST(v_end, v_today)),
                interval '1 day'
            ) d
            WHERE lr.applicant_user_id IN (SELECT user_id FROM kpi_users)
              AND lr.status_code = 'APPROVED'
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
            COUNT(DISTINCT a.id) FILTER (WHERE a.kpi_channel = 'VISIT')::int AS visit_cnt,
            COUNT(DISTINCT a.id) FILTER (WHERE a.kpi_channel = 'CALL')::int AS call_cnt
        FROM v_activity_enriched a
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
                FROM v_leads_enriched l
                WHERE l.created_by IN (SELECT user_id FROM scoped_users)
                  AND (l.created_at AT TIME ZONE 'Asia/Jakarta')::date = v_today
            ) AS leads_created,
            (
                SELECT COUNT(DISTINCT a.id)::bigint
                FROM v_activity_enriched a
                WHERE a.performed_by IN (SELECT user_id FROM scoped_users)
                  AND (a.occurred_at AT TIME ZONE 'Asia/Jakarta')::date = v_today
            ) AS follow_up_activities,
            (
                SELECT COUNT(DISTINCT la.lead_id)::bigint
                FROM v_lead_activity_details la
                WHERE la.performed_by IN (SELECT user_id FROM scoped_users)
                  AND (la.occurred_at AT TIME ZONE 'Asia/Jakarta')::date = v_today
            ) AS leads_followed_up
    ),
    scoped_leads_raw AS (
        SELECT l.lead_id,
            l.reference_no,l.client_name,l.customer_category,l.is_priority_customer AS cat_is_priority,
            l.leads_type,l.segment,l.product,l.amount,l.status_class_code,l.status_code,l.status_name,
            l.due_date,l.closed_at,l.created_at,
            (l.created_at AT TIME ZONE 'Asia/Jakarta')::date AS created_date_key,
            COALESCE((l.closed_at AT TIME ZONE 'Asia/Jakarta')::date,(l.created_at AT TIME ZONE 'Asia/Jakarta')::date) AS close_date_key,
            (l.status_class_code IN ('OPEN','PENDING') AND l.due_date IS NOT NULL AND l.due_date<v_today) AS is_overdue,
            l.is_closed_by_system,l.is_closed_won,l.is_priority_customer,
            EXISTS(SELECT 1 FROM v_lead_activity_details la WHERE la.lead_id=l.lead_id
                   AND (la.occurred_at AT TIME ZONE 'Asia/Jakarta')::date=v_today) AS actioned_today,
            fn_sanitize_location(l.last_visit_location) AS last_visit_location
        FROM v_leads_enriched l
        WHERE ((NOT v_is_supervisor AND l.assigned_to_user_id=p_actor)
          OR (v_is_supervisor AND (l.assigned_to_user_id IN (SELECT user_id FROM owner_ids)
              OR l.organization_unit_id IN (SELECT unit_id FROM scoped_units))))
    ),
    lead_rate_stats AS (SELECT fn_lead_rates(array_agg(lead_id),v_end) rates FROM scoped_leads_raw),
    period_leads AS (
        SELECT *
        FROM scoped_leads_raw sl
        WHERE sl.created_date_key <= v_end
          AND (sl.status_class_code IN ('OPEN','PENDING') OR sl.close_date_key >= v_start)
    ),
    pipeline_classes AS (
        SELECT sc.code, sc.name, count(l.lead_id)::int AS cnt,
               coalesce(sum(l.amount),0) AS amount,
               CASE sc.code
                 WHEN 'CLOSED_WON' THEN '#059669'
                 WHEN 'PENDING' THEN '#C59B48'
                 WHEN 'OPEN' THEN '#5B2C91'
                 WHEN 'CLOSED_LOST' THEN '#DC2626'
                 ELSE '#94A3B8'
               END AS color
        FROM status_classes sc LEFT JOIN period_leads l ON l.status_class_code=sc.code
        WHERE sc.is_active OR l.lead_id IS NOT NULL
        GROUP BY sc.code,sc.name
    ),
    lead_agg AS (
        SELECT
            COUNT(*)::int AS total_leads,
            COUNT(*) FILTER (WHERE status_class_code IN ('OPEN','PENDING'))::int AS active_count,
            COUNT(*) FILTER (WHERE status_class_code IN ('CLOSED_WON','CLOSED_LOST','CLOSED_BY_SYSTEM'))::int AS closed_count,
            COUNT(*) FILTER (WHERE is_closed_won)::int AS closed_won_count,
            COUNT(*) FILTER (WHERE is_closed_won AND close_date_key BETWEEN v_start AND v_end)::int AS range_closed_won_count,
            COUNT(*) FILTER (WHERE status_class_code = 'CLOSED_LOST')::int AS closed_lost_count,
            COUNT(*) FILTER (WHERE is_overdue)::int AS overdue_count,
            COUNT(*) FILTER (WHERE is_closed_by_system)::int AS closed_by_system_count,
            COUNT(*) FILTER (WHERE status_class_code = 'PENDING')::int AS pending_count,
            COUNT(*) FILTER (WHERE status_class_code = 'OPEN')::int AS open_count,
            COALESCE(SUM(amount) FILTER (WHERE is_closed_won), 0)::numeric(20,2) AS closed_won_amount,
            COALESCE(SUM(amount) FILTER (WHERE is_closed_won AND close_date_key BETWEEN v_start AND v_end), 0)::numeric(20,2) AS range_closed_won_amount,
            COALESCE(SUM(amount) FILTER (WHERE status_class_code IN ('OPEN','PENDING')), 0)::numeric(20,2) AS active_pipeline_amount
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
        WHERE status_class_code IN ('OPEN','PENDING','CLOSED_WON')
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
          AND sl.status_class_code IN ('OPEN','PENDING')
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
    metric_totals AS (
        SELECT t.metric_key, t.unit, min(t.name) AS name, array_agg(t.target_id ORDER BY t.user_id) AS ids,
               sum(t.target_value) AS total, avg(t.target_value) AS average
        FROM v_metric_targets t JOIN kpi_users k ON k.user_id=t.user_id
        GROUP BY t.metric_key,t.unit
    ),
    actor_targets AS (
        SELECT COALESCE(jsonb_agg(jsonb_build_object(
            'metricKey',metric_key, 'targetId',ids[1], 'targetIds',ids,
            'unit',unit, 'name',name,
            'targetValue',CASE WHEN unit='percent' THEN round(average,2) ELSE total END
        ) ORDER BY metric_key), '[]'::jsonb) AS targets_json,
        max(total) FILTER (WHERE metric_key='call') AS calls,
        max(total) FILTER (WHERE metric_key='visit') AS visits,
        max(average) FILTER (WHERE metric_key='call') AS avg_calls,
        max(average) FILTER (WHERE metric_key='visit') AS avg_visits
        FROM metric_totals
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
        'callTargetPerDay', (SELECT avg_calls FROM actor_targets),
        'visitTargetPerDay', (SELECT avg_visits FROM actor_targets),
        'chartCallTarget', (SELECT calls FROM actor_targets),
        'chartVisitTarget', (SELECT visits FROM actor_targets),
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
                    'callTargetLine', ts.non_cuti_rm_count * (SELECT avg_calls FROM actor_targets),
                    'visitTargetLine', ts.non_cuti_rm_count * (SELECT avg_visits FROM actor_targets)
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
                'closedLostCount', la.closed_lost_count,
                'closedBySystemCount', la.closed_by_system_count,
                'overdueCount', la.overdue_count,
                'pendingCount', la.pending_count,
                'openCount', la.open_count,
                'activePipelineAmount', la.active_pipeline_amount,
                'closedWonAmount', la.closed_won_amount,
                'totalPipeline', (la.active_pipeline_amount + la.closed_won_amount),
                'successRate', (SELECT (rates#>>'{successRate,percent}')::numeric FROM lead_rate_stats),
                'segments', (
                    SELECT jsonb_agg(jsonb_build_object(
                        'key', lower(replace(pc.code,'_','-')),
                        'statusClassCode', pc.code,
                        'label', CASE WHEN pc.code LIKE 'CLOSED%' THEN initcap(replace(pc.code,'_',' ')) ELSE pc.name END,
                        'shortLabel', CASE pc.code WHEN 'CLOSED_BY_SYSTEM' THEN 'System'
                            WHEN 'CLOSED_WON' THEN 'Won' WHEN 'CLOSED_LOST' THEN 'Lost' ELSE pc.name END,
                        'color', pc.color, 'count', pc.cnt, 'amount', pc.amount,
                        'pct', coalesce(round(100.0*pc.cnt/nullif(la.total_leads,0))::int,0)
                    ) ORDER BY array_position(ARRAY['CLOSED_WON','PENDING','OPEN','CLOSED_LOST','CLOSED_BY_SYSTEM'],pc.code::text))
                    FROM pipeline_classes pc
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
            SELECT unread_count FROM v_user_unread_counts cd WHERE cd.user_id = p_actor
        ), 0)
    ) INTO v_result;

    RETURN v_result;
END;
$$;


