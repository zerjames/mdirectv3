-- R__04_leads_and_reports.sql: Leads Kanban Board & Reporting JSONB Functions
SET search_path = public;

-- 4.3 fn_leads_board
DROP FUNCTION IF EXISTS fn_leads_board(uuid,text,uuid,text,text,text,text,text,date,date,text,text,date);
CREATE OR REPLACE FUNCTION fn_leads_board(
    p_actor uuid,
    p_scope text DEFAULT 'my',
    p_member_id uuid DEFAULT NULL,
    p_quick_filter text DEFAULT 'all',
    p_status text DEFAULT 'ALL',
    p_source text DEFAULT 'ALL',
    p_search text DEFAULT NULL,
    p_date_preset text DEFAULT 'all',
    p_start_date date DEFAULT NULL,
    p_end_date date DEFAULT NULL,
    p_group_by text DEFAULT 'none',
    p_sort text DEFAULT 'priority',
    p_today date DEFAULT NULL,
    p_channel text DEFAULT 'ALL'
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
    v_today date := COALESCE(p_today, (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date);
    v_scope text := LOWER(COALESCE(NULLIF(BTRIM(p_scope), ''), 'my'));
    v_qf text := LOWER(COALESCE(NULLIF(BTRIM(p_quick_filter), ''), 'all'));
    v_status text := UPPER(COALESCE(NULLIF(BTRIM(p_status), ''), 'ALL'));
    v_source text := NULLIF(BTRIM(COALESCE(p_source, '')), '');
    v_search text := NULLIF(BTRIM(COALESCE(p_search, '')), '');
    v_preset text := LOWER(COALESCE(NULLIF(BTRIM(p_date_preset), ''), 'all'));
    v_group_by text := COALESCE(NULLIF(BTRIM(p_group_by), ''), 'none');
    v_sort text := LOWER(COALESCE(NULLIF(BTRIM(p_sort), ''), 'priority'));
    v_start date := p_start_date;
    v_end date := p_end_date;
    v_tmp date;
    v_is_past_archive boolean;
    v_result jsonb;
BEGIN
    IF v_source IS NOT NULL AND UPPER(v_source) = 'ALL' THEN
        v_source := NULL;
    END IF;

    IF v_preset = 'today' THEN
        v_start := v_today;
        v_end := v_today;
    ELSIF v_preset = '7d' THEN
        v_start := v_today - 6;
        v_end := v_today;
    ELSIF v_preset = '30d' THEN
        v_start := v_today - 29;
        v_end := v_today;
    ELSIF v_preset = 'mtd' THEN
        v_start := date_trunc('month', v_today)::date;
        v_end := v_today;
    ELSIF v_preset = 'custom' THEN
        IF v_start IS NOT NULL AND v_end IS NOT NULL AND v_start > v_end THEN
            v_tmp := v_start;
            v_start := v_end;
            v_end := v_tmp;
        END IF;
    ELSE
        v_start := NULL;
        v_end := NULL;
    END IF;

    v_is_past_archive := v_preset IN ('7d', '30d', 'mtd', 'custom');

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
    owner_scoped AS (
        SELECT
            l.id AS lead_id,
            c.id AS customer_id,
            c.reference_no,
            c.name AS client_name,
            c.avatar_object_key AS customer_avatar_object_key,
            cc.name AS customer_category,
            cc.code AS customer_category_code,
            lt.name AS leads_type,
            lt.code AS lead_type_code,
            src.id AS source_lead_id, src.name AS source, src.code AS source_code,
            ch.id AS channel_id, ch.name AS channel, ch.code AS channel_code,
            seg.name AS segment,
            seg.code AS segment_code,
            p.name AS product,
            p.code AS product_code,
            ou.id AS unit_id,
            ou.code AS unit_code,
            ou.name AS unit_name,
            ou.region AS unit_region,
            l.amount,
            l.currency_code,
            CASE sc.code
                WHEN 'CLOSED' THEN 'Closed'
                WHEN 'PENDING' THEN 'Pending'
                ELSE 'Open'
            END AS status,
            sc.code AS status_class_code,
            st.code AS status_code,
            st.name AS status_name,
            LOWER(st.outcome_type) AS outcome_type,
            COALESCE(
                NULLIF(BTRIM(st.outcome_label), ''),
                CASE LOWER(st.outcome_type)
                    WHEN 'system' THEN 'Closed By System'
                    WHEN 'won' THEN 'Berhasil Closing'
                    ELSE 'Tidak Lanjut'
                END
            ) AS outcome_label,
            (sc.code = 'CLOSED' AND st.outcome_type = 'WON') AS is_closed_won,
            (sc.code = 'CLOSED' AND st.outcome_type = 'SYSTEM') AS is_closed_by_system,
            (sc.code <> 'CLOSED' AND l.due_date IS NOT NULL AND l.due_date < v_today) AS is_overdue,
            CASE
                WHEN sc.code <> 'CLOSED' AND l.due_date IS NOT NULL AND l.due_date < v_today
                    THEN GREATEST(0, (v_today - l.due_date))::int
                ELSE 0
            END AS overdue_days,
            (
                cc.is_priority
                OR p.name ~* '(prioritas|priority)'
                OR seg.name ~* '(prioritas|priority)'
                OR lt.name ~* '(prioritas|priority)'
            ) AS is_priority_customer,
            l.due_date,
            l.expired_date,
            l.closed_at,
            COALESCE(l.remarks, '') AS remarks,
            u.id AS owner_user_id,
            u.sales_account AS owner_nik,
            u.full_name AS owner_name,
            EXISTS (
                SELECT 1
                FROM lead_activities la_t
                JOIN activities a_t ON a_t.id = la_t.activity_id
                WHERE la_t.lead_id = l.id
                  AND (a_t.occurred_at AT TIME ZONE 'Asia/Jakarta')::date = COALESCE(v_end,v_today)
            ) AS actioned_today,
            COALESCE(
                fn_sanitize_location(vis.location_address),
                CASE WHEN vis.latitude IS NOT NULL AND vis.longitude IS NOT NULL THEN 'Lokasi Visit Terverifikasi' ELSE NULL END
            ) AS last_visit_location,
            vis.latitude::double precision AS last_visit_lat,
            vis.longitude::double precision AS last_visit_lng,
            COALESCE(
                last_act.summary,
                CASE WHEN sc.code = 'CLOSED' THEN 'Closed — ' || st.name ELSE 'System — Lead Dibuat' END
            ) AS last_activity_summary,
            COALESCE(act_stats.photo_count, 0)::int AS photo_count,
            COALESCE(cmt_stats.comment_count, 0)::int AS comment_count,
            CASE WHEN sc.code = 'CLOSED' THEN st.name ELSE NULL END AS closed_result,
            l.created_at,
            (l.created_at AT TIME ZONE 'Asia/Jakarta')::date AS created_key,
            COALESCE(
                (l.closed_at AT TIME ZONE 'Asia/Jakarta')::date,
                CASE WHEN EXISTS (
                    SELECT 1 FROM lead_activities la_t JOIN activities a_t ON a_t.id = la_t.activity_id
                    WHERE la_t.lead_id = l.id AND (a_t.occurred_at AT TIME ZONE 'Asia/Jakarta')::date = v_today
                ) THEN v_today ELSE NULL END,
                l.due_date,
                (l.created_at AT TIME ZONE 'Asia/Jakarta')::date
            ) AS closed_key
        FROM leads l
        JOIN customers c ON c.id = l.customer_id
        JOIN customer_categories cc ON cc.id = c.customer_category_id
        JOIN segments seg ON seg.id = l.segment_id
        JOIN products p ON p.id = l.product_id
        JOIN organization_units ou ON ou.id = l.organization_unit_id
        JOIN lead_types lt ON lt.id = l.lead_type_id
        JOIN lead_channels ch ON ch.id=l.channel_id
        LEFT JOIN source_lead src ON src.id=l.source_lead_id
        JOIN users u ON u.id = l.assigned_to_user_id
        JOIN statuses st ON st.id = l.current_status_id
        JOIN status_classes sc ON sc.id = st.status_class_id
        LEFT JOIN LATERAL (
            SELECT a.location_address, a.latitude, a.longitude
            FROM lead_activities la
            JOIN activities a ON a.id = la.activity_id
            WHERE la.lead_id = l.id
              AND (a.latitude IS NOT NULL OR NULLIF(BTRIM(COALESCE(a.location_address, '')), '') IS NOT NULL)
            ORDER BY a.occurred_at DESC, a.created_at DESC
            LIMIT 1
        ) vis ON TRUE
        LEFT JOIN LATERAL (
            SELECT atype.name || ' — ' || ast.name AS summary
            FROM lead_activities la
            JOIN activities a ON a.id = la.activity_id
            JOIN activity_types atype ON atype.id = a.activity_type_id
            JOIN statuses ast ON ast.id = la.status_id
            WHERE la.lead_id = l.id
            ORDER BY a.occurred_at DESC, a.created_at DESC
            LIMIT 1
        ) last_act ON TRUE
        LEFT JOIN LATERAL (
            SELECT COALESCE(SUM(COALESCE(array_length(a.photo_keys, 1), 0)), 0)::int AS photo_count
            FROM lead_activities la
            JOIN activities a ON a.id = la.activity_id
            WHERE la.lead_id = l.id
        ) act_stats ON TRUE
        LEFT JOIN LATERAL (
            SELECT COUNT(*)::int AS comment_count
            FROM lead_comments lc
            WHERE lc.lead_id = l.id
        ) cmt_stats ON TRUE
        WHERE (
            (v_scope = 'my' AND l.assigned_to_user_id = p_actor)
            OR (
                v_scope = 'downline'
                AND p_member_id IS NOT NULL
                AND l.assigned_to_user_id = p_member_id
                AND (p_member_id = p_actor OR p_member_id IN (SELECT user_id FROM monitored))
            )
            OR (
                v_scope = 'team'
                AND (
                    l.assigned_to_user_id IN (SELECT user_id FROM owner_ids)
                    OR l.organization_unit_id IN (SELECT unit_id FROM scoped_units)
                )
            )
        )
    ),
    business_scoped AS (
        SELECT * FROM owner_scoped os WHERE
         (v_source IS NULL OR lower(os.source)=lower(v_source) OR lower(os.source_code)=lower(v_source))
         AND (p_channel IS NULL OR upper(p_channel)='ALL' OR lower(os.channel)=lower(p_channel) OR lower(os.channel_code)=lower(p_channel) OR os.channel_id::text=p_channel)
         AND (v_search IS NULL OR (os.client_name || ' ' || os.reference_no || ' ' || os.product || ' ' || os.segment || ' ' || os.leads_type || ' ' || os.customer_category || ' ' || coalesce(os.last_visit_location,'')) ILIKE '%' || v_search || '%')
    ),
    status_filtered AS (
        SELECT *
        FROM business_scoped os
        WHERE v_status = 'ALL'
           OR (v_status = 'ACTIVE' AND os.status_class_code <> 'CLOSED')
           OR (v_status IN ('OPEN', 'PENDING', 'CLOSED') AND os.status_class_code = v_status)
    ),
    date_filtered AS (
        SELECT *
        FROM status_filtered sf
        WHERE (
            sf.status_class_code = 'CLOSED'
            AND (
                (NOT v_is_past_archive AND sf.closed_key = v_today)
                OR (
                    v_is_past_archive
                    AND (v_start IS NULL OR sf.closed_key >= v_start)
                    AND (v_end IS NULL OR sf.closed_key <= v_end)
                )
            )
        ) OR (
            sf.status_class_code <> 'CLOSED'
            AND (
                (v_start IS NULL AND v_end IS NULL)
                OR ((v_start IS NULL OR sf.created_key >= v_start) AND (v_end IS NULL OR sf.created_key <= v_end))
                OR (sf.due_date IS NOT NULL AND (v_start IS NULL OR sf.due_date >= v_start) AND (v_end IS NULL OR sf.due_date <= v_end))
            )
        )
    ),
    qf_counts AS (
        SELECT
            COUNT(*)::int AS all_cnt,
            COUNT(*) FILTER (WHERE status_class_code <> 'CLOSED' AND NOT is_overdue AND NOT actioned_today)::int AS follow_up_cnt,
            COUNT(*) FILTER (WHERE is_overdue)::int AS overdue_cnt,
            COUNT(*) FILTER (WHERE is_priority_customer)::int AS priority_cnt
        FROM date_filtered
    ),
    filtered AS (
        SELECT
            df.*,
            CASE WHEN df.is_overdue THEN 'Closed' ELSE df.status END AS stage,
            CASE
                WHEN df.is_overdue THEN CASE WHEN df.is_priority_customer THEN 0 ELSE 1 END
                WHEN NOT df.actioned_today THEN CASE WHEN df.is_priority_customer THEN 2 ELSE 3 END
                ELSE CASE WHEN df.is_priority_customer THEN 4 ELSE 5 END
            END AS priority_score,
            COALESCE(
                CASE WHEN df.is_overdue OR df.status_class_code = 'CLOSED' THEN COALESCE(df.closed_at, df.created_at) ELSE df.created_at END,
                df.created_at
            ) AS sort_ts,
            COALESCE(df.closed_key::text, '0000-00-00') AS closed_date_key,
            fn_format_date_label_id(df.closed_key, v_today) AS closed_date_label,
            CASE v_group_by
                WHEN 'channel' THEN df.channel
                WHEN 'source' THEN coalesce(df.source,'Belum ditentukan')
                WHEN 'leadsType' THEN COALESCE(NULLIF(BTRIM(df.leads_type), ''), 'Lainnya')
                WHEN 'segment' THEN COALESCE(NULLIF(BTRIM(df.segment), ''), 'Lainnya')
                WHEN 'product' THEN COALESCE(NULLIF(BTRIM(df.product), ''), 'Lainnya')
                ELSE NULL
            END AS group_label
        FROM date_filtered df
        WHERE (
            v_qf = 'all'
            OR (v_qf = 'follow-up' AND df.status_class_code <> 'CLOSED' AND NOT df.is_overdue AND NOT df.actioned_today)
            OR (v_qf = 'overdue' AND df.is_overdue)
            OR (v_qf = 'priority' AND df.is_priority_customer)
        )
        AND (
            v_source IS NULL
            OR LOWER(df.source) = LOWER(v_source)
            OR LOWER(df.source_code) = LOWER(v_source)
        )
        AND (
            v_search IS NULL
            OR (
                df.client_name || ' ' || df.reference_no || ' ' || df.product || ' ' ||
                df.segment || ' ' || df.leads_type || ' ' || df.customer_category || ' ' ||
                COALESCE(df.last_visit_location, '')
            ) ILIKE ('%' || v_search || '%')
        )
    ),
    ranked_cards AS (
        SELECT
            f.*,
            jsonb_build_object(
                'leadId', f.lead_id,
                'customerId', f.customer_id,
                'referenceNo', f.reference_no,
                'clientName', f.client_name,
                'customerAvatarObjectKey',f.customer_avatar_object_key,
                'customerCategory', f.customer_category,
                'customerCategoryCode', f.customer_category_code,
                'leadsType', f.leads_type,
                'leadTypeCode', f.lead_type_code,
                'source', coalesce(f.source,'Belum ditentukan'),
                'sourceCode', f.source_code,
                'sourceLeadId', f.source_lead_id,
                'channelId', f.channel_id, 'channel', f.channel, 'channelCode', f.channel_code,
                'segment', f.segment,
                'segmentCode', f.segment_code,
                'product', f.product,
                'productCode', f.product_code,
                'unitId', f.unit_id,
                'unitCode', f.unit_code,
                'unitName', f.unit_name,
                'unitRegion', f.unit_region,
                'amount', f.amount,
                'currencyCode', f.currency_code,
                'status', f.status,
                'statusClassCode', f.status_class_code,
                'statusCode', f.status_code,
                'statusName', f.status_name,
                'outcomeType', f.outcome_type,
                'outcomeLabel', f.outcome_label,
                'isClosedWon', f.is_closed_won
            ) || jsonb_build_object(
                'dueDate', f.due_date,
                'expiredDate', f.expired_date,
                'closedAt', f.closed_at,
                'remarks', f.remarks,
                'ownerUserId', f.owner_user_id,
                'ownerNik', f.owner_nik,
                'ownerName', f.owner_name,
                'actionedToday', f.actioned_today,
                'followedUpOnDate', f.actioned_today,
                'lastVisitLocation', f.last_visit_location,
                'lastVisitLat', f.last_visit_lat,
                'lastVisitLng', f.last_visit_lng,
                'lastActivitySummary', f.last_activity_summary,
                'photoCount', f.photo_count,
                'commentCount', f.comment_count,
                'closedResult', f.closed_result,
                'createdAt', f.created_at,
                'isOverdue', f.is_overdue,
                'overdueDays', f.overdue_days,
                'isClosedBySystem', f.is_closed_by_system,
                'isPriorityCustomer', f.is_priority_customer,
                'stage', f.stage,
                'closedDateKey', f.closed_date_key,
                'closedDateLabel', f.closed_date_label,
                'groupLabel', f.group_label
            ) AS card_json,
            ROW_NUMBER() OVER (
                PARTITION BY f.stage
                ORDER BY
                    f.actioned_today ASC,
                    CASE WHEN v_sort = 'date-desc' THEN EXTRACT(EPOCH FROM f.sort_ts) END DESC NULLS LAST,
                    CASE WHEN v_sort = 'date-asc' THEN EXTRACT(EPOCH FROM f.sort_ts) END ASC NULLS LAST,
                    CASE WHEN v_sort = 'due-asc' THEN COALESCE(f.due_date, DATE '9999-12-31') END ASC,
                    CASE WHEN v_sort = 'priority' AND f.stage = 'Closed' THEN EXTRACT(EPOCH FROM f.sort_ts) END DESC NULLS LAST,
                    CASE WHEN v_sort IN ('priority', 'due-asc') THEN f.priority_score END ASC,
                    CASE WHEN v_sort = 'priority' THEN COALESCE(f.due_date, DATE '9999-12-31') END ASC,
                    CASE WHEN v_sort IN ('priority', 'due-asc') THEN f.amount END DESC,
                    LOWER(f.client_name) ASC,
                    f.lead_id DESC
            ) AS card_ord
        FROM filtered f
    ),
    stage_stats AS (
        SELECT
            s.stage,
            COALESCE((SELECT COUNT(*)::int FROM ranked_cards rc WHERE rc.stage = s.stage), 0) AS cnt,
            COALESCE((
                SELECT CASE
                    WHEN s.stage = 'Closed' THEN SUM(rc.amount) FILTER (WHERE rc.is_closed_won)
                    ELSE SUM(rc.amount)
                END
                FROM ranked_cards rc
                WHERE rc.stage = s.stage
            ), 0)::numeric(20,2) AS subtotal_amount,
            COALESCE((
                SELECT jsonb_agg(rc.card_json ORDER BY rc.card_ord)
                FROM ranked_cards rc
                WHERE rc.stage = s.stage
            ), '[]'::jsonb) AS items_json,
            CASE
                WHEN v_group_by <> 'none' THEN COALESCE((
                    SELECT jsonb_agg(
                        jsonb_build_object(
                            'key', v_group_by || '::' || s.stage || '::' || grp.label,
                            'label', grp.label,
                            'count', grp.cnt, 'followedUpCount', grp.followed_up_count,
                            'items', grp.items_json
                        ) ORDER BY grp.cnt DESC, LOWER(grp.label) ASC
                    )
                    FROM (
                        SELECT
                            COALESCE(rc.group_label, 'Lainnya') AS label,
                            COUNT(*)::int AS cnt,
                            COUNT(*) FILTER(WHERE rc.actioned_today)::int AS followed_up_count,
                            jsonb_agg(rc.card_json ORDER BY rc.card_ord) AS items_json
                        FROM ranked_cards rc
                        WHERE rc.stage = s.stage
                        GROUP BY 1
                    ) grp
                ), '[]'::jsonb)
                WHEN s.stage = 'Closed' THEN COALESCE((
                    SELECT jsonb_agg(
                        jsonb_build_object(
                            'key', dg.closed_date_key,
                            'dateKey', dg.closed_date_key,
                            'label', dg.closed_date_label,
                            'count', dg.cnt, 'followedUpCount', dg.followed_up_count,
                            'items', dg.items_json
                        ) ORDER BY
                            CASE WHEN v_sort = 'date-asc' THEN dg.closed_date_key END ASC,
                            CASE WHEN v_sort <> 'date-asc' THEN dg.closed_date_key END DESC
                    )
                    FROM (
                        SELECT
                            rc.closed_date_key,
                            rc.closed_date_label,
                            COUNT(*)::int AS cnt,
                            COUNT(*) FILTER(WHERE rc.actioned_today)::int AS followed_up_count,
                            jsonb_agg(rc.card_json ORDER BY rc.card_ord) AS items_json
                        FROM ranked_cards rc
                        WHERE rc.stage = 'Closed'
                        GROUP BY rc.closed_date_key, rc.closed_date_label
                    ) dg
                ), '[]'::jsonb)
                ELSE '[]'::jsonb
            END AS groups_json
        FROM (VALUES ('Open'), ('Pending'), ('Closed')) AS s(stage)
    ),
    downline_staff AS (
        SELECT
            jsonb_build_object(
                'userId', vp.user_id,
                'username', vp.username,
                'salesAccount', vp.sales_account,
                'nik', vp.sales_account,
                'name', vp.full_name,
                'position', COALESCE(vp.position_name, 'Staff'),
                'role', fn_user_ui_role(vp.user_id),
                'unitId', vp.unit_id,
                'unitCode', vp.unit_code,
                'unitName', COALESCE(vp.unit_name, 'Bank Muamalat'),
                'region', vp.region,
                'attendanceToday', CASE
                    WHEN EXISTS (
                        SELECT 1 FROM leave_requests lr JOIN leave_statuses ls ON ls.id = lr.status_id
                        WHERE lr.applicant_user_id = vp.user_id AND ls.code = 'APPROVED'
                          AND lr.start_date <= v_today AND lr.end_date >= v_today
                    ) THEN 'CUTI'
                    ELSE vp.attendance_today
                END,
                'onLeave', (
                    LOWER(COALESCE(vp.attendance_today, '')) IN ('cuti', 'leave')
                    OR EXISTS (
                        SELECT 1 FROM leave_requests lr JOIN leave_statuses ls ON ls.id = lr.status_id
                        WHERE lr.applicant_user_id = vp.user_id AND ls.code = 'APPROVED'
                          AND lr.start_date <= v_today AND lr.end_date >= v_today
                    )
                )
            ) AS staff_json
        FROM v_user_profiles vp
        WHERE v_scope = 'downline'
          AND p_member_id IS NOT NULL
          AND vp.user_id = p_member_id
          AND vp.is_active = TRUE
        LIMIT 1
    )
    SELECT jsonb_build_object(
        'columns', (
            SELECT jsonb_object_agg(
                ss.stage,
                jsonb_build_object(
                    'stage', ss.stage,
                    'followedUpCount', (SELECT count(*) FROM ranked_cards rc WHERE rc.stage=ss.stage AND rc.actioned_today),
                    'count', ss.cnt,
                    'subtotalAmount', ss.subtotal_amount,
                    'items', ss.items_json,
                    'groups', ss.groups_json
                )
            )
            FROM stage_stats ss
        ),
        'quickFilterCounts', (
            SELECT jsonb_build_object(
                'all', q.all_cnt,
                'followUp', q.follow_up_cnt,
                'overdue', q.overdue_cnt,
                'priority', q.priority_cnt
            )
            FROM qf_counts q
        ),
        'asOfDate', coalesce(v_end,v_today),
        'summary', jsonb_build_object(
            'followUpRate', fn_lead_followup_rate((SELECT array_agg(lead_id) FROM business_scoped),coalesce(v_end,v_today)),
            'total', COALESCE((SELECT COUNT(*)::int FROM ranked_cards), 0),
            'totalAmount', COALESCE((SELECT SUM(amount)::numeric(20,2) FROM ranked_cards), 0),
            'overdueCount', COALESCE((SELECT COUNT(*)::int FROM ranked_cards WHERE is_overdue), 0),
            'activeOpenPendingCount', COALESCE((SELECT COUNT(*)::int FROM owner_scoped WHERE status_class_code IN ('OPEN', 'PENDING')), 0),
            'isPastArchiveDateFilter', v_is_past_archive
        ),
        'availableSources', COALESCE((
            SELECT jsonb_agg(DISTINCT os.source ORDER BY os.source)
            FROM owner_scoped os
            WHERE os.source IS NOT NULL
        ), '[]'::jsonb),
        'staff', (SELECT staff_json FROM downline_staff)
    ) INTO v_result;

    RETURN v_result;
END;
$$;

