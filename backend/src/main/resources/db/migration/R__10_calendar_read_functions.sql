CREATE OR REPLACE FUNCTION fn_actor_descendants(p_actor uuid)
RETURNS TABLE(user_id uuid) LANGUAGE sql STABLE AS $$
 SELECT DISTINCT child.user_id FROM v_active_user_assignments root
 JOIN v_org_position_closure c ON c.ancestor_position_id=root.position_id
 JOIN v_active_user_assignments child ON child.position_id=c.descendant_position_id
 WHERE root.user_id=p_actor AND child.user_id<>p_actor
$$;

CREATE OR REPLACE FUNCTION fn_actor_scoped_units(p_actor uuid)
RETURNS TABLE(unit_id uuid) LANGUAGE sql STABLE AS $$
 SELECT unit_id FROM v_user_scoped_units WHERE scope_user_id=p_actor
$$;

CREATE OR REPLACE FUNCTION fn_actor_monitored_users(p_actor uuid)
RETURNS TABLE(user_id uuid) LANGUAGE sql STABLE AS $$
 SELECT user_id FROM fn_actor_descendants(p_actor)
 UNION SELECT DISTINCT a.user_id FROM v_active_user_assignments a
 WHERE a.organization_unit_id IN (SELECT unit_id FROM fn_actor_scoped_units(p_actor)) AND a.user_id<>p_actor
$$;

CREATE OR REPLACE FUNCTION fn_user_ui_role(p_user_id uuid)
RETURNS text LANGUAGE sql STABLE AS $$
 SELECT CASE WHEN EXISTS(SELECT 1 FROM v_user_scoped_units WHERE scope_user_id=p_user_id) THEN 'HQ'
             WHEN EXISTS(SELECT 1 FROM v_org_supervisor_users WHERE user_id=p_user_id) THEN 'SPV' ELSE 'RM' END
$$;

CREATE OR REPLACE FUNCTION fn_is_business_day(p_date date)
RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT extract(isodow FROM p_date) BETWEEN 1 AND 5
 AND NOT EXISTS(SELECT 1 FROM v_calendar_holidays WHERE holiday_date=p_date)
$$;

CREATE OR REPLACE FUNCTION fn_calendar_coverage(p_start date,p_end date)
RETURNS jsonb LANGUAGE sql STABLE AS $$
 WITH missing AS (SELECT y::int AS year FROM generate_series(extract(year FROM p_start)::int,extract(year FROM p_end)::int) y
  WHERE NOT EXISTS(SELECT 1 FROM v_calendar_coverage_years c WHERE c.year=y))
 SELECT jsonb_build_object('dataComplete',NOT EXISTS(SELECT 1 FROM missing),
  'missingYears',coalesce((SELECT jsonb_agg(year ORDER BY year) FROM missing),'[]'::jsonb))
$$;

CREATE OR REPLACE FUNCTION fn_user_on_leave(p_actor uuid,p_date date)
RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT 1 FROM v_leave_requests_enriched lr WHERE lr.applicant_user_id=p_actor
  AND lr.status_code='APPROVED' AND p_date BETWEEN lr.start_date AND lr.end_date)
 OR EXISTS(SELECT 1 FROM v_attendance_enriched a WHERE a.user_id=p_actor AND a.business_date=p_date
  AND upper(a.work_mode_code) IN ('CUTI','LEAVE'))
$$;

CREATE OR REPLACE FUNCTION fn_personal_calendar(p_actor uuid,p_start date,p_end date)
RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT jsonb_build_object(
  'startDate',p_start,'endDate',p_end,'coverage',fn_calendar_coverage(p_start,p_end),
  'effectiveDays',fn_count_user_working_days(p_actor,p_start,p_end),
  'holidays',coalesce((SELECT jsonb_agg(jsonb_build_object('date',holiday_date,'kind',kind,'name',name) ORDER BY holiday_date,kind)
    FROM v_calendar_holidays WHERE holiday_date BETWEEN p_start AND p_end),'[]'::jsonb),
  'leaves',coalesce((SELECT jsonb_agg(jsonb_build_object('leaveRequestId',leave_request_id,'startDate',start_date,'endDate',end_date,
    'name',leave_type_name,'statusCode',status_code,'reason',reason) ORDER BY start_date)
    FROM v_leave_requests_enriched WHERE applicant_user_id=p_actor AND start_date<=p_end AND end_date>=p_start
      AND status_code IN ('APPROVED','PENDING')),'[]'::jsonb),
  'appointments',coalesce((SELECT jsonb_agg(jsonb_build_object('leadId',lead_id,'customerId',customer_id,'clientName',client_name,
    'customerAvatarObjectKey',customer_avatar_object_key,
    'referenceNo',reference_no,'product',product,'date',next_action_date,'remarks',remarks,'completed',completed)
    ORDER BY next_action_date,client_name,lead_id)
    FROM v_calendar_appointments WHERE assigned_to_user_id=p_actor AND next_action_date BETWEEN p_start AND p_end
      AND (NOT completed OR next_action_date<=(now() AT TIME ZONE 'Asia/Jakarta')::date)),'[]'::jsonb)
 )
$$;
