\set ON_ERROR_STOP on
BEGIN;
DO $$
DECLARE
 actor uuid; other_actor uuid; assignment_id uuid; approver_position uuid; approver_user uuid;
 leave_type uuid; leave_id uuid; cuti_mode uuid; product_key text; segment_key text; category_key text;
 lead_a uuid; lead_b uuid; pending_key text; won_key text; call_key text;
 payload jsonb; calendar jsonb; rates jsonb;
 today date := (now() AT TIME ZONE 'Asia/Jakarta')::date;
BEGIN
 SELECT u.id,a.id,p.reports_to_position_id INTO actor,assignment_id,approver_position
 FROM users u JOIN user_assignments a ON a.user_id=u.id JOIN positions p ON p.id=a.position_id
 WHERE u.is_active AND fn_user_ui_role(u.id)='RM' AND a.is_primary AND a.valid_from<=now()
  AND (a.valid_until IS NULL OR a.valid_until>now()) AND p.reports_to_position_id IS NOT NULL LIMIT 1;
 SELECT user_id INTO approver_user FROM user_assignments WHERE position_id=approver_position AND valid_from<=now() AND (valid_until IS NULL OR valid_until>now()) LIMIT 1;
 SELECT id INTO other_actor FROM users WHERE id<>actor AND is_active LIMIT 1;
 ASSERT actor IS NOT NULL AND approver_user IS NOT NULL, 'Seeded RM and supervisor required';
 ASSERT fn_count_working_days('2026-12-21','2026-12-27')=3, 'Christmas and collective leave excluded from Mon-Fri';
 ASSERT fn_count_working_days('2026-12-24','2026-12-27')=0, 'Entire range is off';
 ASSERT fn_count_working_days('2026-12-28','2027-01-03')=4, 'Year boundary excludes New Year';
 ASSERT fn_is_business_day('2025-08-18')=false, 'Revised 2025 holiday included';
 ASSERT (fn_calendar_coverage('2025-01-01','2027-12-31')->>'dataComplete')::boolean, 'Official seed coverage';
 ASSERT NOT (fn_calendar_coverage('2028-01-01','2028-01-31')->>'dataComplete')::boolean, 'Missing holiday year is explicit';
 SELECT id INTO cuti_mode FROM work_modes WHERE code='CUTI';
 SELECT id INTO leave_type FROM leave_types WHERE is_active LIMIT 1;
 INSERT INTO leave_requests(applicant_user_id,applicant_assignment_id,approver_position_id,leave_type_id,status_id,start_date,end_date,reason,submitted_at)
 VALUES(actor,assignment_id,approver_position,leave_type,(SELECT id FROM leave_statuses WHERE code='PENDING'),'2026-12-21','2026-12-27','Smoke leave',now()) RETURNING id INTO leave_id;
 ASSERT fn_count_user_working_days(actor,'2026-12-21','2026-12-27')=3, 'Pending leave does not affect KPI';
 UPDATE leave_requests SET status_id=(SELECT id FROM leave_statuses WHERE code='REJECTED') WHERE id=leave_id;
 ASSERT fn_count_user_working_days(actor,'2026-12-21','2026-12-27')=3, 'Rejected leave does not affect KPI';
 UPDATE leave_requests SET status_id=(SELECT id FROM leave_statuses WHERE code='APPROVED'),decided_by=approver_user,decided_at=now(),start_date='2026-12-24',end_date='2026-12-26' WHERE id=leave_id;
 INSERT INTO attendance(user_id,business_date,work_mode_id,leave_request_id) VALUES(actor,'2026-12-24',cuti_mode,leave_id),(actor,'2026-12-25',cuti_mode,leave_id),(actor,'2026-12-26',cuti_mode,leave_id) ON CONFLICT DO NOTHING;
 ASSERT fn_count_user_working_days(actor,'2026-12-21','2026-12-27')=3, 'Overlapping leave, public holidays and weekends deducted once';
 UPDATE leave_requests SET start_date='2026-12-21',end_date='2026-12-27' WHERE id=leave_id;
 ASSERT fn_count_user_working_days(actor,'2026-12-21','2026-12-27')=0, 'Approved leave removes remaining business days';
 calendar:=fn_personal_calendar(actor,'2026-12-21','2026-12-27');
 ASSERT jsonb_array_length(calendar->'holidays')=2 AND jsonb_array_length(calendar->'leaves')>=1, 'Calendar shows public holiday, collective leave and own leave';
 ASSERT NOT EXISTS(SELECT 1 FROM jsonb_array_elements(fn_personal_calendar(other_actor,'2026-12-21','2026-12-27')->'leaves') l WHERE l->>'leaveRequestId'=leave_id::text), 'Calendar is private';
 payload:=fn_dashboard_summary(actor,'2026-12-21','2026-12-27',today);
 ASSERT payload->>'avgCallPerDay' IS NULL AND payload->>'avgVisitPerDay' IS NULL, 'Zero denominator yields null';
 payload:=fn_dashboard_summary(actor,'2028-01-03','2028-01-07',today);
 ASSERT payload->>'avgCallPerDay' IS NULL AND payload->>'avgVisitPerDay' IS NULL, 'Incomplete holiday data yields null';
 SELECT id::text INTO product_key FROM products WHERE is_active LIMIT 1;
 SELECT id::text INTO segment_key FROM segments WHERE is_active LIMIT 1;
 SELECT id::text INTO category_key FROM customer_categories WHERE is_active LIMIT 1;
 SELECT s.id::text INTO pending_key FROM statuses s JOIN status_classes sc ON sc.id=s.status_class_id WHERE s.is_active AND s.is_selectable_result AND sc.code='PENDING' LIMIT 1;
 SELECT s.id::text INTO won_key FROM statuses s JOIN status_classes sc ON sc.id=s.status_class_id WHERE s.is_active AND s.is_selectable_result AND fn_closed_result_class(sc.code,s.outcome_type)='WON' LIMIT 1;
 SELECT id::text INTO call_key FROM activity_types WHERE is_active AND kpi_channel='CALL' LIMIT 1;
 lead_a:=fn_create_own_lead(actor,'CAL-SMOKE-'||gen_random_uuid(),'Calendar smoke',category_key,segment_key,product_key,'OWN_LEAD','IDR',100,NULL,today,now());
 lead_b:=fn_create_own_lead(actor,(SELECT c.reference_no FROM leads l JOIN customers c ON c.id=l.customer_id WHERE l.id=lead_a),'Calendar smoke',category_key,segment_key,product_key,'OWN_LEAD','IDR',100,NULL,today,now());
 payload:=fn_submit_activity(actor,call_key,'Calendar smoke',jsonb_build_array(
  jsonb_build_object('leadId',lead_a,'activityResultId',pending_key,'nextActionDate',today+3),
  jsonb_build_object('leadId',lead_b,'activityResultId',won_key,'nextActionDate',today+3)),ARRAY[]::text[],NULL,NULL,NULL,today,now());
 calendar:=fn_personal_calendar(actor,today,today+7);
 ASSERT (SELECT count(*)=1 FROM jsonb_array_elements(calendar->'appointments') a WHERE a->>'leadId' IN(lead_a::text,lead_b::text)), 'Closed lead is not an upcoming appointment';
 payload:=fn_submit_activity(actor,call_key,'Reschedule',jsonb_build_array(jsonb_build_object('leadId',lead_a,'activityResultId',pending_key,'nextActionDate',today+4)),ARRAY[]::text[],NULL,NULL,NULL,today,now()+interval '1 second');
 calendar:=fn_personal_calendar(actor,today,today+7);
 ASSERT (SELECT count(*)=1 AND min(a->>'date')=(today+4)::text FROM jsonb_array_elements(calendar->'appointments') a WHERE a->>'leadId'=lead_a::text), 'Latest next date replaces old appointment';
 rates:=fn_lead_rates(ARRAY[lead_a,lead_b],today);
 ASSERT (rates#>>'{successRate,percent}')::numeric=50 AND (rates#>>'{followUpRate,percent}')::numeric=100, 'Rates have distinct numerators';
 UPDATE leads SET expired_date=today-1 WHERE id=lead_b;
 rates:=fn_lead_rates(ARRAY[lead_a,lead_b],today);
 ASSERT (rates#>>'{successRate,total}')::int=2 AND (rates#>>'{followUpRate,total}')::int=1, 'Success includes expired leads, follow-up excludes them';
 payload:=fn_submit_activity(actor,call_key,'Clear next date',jsonb_build_array(jsonb_build_object('leadId',lead_a,'activityResultId',pending_key)),ARRAY[]::text[],NULL,NULL,NULL,today,now()+interval '2 seconds');
 ASSERT NOT EXISTS(SELECT 1 FROM jsonb_array_elements(fn_personal_calendar(actor,today,today+7)->'appointments') a WHERE a->>'leadId'=lead_a::text), 'Clearing latest date clears active appointment';
 RAISE NOTICE 'PASS: effective days, overlap, approval states, official holidays, coverage, calendar privacy, rescheduling and rates';
END $$;
ROLLBACK;
