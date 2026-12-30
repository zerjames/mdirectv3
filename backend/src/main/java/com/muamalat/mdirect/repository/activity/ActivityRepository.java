package com.muamalat.mdirect.repository.activity;

import com.muamalat.mdirect.repository.PgErrors;
import java.sql.Types;
import java.time.*;
import java.util.*;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.*;
import org.springframework.stereotype.Repository;

@Repository
public class ActivityRepository {
  private final NamedParameterJdbcTemplate jdbc;
  private final JdbcTemplate plainJdbc;

  public ActivityRepository(NamedParameterJdbcTemplate jdbc, JdbcTemplate plainJdbc) {
    this.jdbc = jdbc;
    this.plainJdbc = plainJdbc;
  }

  public String batch(UUID actor, String type, String description, String results, String keys,
      String location, Double lat, Double lng, LocalDate today, Instant now, boolean preflight) {
    var params = new MapSqlParameterSource()
        .addValue("actor",actor,Types.OTHER).addValue("type",type,Types.VARCHAR)
        .addValue("description",description,Types.VARCHAR).addValue("results",results,Types.VARCHAR)
        .addValue("keys",keys,Types.VARCHAR).addValue("location",location,Types.VARCHAR)
        .addValue("lat",lat,Types.DOUBLE).addValue("lng",lng,Types.DOUBLE)
        .addValue("today",today,Types.DATE).addValue("now",now.atOffset(ZoneOffset.UTC),Types.TIMESTAMP_WITH_TIMEZONE);
    try {
      String sql = preflight
          ? "SELECT fn_validate_activity_batch(:actor,:type,CAST(:results AS jsonb),:lat,:lng,:today)::text"
          : "SELECT fn_submit_activity(:actor,:type,:description,CAST(:results AS jsonb),ARRAY(SELECT jsonb_array_elements_text(CAST(:keys AS jsonb))),:location,:lat,:lng,:today,:now)::text";
      return jdbc.queryForObject(sql,params,String.class);
    } catch (DataAccessException e) { throw PgErrors.translate(e); }
  }

  public void validateFollowUpPreflight(
      UUID actor,
      UUID leadId,
      String activityTypeKey,
      String activityResultKey,
      Double visitLat,
      Double visitLng,
      LocalDate today) {
    var params =
        new MapSqlParameterSource()
            .addValue("actor", actor, Types.OTHER)
            .addValue("leadId", leadId, Types.OTHER)
            .addValue("activityTypeKey", activityTypeKey, Types.VARCHAR)
            .addValue("activityResultKey", activityResultKey, Types.VARCHAR)
            .addValue("visitLat", visitLat, Types.DOUBLE)
            .addValue("visitLng", visitLng, Types.DOUBLE)
            .addValue("today", today, Types.DATE);
    try {
      jdbc.queryForObject(
          "SELECT fn_validate_followup_preflight(:actor, :leadId, :activityTypeKey,"
              + " :activityResultKey, :visitLat, :visitLng, :today)",
          params,
          Boolean.class);
    } catch (DataAccessException e) {
      throw PgErrors.translate(e);
    }
  }

  public String submitFollowUpJson(
      UUID actor,
      UUID leadId,
      String activityTypeKey,
      String activityResultKey,
      LocalDate nextActionDate,
      String remarks,
      List<String> photoKeys,
      String visitLocation,
      Double visitLat,
      Double visitLng,
      LocalDate today,
      Instant now) {
    try {
      return plainJdbc.execute(
          con -> {
            var ps =
                con.prepareStatement(
                    "SELECT fn_submit_lead_followup(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)::text");
            ps.setObject(1, actor);
            ps.setObject(2, leadId);
            ps.setString(3, activityTypeKey);
            ps.setString(4, activityResultKey);
            if (nextActionDate != null) ps.setObject(5, nextActionDate);
            else ps.setNull(5, Types.DATE);
            ps.setString(6, remarks);
            ps.setArray(7, con.createArrayOf("text", photoKeys.toArray(String[]::new)));
            ps.setString(8, visitLocation);
            if (visitLat != null) ps.setDouble(9, visitLat);
            else ps.setNull(9, Types.DOUBLE);
            if (visitLng != null) ps.setDouble(10, visitLng);
            else ps.setNull(10, Types.DOUBLE);
            ps.setObject(11, today);
            ps.setObject(12, now.atOffset(ZoneOffset.UTC));
            return ps;
          },
          (java.sql.PreparedStatement ps) -> {
            try (var rs = ps.executeQuery()) {
              return rs.next() ? rs.getString(1) : "{}";
            }
          });
    } catch (DataAccessException e) {
      throw PgErrors.translate(e);
    }
  }
}
