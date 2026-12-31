package com.muamalat.mdirect.job;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Component
public class JobLock {
  private final JdbcTemplate jdbc;

  public JobLock(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  @Transactional
  public void run(String name, Runnable work) {
    Boolean locked = jdbc.queryForObject(
        "SELECT pg_try_advisory_xact_lock(hashtext('mdirect.jobs'), hashtext(?))",
        Boolean.class, name);
    if (Boolean.TRUE.equals(locked)) work.run();
  }
}
