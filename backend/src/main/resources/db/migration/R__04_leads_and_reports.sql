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
    v_as_of date;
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
    ELSIF v_preset = 'custom' OR p_start_date IS NOT NULL OR p_end_date IS NOT NULL THEN
        IF v_start IS NOT NULL AND v_end IS NOT NULL AND v_start > v_end THEN
            v_tmp := v_start;
            v_start := v_end;
            v_end := v_tmp;
        END IF;
        IF v_end IS NULL AND v_start IS NOT NULL THEN
            v_end := v_start;
        END IF;
    ELSE
        v_start := NULL;
        v_end := NULL;
    END IF;

    -- Point-in-time reference date: defaults to v_today for 'all'/'today', or selected p_end_date
    v_as_of := COALESCE(v_end, v_start, v_today);
    v_is_past_archive := (v_as_of <> v_today);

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
        SELECT l.lead_id,l.customer_id,l.reference_no,l.client_name,l.customer_avatar_object_key,
            l.customer_category,l.customer_category_code,l.leads_type,l.lead_type_code,
            l.source_lead_id,l.source,l.source_code,l.channel_id,l.channel,l.channel_code,
            l.segment,l.segment_code,l.product,l.product_code,l.organization_unit_id AS unit_id,
            l.unit_code,l.unit_name,l.unit_region,l.amount,l.currency_code,
            CASE snap.eff_class
                WHEN 'CLOSED' THEN 'Closed'
                WHEN 'PENDING' THEN 'Pending'
                ELSE 'Open'
            END AS status,
            snap.eff_class AS status_class_code,
            snap.eff_status_code AS status_code,
            snap.eff_status_name AS status_name,
            lower(snap.eff_outcome_type) AS outcome_type,
            COALESCE(NULLIF(BTRIM(snap.eff_outcome_label),''),CASE lower(snap.eff_outcome_type)
              WHEN 'system' THEN 'Closed By System' WHEN 'won' THEN 'Berhasil Closing' ELSE 'Tidak Lanjut' END) AS outcome_label,
            (snap.eff_class = 'CLOSED' AND UPPER(snap.eff_outcome_type) = 'WON') AS is_closed_won,
            (snap.eff_class = 'CLOSED' AND (UPPER(snap.eff_outcome_type) = 'SYSTEM' OR UPPER(COALESCE(snap.eff_status_code, '')) = 'CLOSED_BY_SYSTEM')) AS is_closed_by_system,
            (snap.eff_class<>'CLOSED' AND l.due_date IS NOT NULL AND l.due_date<v_as_of) AS is_overdue,
            CASE WHEN snap.eff_class<>'CLOSED' AND l.due_date IS NOT NULL AND l.due_date<v_as_of THEN GREATEST(0,v_as_of-l.due_date)::int ELSE 0 END AS overdue_days,
            l.is_priority_customer,l.due_date,l.expired_date,l.closed_at,l.remarks,
            l.assigned_to_user_id AS owner_user_id,l.owner_sales_account AS owner_nik,l.owner_name,
            EXISTS(SELECT 1 FROM v_lead_activity_details la WHERE la.lead_id=l.lead_id
              AND (la.occurred_at AT TIME ZONE 'Asia/Jakarta')::date=v_as_of) AS actioned_today,
            COALESCE(fn_sanitize_location(l.last_visit_location),CASE WHEN l.last_visit_lat IS NOT NULL AND l.last_visit_lng IS NOT NULL THEN 'Lokasi Visit Terverifikasi' END) AS last_visit_location,
            l.last_visit_lat,l.last_visit_lng,l.last_activity_summary,l.photo_count,l.comment_count,
            CASE WHEN snap.eff_class = 'CLOSED' THEN snap.eff_status_name ELSE NULL END AS closed_result,
            l.created_at,
            (l.created_at AT TIME ZONE 'Asia/Jakarta')::date AS created_key,
            snap.eff_closed_date AS closed_date,
            CASE
                WHEN snap.eff_class = 'CLOSED'
                     AND (UPPER(snap.eff_outcome_type) = 'SYSTEM' OR UPPER(COALESCE(snap.eff_status_code, '')) = 'CLOSED_BY_SYSTEM')
                    THEN COALESCE(l.expired_date, snap.eff_closed_date, l.due_date, (l.created_at AT TIME ZONE 'Asia/Jakarta')::date)
                ELSE COALESCE(snap.eff_closed_date, l.due_date, (l.created_at AT TIME ZONE 'Asia/Jakarta')::date)
            END AS closed_key
        FROM v_leads_enriched l
        LEFT JOIN LATERAL (
            SELECT
                sc.code AS hist_class,
                st.code AS hist_status_code,
                st.name AS hist_status_name,
                st.outcome_type AS hist_outcome_type,
                st.outcome_label AS hist_outcome_label,
                (ev.occurred_at AT TIME ZONE 'Asia/Jakarta')::date AS hist_date
            FROM (
                SELECT la.status_id, a.occurred_at, a.created_at, a.id
                FROM lead_activities la
                JOIN activities a ON a.id = la.activity_id
                WHERE la.lead_id = l.lead_id
                UNION ALL
                SELECT e.new_status_id, e.occurred_at, e.created_at, e.id
                FROM lead_events e
                WHERE e.lead_id = l.lead_id AND e.new_status_id IS NOT NULL
            ) ev
            JOIN statuses st ON st.id = ev.status_id
            JOIN status_classes sc ON sc.id = st.status_class_id
            WHERE v_as_of < v_today
              AND ev.occurred_at < ((v_as_of + 1)::timestamp AT TIME ZONE 'Asia/Jakarta')
            ORDER BY ev.occurred_at DESC, ev.created_at DESC, ev.id DESC
            LIMIT 1
        ) hist ON TRUE
        CROSS JOIN LATERAL (
            SELECT
                CASE
                    WHEN v_as_of < v_today THEN COALESCE(hist.hist_class, 'OPEN')
                    ELSE l.status_class_code
                END AS eff_class,
                CASE
                    WHEN v_as_of < v_today THEN COALESCE(hist.hist_status_code, 'OPEN')
                    ELSE l.status_code
                END AS eff_status_code,
                CASE
                    WHEN v_as_of < v_today THEN COALESCE(hist.hist_status_name, 'Open')
                    ELSE l.status_name
                END AS eff_status_name,
                CASE
                    WHEN v_as_of < v_today THEN COALESCE(hist.hist_outcome_type, 'NEUTRAL')
                    ELSE l.outcome_type
                END AS eff_outcome_type,
                CASE
                    WHEN v_as_of < v_today THEN hist.hist_outcome_label
                    ELSE l.outcome_label
                END AS eff_outcome_label,
                CASE
                    WHEN v_as_of < v_today THEN
                        CASE
                            WHEN COALESCE(hist.hist_class, 'OPEN') = 'CLOSED'
                                THEN COALESCE(hist.hist_date, (l.closed_at AT TIME ZONE 'Asia/Jakarta')::date)
                            ELSE NULL
                        END
                    ELSE COALESCE(
                        (l.closed_at AT TIME ZONE 'Asia/Jakarta')::date,
                        (SELECT MAX((la.occurred_at AT TIME ZONE 'Asia/Jakarta')::date)
                         FROM v_lead_activity_details la
                         WHERE la.lead_id = l.lead_id AND la.status_class_code = 'CLOSED')
                    )
                END AS eff_closed_date
        ) snap
        WHERE ((v_scope='my' AND l.assigned_to_user_id=p_actor)
          OR (v_scope='downline' AND p_member_id IS NOT NULL AND l.assigned_to_user_id=p_member_id
              AND (p_member_id=p_actor OR p_member_id IN (SELECT user_id FROM monitored)))
          OR (v_scope='team' AND (l.assigned_to_user_id IN (SELECT user_id FROM owner_ids)
              OR l.organization_unit_id IN (SELECT unit_id FROM scoped_units))))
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
        WHERE sf.created_key <= v_as_of
          AND (
              (
                  sf.status_class_code <> 'CLOSED'
                  AND (sf.expired_date IS NULL OR sf.expired_date >= v_as_of)
              )
              OR (
                  sf.status_class_code = 'CLOSED'
                  AND (
                      CASE
                          WHEN sf.is_closed_by_system OR UPPER(COALESCE(sf.status_code, '')) = 'CLOSED_BY_SYSTEM'
                              THEN COALESCE(sf.expired_date, sf.closed_date) = v_as_of
                          ELSE sf.closed_date = v_as_of
                      END
                  )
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
            df.status AS stage,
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
                        SELECT 1 FROM v_leave_requests_enriched lr
                        WHERE lr.applicant_user_id = vp.user_id AND lr.status_code = 'APPROVED'
                          AND lr.start_date <= v_today AND lr.end_date >= v_today
                    ) THEN 'CUTI'
                    ELSE vp.attendance_today
                END,
                'onLeave', (
                    LOWER(COALESCE(vp.attendance_today, '')) IN ('cuti', 'leave')
                    OR EXISTS (
                        SELECT 1 FROM v_leave_requests_enriched lr
                        WHERE lr.applicant_user_id = vp.user_id AND lr.status_code = 'APPROVED'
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
        'asOfDate', v_as_of,
        'summary', jsonb_build_object(
            'followUpRate', fn_lead_followup_rate((SELECT array_agg(lead_id) FROM date_filtered), v_as_of),
            'total', COALESCE((SELECT COUNT(*)::int FROM ranked_cards), 0),
            'totalAmount', COALESCE((
                SELECT SUM(amount) FILTER (WHERE status_class_code <> 'CLOSED' OR is_closed_won)
                FROM ranked_cards
            ), 0)::numeric(20,2),
            'overdueCount', COALESCE((SELECT COUNT(*)::int FROM ranked_cards WHERE is_overdue), 0),
            'activeOpenPendingCount', COALESCE((
                SELECT COUNT(*)::int
                FROM owner_scoped
                WHERE status_class_code IN ('OPEN', 'PENDING')
                  AND created_key <= v_as_of
                  AND (expired_date IS NULL OR expired_date >= v_as_of)
            ), 0),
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

