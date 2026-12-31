package com.muamalat.mdirect.repository.team;

import static com.muamalat.mdirect.repository.JdbcRows.*;

import com.muamalat.mdirect.model.organization.AccessScope;
import com.muamalat.mdirect.model.team.*;
import com.muamalat.mdirect.repository.lead.LeadScopeSql;
import java.sql.Types;
import java.time.*;
import java.util.*;
import org.springframework.jdbc.core.namedparam.*;
import org.springframework.stereotype.Repository;

@Repository
public class TeamRepository {
  private final NamedParameterJdbcTemplate jdbc;

  public TeamRepository(NamedParameterJdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  public Map<UUID, LeadCounts> counts(AccessScope scope,Set<UUID> members,LocalDate today,LocalDate start,LocalDate end) {
    if(members.isEmpty())return Map.of();
    var params=LeadScopeSql.parameters(scope).addValue("members",members).addValue("today",today).addValue("startDate",start).addValue("endDate",end);
    var rows=jdbc.query("""
SELECT l.assigned_to_user_id AS user_id,
 COUNT(*) FILTER(WHERE l.status_class_code IN ('OPEN','PENDING') AND EXISTS(SELECT 1 FROM v_lead_activity_details la WHERE la.lead_id=l.lead_id AND (la.occurred_at AT TIME ZONE 'Asia/Jakarta')::date=:today))::int AS actioned,
 COUNT(*)::int AS total_leads,COUNT(*) FILTER(WHERE l.status_class_code IN ('OPEN','PENDING'))::int AS active,
 COUNT(*) FILTER(WHERE l.status_class_code IN ('CLOSED_WON','CLOSED_LOST','CLOSED_BY_SYSTEM'))::int AS closed,
 COUNT(*) FILTER(WHERE l.status_class_code = 'CLOSED_WON')::int AS closed_won,
 COUNT(*) FILTER(WHERE l.status_class_code IN ('OPEN','PENDING') AND l.due_date<:today)::int AS overdue
FROM v_leads_enriched l WHERE l.assigned_to_user_id IN (:members) AND %s
 AND ((l.status_class_code IN ('OPEN','PENDING') AND (l.created_at AT TIME ZONE 'Asia/Jakarta')::date<=:endDate)
 OR (l.status_class_code IN ('CLOSED_WON','CLOSED_LOST','CLOSED_BY_SYSTEM') AND (COALESCE(l.closed_at,l.updated_at,l.created_at) AT TIME ZONE 'Asia/Jakarta')::date BETWEEN :startDate AND :endDate))
GROUP BY l.assigned_to_user_id
""".formatted(LeadScopeSql.condition(scope)),params,(r,n)->new LeadCounts(uuid(r,"user_id"),r.getInt("actioned"),r.getInt("total_leads"),r.getInt("active"),r.getInt("closed"),r.getInt("closed_won"),r.getInt("overdue")));
    var result=new HashMap<UUID,LeadCounts>();rows.forEach(row->result.put(row.userId(),row));return result;
  }

  public List<UserActivityCount> activityCountsByUser(Set<UUID> users,LocalDate start,LocalDate end) {
    if(users.isEmpty())return List.of();
    return jdbc.query("SELECT performed_by AS user_id,activity_type_code AS code,activity_type_name AS name,COUNT(DISTINCT id)::int AS count FROM v_activity_enriched WHERE performed_by IN (:users) AND occurred_at>=:start AND occurred_at<:end GROUP BY performed_by,activity_type_code,activity_type_name",bounds(users,start,end),(r,n)->new UserActivityCount(uuid(r,"user_id"),r.getString("code"),r.getString("name"),r.getInt("count")));
  }

  public int workingDays(LocalDate start, LocalDate end) {
    Integer days =
        jdbc.queryForObject(
            "SELECT fn_count_working_days(CAST(:startDate AS date), CAST(:endDate AS date))",
            new MapSqlParameterSource("startDate", start).addValue("endDate", end),
            Integer.class);
    return days == null ? 0 : days;
  }

  public Map<UUID,Integer> workingDaysByUser(Set<UUID> users,LocalDate start,LocalDate end) {
    if(users.isEmpty())return Map.of();var result=new HashMap<UUID,Integer>();
    jdbc.query("SELECT id AS user_id,fn_count_user_working_days(id,CAST(:startDate AS date),CAST(:endDate AS date)) AS working_days FROM v_auth_user_accounts WHERE id IN (:users)",new MapSqlParameterSource("users",users).addValue("startDate",start).addValue("endDate",end),(r,n)->{result.put(uuid(r,"user_id"),r.getInt("working_days"));return null;});return result;
  }

  public Map<UUID,Integer> cutiDaysByUser(Set<UUID> users,LocalDate start,LocalDate end) {
    if(users.isEmpty())return Map.of();var result=new HashMap<UUID,Integer>();
    jdbc.query("""
SELECT user_id,COUNT(DISTINCT leave_day)::int AS days FROM (
 SELECT a.user_id,a.business_date AS leave_day FROM v_attendance_enriched a WHERE a.user_id IN (:users) AND a.work_mode_code='CUTI' AND a.business_date BETWEEN :startDate AND :endDate AND fn_is_business_day(a.business_date)
 UNION SELECT lr.applicant_user_id,d::date FROM v_leave_requests_enriched lr CROSS JOIN LATERAL generate_series(GREATEST(lr.start_date,CAST(:startDate AS date)),LEAST(lr.end_date,CAST(:endDate AS date)),interval '1 day') d
 WHERE lr.applicant_user_id IN (:users) AND lr.status_code='APPROVED' AND lr.start_date<=:endDate AND lr.end_date>=:startDate AND fn_is_business_day(d::date)
) days_off GROUP BY user_id
""",new MapSqlParameterSource("users",users).addValue("startDate",start).addValue("endDate",end),(r,n)->{result.put(uuid(r,"user_id"),r.getInt("days"));return null;});return result;
  }

  public Set<UUID> approvedLeaveUsersOnDate(Set<UUID> users,LocalDate date) {
    if(users.isEmpty())return Set.of();
    return new HashSet<>(jdbc.query("SELECT DISTINCT user_id FROM (SELECT user_id FROM v_attendance_enriched WHERE user_id IN (:users) AND work_mode_code='CUTI' AND business_date=:today UNION SELECT applicant_user_id FROM v_leave_requests_enriched WHERE applicant_user_id IN (:users) AND status_code='APPROVED' AND start_date<=:today AND end_date>=:today) away",new MapSqlParameterSource("users",users).addValue("today",date),(r,n)->uuid(r,"user_id")));
  }

  public List<TrendCount> trend(Set<UUID> users,LocalDate start,LocalDate end) {
    return jdbc.query("SELECT business_date AS day,activity_type_code AS code,activity_type_name AS name,COUNT(DISTINCT id)::int AS count FROM v_activity_enriched WHERE performed_by IN (:users) AND occurred_at>=:start AND occurred_at<:end GROUP BY business_date,activity_type_code,activity_type_name",bounds(users,start,end),(r,n)->new TrendCount(date(r,"day"),r.getString("code"),r.getString("name"),r.getInt("count")));
  }

  public int cutiDays(Set<UUID> users,LocalDate start,LocalDate end) {
    Integer count=jdbc.queryForObject("SELECT COUNT(DISTINCT user_id,business_date)::int FROM v_attendance_enriched WHERE user_id IN (:users) AND work_mode_code='CUTI' AND business_date BETWEEN :startDate AND :endDate AND fn_is_business_day(business_date)",new MapSqlParameterSource("users",users).addValue("startDate",start).addValue("endDate",end),Integer.class);return count==null?0:count;
  }

  public DailyCounts daily(Set<UUID> users,LocalDate today) {
    return jdbc.queryForObject("""
SELECT (SELECT COUNT(*) FROM v_leads_enriched l WHERE l.created_by IN (:users) AND l.created_at>=:start AND l.created_at<:end) AS created,
       (SELECT COUNT(DISTINCT a.id) FROM v_activity_enriched a WHERE a.performed_by IN (:users) AND a.occurred_at>=:start AND a.occurred_at<:end) AS activities,
       (SELECT COUNT(DISTINCT la.lead_id) FROM v_lead_activity_details la WHERE la.performed_by IN (:users) AND la.occurred_at>=:start AND la.occurred_at<:end) AS leads
""",bounds(users,today,today),(r,n)->new DailyCounts(r.getLong("created"),r.getLong("activities"),r.getLong("leads")));
  }

  private MapSqlParameterSource bounds(Set<UUID> users, LocalDate start, LocalDate end) {
    var zone = ZoneId.of("Asia/Jakarta");
    return new MapSqlParameterSource("users", users)
        .addValue("start", start.atStartOfDay(zone).toOffsetDateTime())
        .addValue("end", end.plusDays(1).atStartOfDay(zone).toOffsetDateTime());
  }

  public List<VisitView> visits(AccessScope scope,LocalDate start,LocalDate end) {
    var params=LeadScopeSql.parameters(scope);var query=new StringBuilder("""
SELECT visit_point_id AS "id",lead_id::text AS "leadId",client_name AS "clientName",rm_user_id::text AS "rmUserId",
 rm_sales_account AS "rmNik",rm_name AS "rmName",branch_id::text AS "branchId",branch_code AS "branchCode",branch_name AS "branchName",
 branch_region AS "branchRegion",bm_name AS "bmName",product,status,status_code AS "statusCode",status_name AS "statusName",
 closed_result AS "closedResult",amount,activity_type_code AS "activityTypeCode",activity_type AS "activityType",activity_result AS "activityResult",
 visit_location AS "visitLocation",lat,lng,visited_at AS "visitedAt",photo_keys AS "photoKeys"
FROM v_visit_points l WHERE lat IS NOT NULL AND lng IS NOT NULL AND status IN ('Pending','Closed') AND %s
""".formatted(LeadScopeSql.condition(scope)));
    if(start!=null){query.append(" AND visited_date>=:start");params.addValue("start",start);}if(end!=null){query.append(" AND visited_date<=:end");params.addValue("end",end);}query.append(" ORDER BY visited_at DESC,activity_id DESC,lead_id LIMIT 300");
    return jdbc.query(query.toString(),params,(r,n)->new VisitView(r.getString("id"),uuid(r,"leadId"),r.getString("clientName"),uuid(r,"rmUserId"),r.getString("rmNik"),r.getString("rmName"),uuid(r,"branchId"),r.getString("branchCode"),r.getString("branchName"),r.getString("branchRegion"),r.getString("bmName"),r.getString("product"),r.getString("status"),r.getString("statusCode"),r.getString("statusName"),r.getString("closedResult"),r.getBigDecimal("amount"),r.getString("activityTypeCode"),r.getString("activityType"),r.getString("activityResult"),r.getString("visitLocation"),decimal(r,"lat"),decimal(r,"lng"),instant(r,"visitedAt"),strings(r,"photoKeys")));
  }

  public String dashboardSummaryJson(
      UUID actor, LocalDate startDate, LocalDate endDate, LocalDate today) {
    var params =
        new MapSqlParameterSource()
            .addValue("actor", actor, Types.OTHER)
            .addValue("startDate", startDate, Types.DATE)
            .addValue("endDate", endDate, Types.DATE)
            .addValue("today", today, Types.DATE);
    return jdbc.queryForObject(
        "SELECT fn_dashboard_summary(:actor, :startDate, :endDate, :today)::text",
        params,
        String.class);
  }

  public String visitMapJson(
      UUID actor,
      LocalDate startDate,
      LocalDate endDate,
      UUID branchId,
      String rmNik,
      String status,
      LocalDate today) {
    var params =
        new MapSqlParameterSource()
            .addValue("actor", actor, Types.OTHER)
            .addValue("startDate", startDate, Types.DATE)
            .addValue("endDate", endDate, Types.DATE)
            .addValue("branchId", branchId, Types.OTHER)
            .addValue("rmNik", rmNik, Types.VARCHAR)
            .addValue("status", status, Types.VARCHAR)
            .addValue("today", today, Types.DATE);
    return jdbc.queryForObject(
        "SELECT fn_visit_map(:actor, :startDate, :endDate, :branchId, :rmNik, :status, :today)::text",
        params,
        String.class);
  }

  public String teamMonitoringJson(
      UUID actor,
      LocalDate startDate,
      LocalDate endDate,
      String status,
      UUID branchId,
      String search,
      UUID headUserId,
      LocalDate today) {
    var params =
        new MapSqlParameterSource()
            .addValue("actor", actor, Types.OTHER)
            .addValue("startDate", startDate, Types.DATE)
            .addValue("endDate", endDate, Types.DATE)
            .addValue("status", status, Types.VARCHAR)
            .addValue("branchId", branchId, Types.OTHER)
            .addValue("search", search, Types.VARCHAR)
            .addValue("headUserId", headUserId, Types.OTHER)
            .addValue("today", today, Types.DATE);
    return jdbc.queryForObject(
        "SELECT fn_team_monitoring(:actor, :startDate, :endDate, :status, :branchId, :search, :headUserId, :today)::text",
        params,
        String.class);
  }
}
