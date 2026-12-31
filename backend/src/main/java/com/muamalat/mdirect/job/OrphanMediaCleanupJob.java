package com.muamalat.mdirect.job;

import com.muamalat.mdirect.service.storage.OrphanMediaCleanupService;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(name = "app.jobs.orphan-media.enabled", matchIfMissing = true)
public class OrphanMediaCleanupJob {
  private final OrphanMediaCleanupService service;
  private final JobLock lock;

  public OrphanMediaCleanupJob(OrphanMediaCleanupService service, JobLock lock) {
    this.service = service;
    this.lock = lock;
  }

  @Scheduled(cron = "${app.jobs.orphan-media.cron}", zone = "Asia/Jakarta")
  public void run() {
    lock.run("orphan-media", service::clean);
  }
}
