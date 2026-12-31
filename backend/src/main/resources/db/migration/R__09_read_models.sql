SET search_path = public;

CREATE OR REPLACE VIEW v_lead_activity_details AS
SELECT a.id AS lead_activity_id, la.lead_id, u.sales_account AS actor_nik, u.full_name AS actor_name,
       at.code AS activity_type_code, at.name AS activity_type, st.code AS status_code,
       st.name AS activity_result,
       CASE WHEN sc.code IN ('CLOSED_WON','CLOSED_LOST','CLOSED_BY_SYSTEM') THEN 'Closed' WHEN sc.code='PENDING' THEN 'Pending' ELSE 'Open' END AS status_after,
       sc.code AS status_class_code, la.next_action_date, COALESCE(la.remarks,a.description) AS remarks,
       a.photo_keys, a.location_address AS visit_location, a.latitude::double precision AS visit_lat,
       a.longitude::double precision AS visit_lng, a.occurred_at, a.created_at, a.performed_by
FROM lead_activities la JOIN activities a ON a.id=la.activity_id
JOIN activity_types at ON at.id=a.activity_type_id JOIN statuses st ON st.id=la.status_id
JOIN status_classes sc ON sc.id=st.status_class_id JOIN users u ON u.id=a.performed_by;

CREATE OR REPLACE VIEW v_activity_enriched AS
SELECT a.id,a.performed_by,a.activity_type_id,at.code AS activity_type_code,at.name AS activity_type_name,
       at.kpi_channel,a.description,a.occurred_at,a.created_at,a.location_address,a.latitude,a.longitude,a.photo_keys,
       (a.occurred_at AT TIME ZONE 'Asia/Jakarta')::date AS business_date
FROM activities a JOIN activity_types at ON at.id=a.activity_type_id;

CREATE OR REPLACE VIEW v_lead_event_details AS
SELECT e.id AS event_id, e.lead_id, et.code AS event_type_code, et.name AS event_type_name,
       u.sales_account AS actor_nik, COALESCE(u.full_name,'System') AS actor_name,
       prev_u.full_name AS previous_owner_name, prev_u.sales_account AS previous_owner_sales_account,
       new_u.full_name AS new_owner_name, new_u.sales_account AS new_owner_sales_account,
       st.name AS new_status_name,
       CASE WHEN sc.code IN ('CLOSED_WON','CLOSED_LOST','CLOSED_BY_SYSTEM') THEN 'Closed' WHEN sc.code='PENDING' THEN 'Pending' ELSE 'Open' END AS status_after,
       e.remarks, e.occurred_at, e.created_at
FROM lead_events e JOIN lead_event_types et ON et.id=e.event_type_id
LEFT JOIN users u ON u.id=e.actor_user_id LEFT JOIN users prev_u ON prev_u.id=e.previous_owner_id
LEFT JOIN users new_u ON new_u.id=e.new_owner_id LEFT JOIN statuses st ON st.id=e.new_status_id
LEFT JOIN status_classes sc ON sc.id=st.status_class_id;

CREATE OR REPLACE VIEW v_lead_comment_details AS
SELECT lc.id AS lead_comment_id, lc.lead_id, u.sales_account AS author_nik, u.full_name AS author_name,
       COALESCE((SELECT p.name FROM user_assignments ua JOIN positions p ON p.id=ua.position_id
                 WHERE ua.user_id=u.id AND ua.valid_from<=CURRENT_TIMESTAMP
                   AND (ua.valid_until IS NULL OR ua.valid_until>CURRENT_TIMESTAMP)
                 ORDER BY ua.is_primary DESC,ua.valid_from DESC LIMIT 1),'Staff') AS author_role,
       lc.body AS comment_text, lc.created_at
FROM lead_comments lc JOIN users u ON u.id=lc.author_user_id;

CREATE OR REPLACE VIEW v_active_user_assignments AS
SELECT ua.user_id,ua.id AS assignment_id,ua.position_id,ua.is_primary,ua.valid_from,p.organization_unit_id,
       p.reports_to_position_id,p.code AS position_code,p.name AS position_name,
       ou.code AS unit_code,ou.name AS unit_name,ou.region,ou.work_start_time,ou.cutoff_time,ou.timezone,
       sup_u.id AS supervisor_user_id,sup_u.sales_account AS supervisor_sales_account,
       sup_u.full_name AS supervisor_name,sup_p.name AS supervisor_position_name
FROM user_assignments ua JOIN users u ON u.id=ua.user_id AND u.is_active
JOIN positions p ON p.id=ua.position_id AND p.is_active
JOIN organization_units ou ON ou.id=p.organization_unit_id AND ou.is_active
LEFT JOIN positions sup_p ON sup_p.id=p.reports_to_position_id AND sup_p.is_active
LEFT JOIN LATERAL (SELECT a.user_id FROM user_assignments a WHERE a.position_id=sup_p.id
                   AND a.valid_from<=CURRENT_TIMESTAMP AND (a.valid_until IS NULL OR a.valid_until>CURRENT_TIMESTAMP)
                   ORDER BY a.is_primary DESC,a.valid_from DESC,a.id LIMIT 1) sup_a ON TRUE
