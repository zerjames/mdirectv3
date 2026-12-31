package com.muamalat.mdirect.repository.leave;

import static com.muamalat.mdirect.jooq.generated.Tables.*;
import static com.muamalat.mdirect.repository.JdbcRows.*;

import com.muamalat.mdirect.model.leave.*;
import com.muamalat.mdirect.repository.PgErrors;
import java.sql.Types;
import java.time.*;
import java.util.*;
import org.jooq.DSLContext;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.namedparam.*;
import org.springframework.stereotype.Repository;

@Repository
public class LeaveRepository {
  private final DSLContext dsl;
  private final NamedParameterJdbcTemplate jdbc;
  private static final String BASE_SQL =
      """
      SELECT lr.leave_request_id::text AS "leaveRequestId",
             lr.applicant_user_id::text AS "applicantUserId", lr.applicant_name AS "applicantName",
             lr.applicant_sales_account AS "applicantSalesAccount", lr.applicant_position AS "applicantPosition",
             lr.applicant_unit_name AS "applicantUnitName", lr.approver_position_id::text AS "approverPositionId",
             lr.approver_position_name AS "approverPositionName", lr.leave_type_id::text AS "leaveTypeId",
             lr.leave_type_code AS "leaveTypeCode", lr.leave_type_name AS "leaveTypeName",
             lr.status_id::text AS "statusId", lr.status_code AS "statusCode", lr.status_name AS "statusName",
             lr.start_date::text AS "startDate", lr.end_date::text AS "endDate", lr.reason,
             lr.attachment_keys AS "attachmentKeys", lr.submitted_at AS "submittedAt",
             lr.decided_by_name AS "decidedByName", lr.decided_at AS "decidedAt"
      FROM v_leave_requests_enriched lr WHERE 1=1
      """;

  public LeaveRepository(DSLContext dsl, NamedParameterJdbcTemplate jdbc) {
    this.dsl = dsl;
    this.jdbc = jdbc;
  }

  private List<LeaveView> query(String where, MapSqlParameterSource params) {
    return jdbc.query(
        BASE_SQL
            + where
            + " ORDER BY CASE lr.status_code WHEN 'PENDING' THEN 0 ELSE 1 END,lr.submitted_at DESC,lr.leave_request_id",
        params,
        (r, n) ->
            new LeaveView(
                uuid(r, "leaveRequestId"),
                uuid(r, "applicantUserId"),
                r.getString("applicantName"),
                r.getString("applicantSalesAccount"),
                r.getString("applicantPosition"),
                r.getString("applicantUnitName"),
                uuid(r, "approverPositionId"),
                r.getString("approverPositionName"),
                uuid(r, "leaveTypeId"),
                r.getString("leaveTypeCode"),
                r.getString("leaveTypeName"),
                uuid(r, "statusId"),
                r.getString("statusCode"),
                r.getString("statusName"),
                date(r, "startDate"),
                date(r, "endDate"),
                r.getString("reason"),
                strings(r, "attachmentKeys"),
                instant(r, "submittedAt"),
                r.getString("decidedByName"),
                instant(r, "decidedAt")));
  }

  public List<LeaveView> mine(UUID user) {
    return query(" AND lr.applicant_user_id=:user", new MapSqlParameterSource("user", user));
  }

  public List<LeaveView> approvals(UUID actor, Set<UUID> users, Set<UUID> positions) {
    if (users.isEmpty() && positions.isEmpty()) return List.of();
    var params = new MapSqlParameterSource("actor", actor);
    var clauses = new ArrayList<String>();
    if (!users.isEmpty()) {
      clauses.add("lr.applicant_user_id IN (:users)");
      params.addValue("users", users);
    }
    if (!positions.isEmpty()) {
      clauses.add("lr.approver_position_id IN (:positions)");
      params.addValue("positions", positions);
    }
    return query(
        " AND lr.applicant_user_id<>:actor AND (" + String.join(" OR ", clauses) + ")", params);
  }

  public UUID create(
      UUID user,
      UUID assignment,
      UUID approver,
      UUID type,
      UUID status,
      LocalDate start,
      LocalDate end,
      String reason,
      List<String> keys,
      Instant now) {
    return dsl.insertInto(LEAVE_REQUESTS)
        .set(LEAVE_REQUESTS.APPLICANT_USER_ID, user)
        .set(LEAVE_REQUESTS.APPLICANT_ASSIGNMENT_ID, assignment)
        .set(LEAVE_REQUESTS.APPROVER_POSITION_ID, approver)
        .set(LEAVE_REQUESTS.LEAVE_TYPE_ID, type)
        .set(LEAVE_REQUESTS.STATUS_ID, status)
        .set(LEAVE_REQUESTS.START_DATE, start)
        .set(LEAVE_REQUESTS.END_DATE, end)
        .set(LEAVE_REQUESTS.REASON, reason)
        .set(LEAVE_REQUESTS.ATTACHMENT_KEYS, keys.toArray(String[]::new))
        .set(LEAVE_REQUESTS.SUBMITTED_AT, now.atOffset(ZoneOffset.UTC))
        .returning(LEAVE_REQUESTS.ID)
        .fetchOne()
        .get(LEAVE_REQUESTS.ID);
  }

  public Optional<LeaveState> lock(UUID id) {
    // Lock the request before joining mutable status: concurrent decisions must see the committed
    // winner.
    return dsl.selectFrom(LEAVE_REQUESTS)
        .where(LEAVE_REQUESTS.ID.eq(id))
        .forUpdate()
        .fetchOptional()
        .map(
            r -> {
              String code =
                  dsl.select(LEAVE_STATUSES.CODE)
                      .from(LEAVE_STATUSES)
                      .where(LEAVE_STATUSES.ID.eq(r.get(LEAVE_REQUESTS.STATUS_ID)))
                      .fetchOne(LEAVE_STATUSES.CODE);
              return new LeaveState(
                  r.get(LEAVE_REQUESTS.ID),
                  r.get(LEAVE_REQUESTS.APPLICANT_USER_ID),
                  r.get(LEAVE_REQUESTS.APPROVER_POSITION_ID),
                  code,
                  r.get(LEAVE_REQUESTS.START_DATE),
                  r.get(LEAVE_REQUESTS.END_DATE));
            });
  }

  public void decide(UUID id, UUID status, UUID actor, Instant now) {
    dsl.update(LEAVE_REQUESTS)
        .set(LEAVE_REQUESTS.STATUS_ID, status)
        .set(LEAVE_REQUESTS.DECIDED_BY, actor)
        .set(LEAVE_REQUESTS.DECIDED_AT, now.atOffset(ZoneOffset.UTC))
        .where(LEAVE_REQUESTS.ID.eq(id))
        .execute();
  }

  public String decideViaDb(UUID actor, UUID leaveId, String decision, Instant now) {
    var params =
        new MapSqlParameterSource()
            .addValue("actor", actor, Types.OTHER)
            .addValue("leaveId", leaveId, Types.OTHER)
            .addValue("decision", decision, Types.VARCHAR)
            .addValue("now", now.atOffset(ZoneOffset.UTC), Types.TIMESTAMP_WITH_TIMEZONE);
    try {
      return jdbc.queryForObject(
          "SELECT fn_decide_leave_request(:actor, :leaveId, :decision, :now)::text",
          params,
          String.class);
    } catch (DataAccessException e) {
      throw PgErrors.translate(e);
    }
  }
}
