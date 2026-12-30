CREATE INDEX IF NOT EXISTS idx_leave_calendar_user_dates
 ON leave_requests(applicant_user_id,start_date,end_date,status_id);

CREATE OR REPLACE FUNCTION fn_is_business_day(p_date date)
RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT extract(isodow FROM p_date) BETWEEN 1 AND 5
 AND NOT EXISTS(SELECT 1 FROM calendar_holidays WHERE holiday_date=p_date)
$$;

CREATE OR REPLACE FUNCTION fn_calendar_coverage(p_start date,p_end date)
RETURNS jsonb LANGUAGE sql STABLE AS $$
 WITH missing AS (
  SELECT y::int AS year FROM generate_series(extract(year FROM p_start)::int,extract(year FROM p_end)::int) y
  WHERE NOT EXISTS(SELECT 1 FROM holiday_calendar_years c WHERE c.year=y)
 ) SELECT jsonb_build_object('dataComplete',NOT EXISTS(SELECT 1 FROM missing),
  'missingYears',coalesce((SELECT jsonb_agg(year ORDER BY year) FROM missing),'[]'::jsonb))
$$;

CREATE OR REPLACE FUNCTION fn_user_on_leave(p_actor uuid,p_date date)
RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT 1 FROM leave_requests lr JOIN leave_statuses ls ON ls.id=lr.status_id
  WHERE lr.applicant_user_id=p_actor AND ls.code='APPROVED' AND p_date BETWEEN lr.start_date AND lr.end_date)
 OR EXISTS(SELECT 1 FROM attendance a JOIN work_modes wm ON wm.id=a.work_mode_id
  WHERE a.user_id=p_actor AND a.business_date=p_date AND upper(wm.code) IN ('CUTI','LEAVE'))
$$;