LEFT JOIN users sup_u ON sup_u.id=sup_a.user_id AND sup_u.is_active
WHERE ua.valid_from<=CURRENT_TIMESTAMP AND (ua.valid_until IS NULL OR ua.valid_until>CURRENT_TIMESTAMP);

CREATE OR REPLACE VIEW v_org_position_closure AS
WITH RECURSIVE closure(ancestor_position_id,descendant_position_id,path) AS (
  SELECT p.id,p.id,ARRAY[p.id] FROM positions p WHERE p.is_active
  UNION ALL
  SELECT c.ancestor_position_id,p.id,c.path||p.id FROM closure c JOIN positions p ON p.reports_to_position_id=c.descendant_position_id AND p.is_active
  WHERE NOT p.id=ANY(c.path)
)
SELECT DISTINCT ancestor_position_id,descendant_position_id FROM closure;

CREATE OR REPLACE VIEW v_org_unit_closure AS
WITH RECURSIVE closure(ancestor_unit_id,descendant_unit_id,path) AS (
  SELECT ou.id,ou.id,ARRAY[ou.id] FROM organization_units ou WHERE ou.is_active
  UNION ALL
  SELECT c.ancestor_unit_id,ou.id,c.path||ou.id FROM closure c JOIN organization_units ou ON ou.parent_unit_id=c.descendant_unit_id AND ou.is_active
  WHERE NOT ou.id=ANY(c.path)
)
SELECT DISTINCT ancestor_unit_id,descendant_unit_id FROM closure;

CREATE OR REPLACE VIEW v_user_scoped_units AS
SELECT DISTINCT s.user_id AS scope_user_id,c.descendant_unit_id AS unit_id
FROM user_monitoring_scopes s JOIN v_org_unit_closure c ON c.ancestor_unit_id=s.organization_unit_id;

CREATE OR REPLACE VIEW v_active_org_units AS
SELECT id,code,name,region,work_start_time,cutoff_time,timezone,parent_unit_id
FROM organization_units WHERE is_active;

CREATE OR REPLACE VIEW v_auth_user_accounts AS
SELECT id,username,sales_account,full_name,password_hash,avatar_object_key,is_active FROM users;

CREATE OR REPLACE VIEW v_user_roles AS
SELECT ur.user_id,r.code FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE r.is_active;

CREATE OR REPLACE VIEW v_user_targets AS
SELECT ut.user_id,t.id AS target_id,t.name,t.target_value,t.description
FROM user_targets ut JOIN targets t ON t.id=ut.target_id WHERE t.is_active AND t.target_value IS NOT NULL;

CREATE OR REPLACE VIEW v_user_unread_counts AS
SELECT user_id,count(*)::integer AS unread_count FROM content_deliveries WHERE NOT is_read GROUP BY user_id;

CREATE OR REPLACE VIEW v_user_active_lead_counts AS
SELECT l.assigned_to_user_id AS user_id,count(*)::integer AS active_lead_count
FROM leads l JOIN statuses s ON s.id=l.current_status_id JOIN status_classes sc ON sc.id=s.status_class_id
WHERE sc.code IN ('OPEN','PENDING') GROUP BY l.assigned_to_user_id;

CREATE OR REPLACE VIEW v_org_supervisor_users AS
SELECT DISTINCT a.user_id FROM v_active_user_assignments a JOIN positions child
ON child.reports_to_position_id=a.position_id AND child.is_active;

CREATE OR REPLACE VIEW v_user_upline_chain AS
WITH RECURSIVE roots AS (
  SELECT DISTINCT ON (a.user_id) a.user_id AS root_user_id,a.reports_to_position_id AS next_position_id,
         ARRAY[a.position_id] AS visited
  FROM v_active_user_assignments a ORDER BY a.user_id,a.is_primary DESC,a.valid_from DESC,a.assignment_id
), chain AS (
  SELECT r.root_user_id,1 AS level,p.id AS position_id,p.name AS position_name,p.reports_to_position_id AS next_position_id,
         ou.name AS unit_name,ou.region,ARRAY[p.id] AS visited
  FROM roots r JOIN positions p ON p.id=r.next_position_id AND p.is_active
  JOIN v_active_org_units ou ON ou.id=p.organization_unit_id
  UNION ALL
  SELECT c.root_user_id,c.level+1,p.id,p.name,p.reports_to_position_id,ou.name,ou.region,c.visited||p.id
  FROM chain c JOIN positions p ON p.id=c.next_position_id AND p.is_active
  JOIN v_active_org_units ou ON ou.id=p.organization_unit_id
  WHERE c.level<10 AND NOT p.id=ANY(c.visited)
)
SELECT c.root_user_id,c.level,occ.user_id,occ.sales_account,occ.full_name,c.position_name,c.unit_name,c.region
FROM chain c LEFT JOIN LATERAL (
  SELECT a.user_id,u.sales_account,u.full_name FROM v_active_user_assignments a JOIN users u ON u.id=a.user_id
  WHERE a.position_id=c.position_id ORDER BY a.is_primary DESC,a.assignment_id LIMIT 1
) occ ON TRUE;

