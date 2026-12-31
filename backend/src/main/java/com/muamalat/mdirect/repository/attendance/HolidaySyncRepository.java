package com.muamalat.mdirect.repository.attendance;

import java.sql.Date;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

@Repository
public class HolidaySyncRepository {
  public record Holiday(Date date, String kind, String name, String sourceUrl) {}
  private final JdbcTemplate jdbc;
  public HolidaySyncRepository(JdbcTemplate jdbc) { this.jdbc = jdbc; }

  @Transactional
  public void replaceYear(int year, String sourceUrl, List<Holiday> holidays) {
    jdbc.update("DELETE FROM calendar_holidays WHERE holiday_date >= make_date(?,1,1) AND holiday_date < make_date(? + 1,1,1)", year, year);
    jdbc.batchUpdate("INSERT INTO calendar_holidays(holiday_date,kind,name,source_url) VALUES (?,?,?,?)",
        holidays, 100, (ps, item) -> { ps.setDate(1, item.date()); ps.setString(2, item.kind()); ps.setString(3, item.name()); ps.setString(4, item.sourceUrl()); });
    jdbc.update("INSERT INTO holiday_calendar_years(year,source_url,verified_at) VALUES (?,?,now()) ON CONFLICT(year) DO UPDATE SET source_url=EXCLUDED.source_url,verified_at=EXCLUDED.verified_at", year, sourceUrl);
  }
}
