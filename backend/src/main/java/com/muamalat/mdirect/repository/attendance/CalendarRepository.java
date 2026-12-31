package com.muamalat.mdirect.repository.attendance;

import java.time.LocalDate;
import java.util.UUID;
import java.sql.Types;
import org.springframework.jdbc.core.namedparam.*;
import org.springframework.stereotype.Repository;

@Repository
public class CalendarRepository {
  private final NamedParameterJdbcTemplate jdbc;
  public CalendarRepository(NamedParameterJdbcTemplate jdbc) { this.jdbc = jdbc; }
  public String calendar(UUID actor, LocalDate start, LocalDate end) {
    return jdbc.queryForObject("SELECT fn_personal_calendar(:actor,:start,:end)::text",
        new MapSqlParameterSource().addValue("actor",actor,Types.OTHER)
            .addValue("start",start,Types.DATE).addValue("end",end,Types.DATE),String.class);
  }
}
