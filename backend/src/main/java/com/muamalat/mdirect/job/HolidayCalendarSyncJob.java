package com.muamalat.mdirect.job;

import com.muamalat.mdirect.service.attendance.HolidayCalendarSyncService;
import java.time.Clock;
import java.time.Year;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(name = "app.jobs.holidays.enabled", matchIfMissing = true)
public class HolidayCalendarSyncJob {
  private static final Logger log = LoggerFactory.getLogger(HolidayCalendarSyncJob.class);
  private final Clock clock;
  private final HolidayCalendarSyncService service;
  private final JobLock lock;

  public HolidayCalendarSyncJob(Clock clock, HolidayCalendarSyncService service, JobLock lock) {
    this.clock = clock;
    this.service = service;
    this.lock = lock;
  }

  @Scheduled(cron = "${app.jobs.holidays.cron}", zone = "Asia/Jakarta")
  public void run() {
    int current = Year.now(clock).getValue();
    for (int year : new int[] {current, current + 1}) {
      try {
        lock.run("holidays:" + year, () -> {
          int count = service.syncYear(year);
          log.info("Synced {} Indonesian holidays for {}", count, year);
        });
      } catch (RuntimeException e) {
        log.warn("Holiday sync failed for {} ({})", year, e.getClass().getSimpleName());
      }
    }
  }
}
