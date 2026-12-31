-- Run against a seeded local database with an active assigned RM. All fixtures roll back.
\set ON_ERROR_STOP on
BEGIN;
DO $$
DECLARE
 actor uuid; other_actor uuid; ids uuid[] := '{}'; i int; p text; seg text; cat text;
 call_type text; visit_type text; pending_id text; won_id text; system_id uuid; lost_id uuid;
 results jsonb; payload jsonb; board jsonb; rate jsonb; activity_id uuid; before_count int;
 d date := (now() AT TIME ZONE 'Asia/Jakarta')::date;
BEGIN
 SELECT u.id INTO actor FROM users u WHERE u.is_active AND fn_user_ui_role(u.id)='RM'
 AND EXISTS(SELECT 1 FROM user_assignments a WHERE a.user_id=u.id AND a.is_primary AND a.valid_from<=now() AND (a.valid_until IS NULL OR a.valid_until>now())) LIMIT 1;
 ASSERT actor IS NOT NULL, 'An active assigned RM is required';
 SELECT id INTO other_actor FROM users WHERE id<>actor AND is_active LIMIT 1;
 SELECT id::text INTO p FROM products WHERE is_active LIMIT 1;
 SELECT id::text INTO seg FROM segments WHERE is_active LIMIT 1;
 SELECT id::text INTO cat FROM customer_categories WHERE is_active LIMIT 1;
 SELECT id::text INTO call_type FROM activity_types WHERE is_active AND NOT requires_geotag LIMIT 1;
 SELECT id::text INTO visit_type FROM activity_types WHERE is_active AND requires_geotag LIMIT 1;
 SELECT s.id::text INTO pending_id FROM statuses s JOIN status_classes sc ON sc.id=s.status_class_id WHERE s.is_active AND s.is_selectable_result AND sc.code='PENDING' LIMIT 1;
 SELECT s.id::text INTO won_id FROM statuses s JOIN status_classes sc ON sc.id=s.status_class_id WHERE s.is_active AND s.is_selectable_result AND sc.code='CLOSED_WON' LIMIT 1;
 ASSERT pending_id IS NOT NULL AND won_id IS NOT NULL AND call_type IS NOT NULL AND visit_type IS NOT NULL, 'Seeded activity masters required';
 FOR i IN 1..10 LOOP
  ids := array_append(ids,fn_create_own_lead_with_channel(actor,'SMOKE-'||gen_random_uuid(),'Smoke Customer '||i,cat,seg,p,'OWN_LEAD','IDR',100,NULL,d,now(),NULL));
 END LOOP;
 UPDATE leads SET created_at=now()-interval '1 day' WHERE id=ANY(ids);
 UPDATE lead_events SET occurred_at=now()-interval '1 day',created_at=now()-interval '1 day' WHERE lead_id=ANY(ids);
 ASSERT (SELECT bool_and(channel_id='baf00000-0000-4000-8000-000000000002'::uuid AND source_lead_id=(SELECT id FROM source_lead WHERE code='own_lead')) FROM leads WHERE id=ANY(ids)), 'Default channel and automatic own source';
 SELECT count(*) INTO before_count FROM activities;
 results := jsonb_build_array(
  jsonb_build_object('leadId',ids[1],'activityResultId',pending_id,'remarks','First'),
  jsonb_build_object('leadId',ids[2],'activityResultId',pending_id),
  jsonb_build_object('leadId',ids[3],'activityResultId',pending_id,'nextActionDate',(d+2)::text),
  jsonb_build_object('leadId',ids[4],'activityResultId',won_id));
 payload := fn_submit_activity(actor,call_type,'Shared description',results,ARRAY['smoke/shared.jpg'],NULL,NULL,NULL,d,now());
 activity_id := (payload->>'activityId')::uuid;
 ASSERT (SELECT count(*)=before_count+1 FROM activities), 'Exactly one activity per batch';
 ASSERT (SELECT count(*)=4 FROM lead_activities la WHERE la.activity_id=(payload->>'activityId')::uuid), 'Shared activity ID';
 ASSERT (SELECT description='Shared description' FROM activities WHERE id=(payload->>'activityId')::uuid), 'Common description';
 rate := fn_lead_followup_rate(ids,d);
 ASSERT (rate->>'percent')::numeric=40 AND (rate->>'open')::int=6 AND (rate->>'pending')::int=3 AND (rate->>'closed')::int=1, '6 Open + 3 Pending + 1 Closed = 40%';
 ASSERT (fn_lead_followup_rate(ids,d-1)->>'percent')::numeric=0, 'Historical status must use events';
 board := fn_leads_board(actor,p_status=>'OPEN',p_quick_filter=>'priority',p_search=>'Smoke Customer');
 ASSERT (board->'summary'->'followUpRate'->>'percent')::numeric=40, 'Status and quick filters must not shrink rate cohort';
 board := fn_leads_board(actor,p_date_preset=>'custom',p_start_date=>d-1,p_end_date=>d-1,p_search=>'Smoke Customer');
 ASSERT (board->'summary'->'followUpRate'->>'percent')::numeric=0, 'Board historical rate';
 ASSERT (board->>'asOfDate')::date=d-1 AND (board->'columns'->'Pending'->>'followedUpCount')::int=0, 'Daily progress follows end date';

 board := fn_leads_board(actor,p_group_by=>'channel',p_search=>'Smoke Customer');
 ASSERT board->'columns'->'Pending'->>'followedUpCount' IS NOT NULL, 'Column progress';
 ASSERT (board->'columns'->'Pending'->'groups'->0->>'followedUpCount')::int>=3, 'Group progress';
 ASSERT (board->>'asOfDate')::date=d, 'Selected-day progress date';
 UPDATE leads SET current_status_id=pending_id::uuid WHERE id=ids[8];
 board := fn_leads_board(actor,p_sort=>'date-desc',p_search=>'Smoke Customer');
 ASSERT board->'columns'->'Pending'->'items'->0->>'leadId'=ids[8]::text, 'Unfollowed lead must precede followed-up leads under every sort';

 -- A closed lead invalidates the entire selection; no activity or partial status changes.
 BEGIN
  PERFORM fn_submit_activity(actor,call_type,NULL,jsonb_build_array(jsonb_build_object('leadId',ids[5],'activityResultId',pending_id),jsonb_build_object('leadId',ids[4],'activityResultId',pending_id)),ARRAY[]::text[],NULL,NULL,NULL,d,now());
  RAISE EXCEPTION 'Expected closed lead rejection';
 EXCEPTION WHEN SQLSTATE 'P0409' THEN NULL; END;
 ASSERT (SELECT count(*)=before_count+1 FROM activities), 'No partial batch';
 BEGIN
  PERFORM fn_validate_activity_batch(actor,call_type,jsonb_build_array(results->0,results->0),NULL,NULL,d);
  RAISE EXCEPTION 'Expected duplicate rejection';
 EXCEPTION WHEN SQLSTATE 'P0400' THEN NULL; END;
 IF other_actor IS NOT NULL THEN
  BEGIN
   PERFORM fn_validate_activity_batch(other_actor,call_type,jsonb_build_array(results->1),NULL,NULL,d);
   RAISE EXCEPTION 'Expected ownership rejection';
  EXCEPTION WHEN SQLSTATE 'P0403' THEN NULL; END;
 END IF;
 BEGIN
  PERFORM fn_validate_activity_batch(actor,visit_type,jsonb_build_array(results->1),NULL,NULL,d);
  RAISE EXCEPTION 'Expected GPS rejection';
 EXCEPTION WHEN SQLSTATE 'P0400' THEN NULL; END;
 BEGIN
  PERFORM fn_checkin_attendance(actor,'WFO',d+10,NULL,NULL,'Manual address');
  RAISE EXCEPTION 'Expected attendance GPS rejection';
 EXCEPTION WHEN SQLSTATE 'P0400' THEN NULL; END;
 PERFORM fn_checkin_attendance(actor,'WFO',d+10,-6.2,106.8,'First GPS');
 PERFORM fn_checkin_attendance(actor,'WFO',d+10,-7.0,107.0,'Retry GPS');
 ASSERT (SELECT latitude=-6.2 AND location_name='First GPS' FROM attendance WHERE user_id=actor AND business_date=d+10), 'Retry preserves first location';
 BEGIN
  PERFORM fn_checkin_attendance(actor,'WFH',d+10,-6.2,106.8,'GPS');
  RAISE EXCEPTION 'Expected mode lock';
 EXCEPTION WHEN SQLSTATE 'P0409' THEN NULL; END;

 SELECT id INTO system_id FROM statuses WHERE code='CLOSED_BY_SYSTEM';
 SELECT s.id INTO lost_id FROM statuses s JOIN status_classes sc ON sc.id=s.status_class_id WHERE sc.code='CLOSED_LOST' AND s.is_active LIMIT 1;
 ASSERT lost_id IS NOT NULL, 'Lost master required';
 UPDATE leads SET current_status_id=system_id,closed_at=now() WHERE id=ids[5];
 UPDATE leads SET current_status_id=lost_id,closed_at=now() WHERE id=ids[6];
 UPDATE lead_events SET new_status_id=system_id WHERE lead_id=ids[5] AND new_status_id IS NOT NULL;
 UPDATE lead_events SET new_status_id=lost_id WHERE lead_id=ids[6] AND new_status_id IS NOT NULL;
 rate := fn_lead_followup_rate(ids,d);
 ASSERT (rate->>'closed')::int=2 AND (rate->>'total')::int=10, 'Won and Lost count, System only in denominator';
 payload := fn_dashboard_summary(actor);
 ASSERT (payload->'pipelineDonut'->>'closedLostCount')::int>=1 AND (payload->'pipelineDonut'->>'closedBySystemCount')::int>=1, 'Dashboard separates Lost and System';
 ASSERT (SELECT sum((x->>'count')::int)=(payload->'pipelineDonut'->>'totalLeads')::int FROM jsonb_array_elements(payload->'pipelineDonut'->'segments') x), 'Donut segments must not double-count system';
 PERFORM fn_team_monitoring(actor);
 PERFORM fn_visit_map(actor);
 UPDATE leads SET expired_date=d-1 WHERE id=ids[10];
 ASSERT (fn_lead_followup_rate(ids,d)->>'total')::int=9, 'Expired leads excluded from rate';
 ASSERT fn_lead_followup_rate('{}',d)->>'percent' IS NULL, 'Empty denominator';
 RAISE NOTICE 'PASS: batch atomicity, ownership, GPS, history, progress, classification and attendance locking';
END $$;
ROLLBACK;
