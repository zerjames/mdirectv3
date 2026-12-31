CREATE OR REPLACE FUNCTION fn_personal_calendar(p_actor uuid,p_start date,p_end date)
RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT jsonb_build_object(
  'startDate',p_start,'endDate',p_end,'coverage',fn_calendar_coverage(p_start,p_end),
  'effectiveDays',fn_count_user_working_days(p_actor,p_start,p_end),
  'holidays',coalesce((SELECT jsonb_agg(jsonb_build_object('date',holiday_date,'kind',kind,'name',name) ORDER BY holiday_date,kind)
    FROM calendar_holidays WHERE holiday_date BETWEEN p_start AND p_end),'[]'::jsonb),
  'leaves',coalesce((SELECT jsonb_agg(jsonb_build_object('leaveRequestId',lr.id,'startDate',lr.start_date,'endDate',lr.end_date,
    'name',lt.name,'statusCode',ls.code,'reason',lr.reason) ORDER BY lr.start_date)
    FROM leave_requests lr JOIN leave_types lt ON lt.id=lr.leave_type_id JOIN leave_statuses ls ON ls.id=lr.status_id
    WHERE lr.applicant_user_id=p_actor AND lr.start_date<=p_end AND lr.end_date>=p_start AND ls.code IN ('APPROVED','PENDING')),'[]'::jsonb),
  'appointments',coalesce((SELECT jsonb_agg(jsonb_build_object('leadId',l.id,'customerId',c.id,'clientName',c.name,
    'referenceNo',c.reference_no,'product',p.name,'date',latest.next_action_date,'remarks',latest.remarks,
    'completed',sc.code IN ('CLOSED_WON','CLOSED_LOST','CLOSED_BY_SYSTEM')) ORDER BY latest.next_action_date,c.name,l.id)
    FROM leads l JOIN customers c ON c.id=l.customer_id JOIN products p ON p.id=l.product_id
    JOIN statuses st ON st.id=l.current_status_id JOIN status_classes sc ON sc.id=st.status_class_id
    JOIN LATERAL (
     SELECT la.next_action_date,la.remarks FROM lead_activities la JOIN activities a ON a.id=la.activity_id
     WHERE la.lead_id=l.id ORDER BY a.occurred_at DESC,a.created_at DESC,a.id DESC LIMIT 1
    ) latest ON true
    WHERE l.assigned_to_user_id=p_actor AND latest.next_action_date BETWEEN p_start AND p_end
     AND (sc.code IN ('OPEN','PENDING') OR latest.next_action_date<=(now() AT TIME ZONE 'Asia/Jakarta')::date)),'[]'::jsonb)
 )
$$;