CREATE OR REPLACE VIEW v_master_lookup AS
SELECT 'CUSTOMER_CATEGORY'::text AS entity_code,id,code,name,is_active FROM customer_categories UNION ALL
SELECT 'SEGMENT',id,code,name,is_active FROM segments UNION ALL SELECT 'PRODUCT',id,code,name,is_active FROM products UNION ALL
SELECT 'PRODUCT_GROUP',id,code,name,is_active FROM product_groups UNION ALL
SELECT 'LEAD_TYPE',id,code,name,is_active FROM lead_types UNION ALL SELECT 'LEAD_CHANNEL',id,code,name,is_active FROM lead_channels UNION ALL
SELECT 'LEAD_SOURCE',id,code,name,is_active FROM source_lead UNION ALL SELECT 'STATUS',id,code,name,is_active FROM statuses UNION ALL
SELECT 'ACTIVITY_TYPE',id,code,name,is_active FROM activity_types UNION ALL SELECT 'EVENT_TYPE',id,code,name,is_active FROM lead_event_types UNION ALL
SELECT 'WORK_MODE',id,code,name,is_active FROM work_modes UNION ALL SELECT 'LEAVE_TYPE',id,code,name,is_active FROM leave_types UNION ALL
SELECT 'LEAVE_STATUS',id,code,name,is_active FROM leave_statuses;

CREATE OR REPLACE VIEW v_product_metadata AS
SELECT p.id, p.code, p.name, p.product_group_id, pg.code AS product_group_code, pg.name AS product_group_name, p.is_active
FROM products p LEFT JOIN product_groups pg ON pg.id = p.product_group_id;

CREATE OR REPLACE VIEW v_activity_type_metadata AS
SELECT id,code,name,requires_geotag,kpi_channel,is_active FROM activity_types;

CREATE OR REPLACE VIEW v_selectable_status_metadata AS
SELECT s.id,s.code,s.name,sc.code AS status_class_code,
       sc.name::text AS status_title,
       s.is_active AND sc.is_active AND s.is_selectable_result AS is_active
FROM statuses s JOIN status_classes sc ON sc.id=s.status_class_id;

CREATE OR REPLACE VIEW v_calendar_holidays AS
SELECT holiday_date,kind,name,source_url FROM calendar_holidays;

CREATE OR REPLACE VIEW v_calendar_coverage_years AS SELECT year,source_url,verified_at FROM holiday_calendar_years;

CREATE OR REPLACE VIEW v_calendar_appointments AS
SELECT l.id AS lead_id,l.assigned_to_user_id,c.id AS customer_id,c.name AS client_name,c.reference_no,
       p.name AS product,latest.next_action_date,latest.remarks,(sc.code IN ('CLOSED_WON','CLOSED_LOST','CLOSED_BY_SYSTEM')) AS completed,
       c.avatar_object_key AS customer_avatar_object_key
FROM leads l JOIN customers c ON c.id=l.customer_id JOIN products p ON p.id=l.product_id
JOIN statuses st ON st.id=l.current_status_id JOIN status_classes sc ON sc.id=st.status_class_id
JOIN LATERAL (SELECT la.next_action_date,la.remarks FROM lead_activities la JOIN activities a ON a.id=la.activity_id
              WHERE la.lead_id=l.id ORDER BY a.occurred_at DESC,a.created_at DESC,a.id DESC LIMIT 1) latest ON TRUE;

CREATE OR REPLACE VIEW v_attendance_enriched AS
SELECT a.id AS attendance_id,a.user_id,a.business_date,a.work_mode_id,wm.code AS work_mode_code,
       wm.name AS work_mode_name,a.leave_request_id,a.created_at AS checked_in_at,a.updated_at,
       a.latitude::double precision AS latitude,a.longitude::double precision AS longitude,a.location_name
FROM attendance a JOIN work_modes wm ON wm.id=a.work_mode_id;

CREATE OR REPLACE VIEW v_referenced_media_keys AS
SELECT unnest(photo_keys) AS object_key FROM activities
UNION ALL SELECT unnest(attachment_keys) FROM leave_requests
UNION ALL SELECT avatar_object_key FROM users WHERE avatar_object_key IS NOT NULL
UNION ALL SELECT avatar_object_key FROM customers WHERE avatar_object_key IS NOT NULL
UNION ALL SELECT unnest(media_keys) FROM content_items;

CREATE OR REPLACE VIEW v_delivered_media AS
SELECT d.user_id,c.id AS content_id,c.media_keys
FROM content_deliveries d JOIN content_items c ON c.id=d.content_item_id
WHERE c.is_active AND c.published_at <= now();
