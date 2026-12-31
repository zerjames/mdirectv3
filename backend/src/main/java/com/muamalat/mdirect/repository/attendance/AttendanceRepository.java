package com.muamalat.mdirect.repository.attendance;

import static com.muamalat.mdirect.jooq.generated.Tables.*;
import static com.muamalat.mdirect.repository.JdbcRows.uuid;

import com.muamalat.mdirect.model.attendance.*;
import com.muamalat.mdirect.repository.PgErrors;
import java.sql.Types;
import java.time.*;
import java.util.*;
import org.jooq.DSLContext;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.namedparam.*;
import org.springframework.stereotype.Repository;

@Repository
public class AttendanceRepository {
  private final DSLContext dsl;
  private final NamedParameterJdbcTemplate jdbc;

  public AttendanceRepository(DSLContext dsl, NamedParameterJdbcTemplate jdbc) {
    this.dsl = dsl;
    this.jdbc = jdbc;
  }

  public Map<UUID, AttendanceView> today(Collection<UUID> users, LocalDate date) {
    if(users.isEmpty())return Map.of(); var out=new HashMap<UUID,AttendanceView>();
    jdbc.query("SELECT attendance_id,user_id,business_date,work_mode_id,work_mode_code,work_mode_name,leave_request_id,checked_in_at,updated_at,latitude,longitude,location_name FROM v_attendance_enriched WHERE user_id IN (:users) AND business_date=:date",new MapSqlParameterSource("users",users).addValue("date",date),(r,n)->{
      out.put(uuid(r,"user_id"),new AttendanceView(uuid(r,"attendance_id"),r.getDate("business_date").toLocalDate(),uuid(r,"work_mode_id"),r.getString("work_mode_code"),r.getString("work_mode_name"),uuid(r,"leave_request_id"),r.getTimestamp("checked_in_at").toInstant(),r.getTimestamp("updated_at").toInstant(),(Double)r.getObject("latitude"),(Double)r.getObject("longitude"),r.getString("location_name")));return null;
    }); return out;
  }

  public int insertIfAbsent(UUID user, LocalDate date, UUID mode, UUID leave) {
    return dsl.insertInto(ATTENDANCE)
        .set(ATTENDANCE.USER_ID, user)
        .set(ATTENDANCE.BUSINESS_DATE, date)
        .set(ATTENDANCE.WORK_MODE_ID, mode)
        .set(ATTENDANCE.LEAVE_REQUEST_ID, leave)
        .onConflict(ATTENDANCE.USER_ID, ATTENDANCE.BUSINESS_DATE)
        .doNothing()
        .execute();
  }

  public Optional<UUID> approvedLeave(UUID user, LocalDate date) {
    return jdbc.query("SELECT leave_request_id FROM v_leave_requests_enriched WHERE applicant_user_id=:user AND status_code='APPROVED' AND start_date<=:date AND end_date>=:date ORDER BY decided_at DESC NULLS LAST,leave_request_id LIMIT 1",new MapSqlParameterSource("user",user).addValue("date",date),(r,n)->uuid(r,"leave_request_id")).stream().findFirst();
  }

  public Set<UUID> approvedLeaveUsers(Collection<UUID> users, LocalDate date) {
    if(users.isEmpty())return Set.of();
    return new HashSet<>(jdbc.query("SELECT DISTINCT applicant_user_id FROM v_leave_requests_enriched WHERE applicant_user_id IN (:users) AND status_code='APPROVED' AND start_date<=:date AND end_date>=:date",new MapSqlParameterSource("users",users).addValue("date",date),(r,n)->uuid(r,"applicant_user_id")));
  }

  public boolean isOnLeaveOnDate(UUID user, LocalDate date) {
    Boolean cuti=jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM v_attendance_enriched WHERE user_id=:user AND business_date=:date AND upper(work_mode_code) IN ('CUTI','LEAVE'))",new MapSqlParameterSource("user",user).addValue("date",date),Boolean.class);
    return Boolean.TRUE.equals(cuti)||approvedLeave(user,date).isPresent();
  }

  public String checkInViaDb(UUID actor, String workMode, LocalDate today, Double lat, Double lng, String location) {
    var params =
        new MapSqlParameterSource()
            .addValue("actor", actor, Types.OTHER)
            .addValue("lat", lat, Types.DOUBLE).addValue("lng", lng, Types.DOUBLE).addValue("location", location, Types.VARCHAR)
            .addValue("workMode", workMode, Types.VARCHAR)
            .addValue("today", today, Types.DATE);
    try {
      return jdbc.queryForObject(
          "SELECT fn_checkin_attendance(:actor, :workMode, :today, :lat, :lng, :location)::text", params, String.class);
    } catch (DataAccessException e) {
      throw PgErrors.translate(e);
    }
  }
}
