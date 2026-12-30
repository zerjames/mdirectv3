CREATE OR REPLACE FUNCTION fn_closed_result_class(p_class text, p_outcome text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
 SELECT CASE WHEN upper(p_class) = 'CLOSED' THEN
  CASE upper(p_outcome) WHEN 'WON' THEN 'WON' WHEN 'LOST' THEN 'LOST' WHEN 'SYSTEM' THEN 'LOST' ELSE 'NEUTRAL' END
 END
$$;

CREATE OR REPLACE FUNCTION fn_lead_rates(p_ids uuid[],p_date date)
RETURNS jsonb LANGUAGE sql STABLE AS $$
 WITH snapshot AS (
  SELECT l.id,(l.expired_date IS NULL OR l.expired_date>=p_date) eligible,
   coalesce(history.class,'OPEN') class,history.outcome
  FROM leads l LEFT JOIN LATERAL (
   SELECT sc.code class,st.outcome_type outcome FROM (
    SELECT la.status_id,a.occurred_at,a.created_at,a.id FROM lead_activities la
     JOIN activities a ON a.id=la.activity_id WHERE la.lead_id=l.id
    UNION ALL
    SELECT e.new_status_id,e.occurred_at,e.created_at,e.id FROM lead_events e
     WHERE e.lead_id=l.id AND e.new_status_id IS NOT NULL
   ) events JOIN statuses st ON st.id=events.status_id JOIN status_classes sc ON sc.id=st.status_class_id
   WHERE events.occurred_at<((p_date+1)::timestamp AT TIME ZONE 'Asia/Jakarta')
   ORDER BY events.occurred_at DESC,events.created_at DESC,events.id DESC LIMIT 1
  ) history ON true
  WHERE l.id=ANY(p_ids) AND l.created_at<((p_date+1)::timestamp AT TIME ZONE 'Asia/Jakarta')
 ), counts AS (
  SELECT count(*)::int total,count(*) FILTER(WHERE fn_closed_result_class(class,outcome)='WON')::int won,
   count(*) FILTER(WHERE eligible)::int eligible,
   count(*) FILTER(WHERE eligible AND class='OPEN')::int open,
   count(*) FILTER(WHERE eligible AND class='PENDING')::int pending,
   count(*) FILTER(WHERE eligible AND class='CLOSED')::int closed FROM snapshot
 ) SELECT jsonb_build_object('date',p_date,
  'followUpRate',jsonb_build_object('date',p_date,'total',eligible,'open',open,'pending',pending,'closed',closed,'percent',round(100.0*(pending+closed)/nullif(eligible,0),1)),
  'successRate',jsonb_build_object('date',p_date,'total',total,'won',won,'percent',round(100.0*won/nullif(total,0),1))) FROM counts
$$;

CREATE OR REPLACE FUNCTION fn_lead_followup_rate(p_ids uuid[],p_date date)
RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT fn_lead_rates(p_ids,p_date)->'followUpRate'
$$;
