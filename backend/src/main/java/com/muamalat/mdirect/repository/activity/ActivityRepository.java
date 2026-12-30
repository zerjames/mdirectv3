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
