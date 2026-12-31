package com.muamalat.mdirect.service.storage;

import com.muamalat.mdirect.config.StorageProperties;
import com.muamalat.mdirect.exception.StorageException;
import com.muamalat.mdirect.repository.storage.MediaRepository;
import io.minio.ListObjectsArgs;
import io.minio.MinioClient;
import io.minio.RemoveObjectArgs;
import java.time.Clock;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Service;

@Service
public class OrphanMediaCleanupService {
  private static final Logger log = LoggerFactory.getLogger(OrphanMediaCleanupService.class);
  private static final List<String> PREFIXES =
      List.of("activities/", "leaves/", "avatars/users/", "avatars/customers/", "content/");
  private final MinioClient storage;
  private final String bucket;
  private final MediaRepository repository;
  private final Clock clock;

  public OrphanMediaCleanupService(@Qualifier("storageClient") MinioClient storage,
      StorageProperties properties, MediaRepository repository, Clock clock) {
    this.storage = storage;
    this.bucket = properties.bucket();
    this.repository = repository;
    this.clock = clock;
  }

  public void clean() {
    var cutoff = clock.instant().minus(Duration.ofHours(24));
    var candidates = new ArrayList<String>();
    int checked = 0, deleted = 0, failed = 0;
    try {
      for (String prefix : PREFIXES) {
        var objects = storage.listObjects(ListObjectsArgs.builder()
            .bucket(bucket).prefix(prefix).recursive(true).build());
        for (var result : objects) {
          var item = result.get();
          String key = item.objectName();
          checked++;
          if (!key.startsWith(prefix) || key.endsWith("/") || item.lastModified() == null
              || item.lastModified().toInstant().isAfter(cutoff)) continue;
          candidates.add(key);
          if (candidates.size() == 200) {
            var counts = deleteUnlinked(candidates);
            deleted += counts.deleted();
            failed += counts.failed();
            candidates.clear();
          }
        }
      }
      var counts = deleteUnlinked(candidates);
      deleted += counts.deleted();
      failed += counts.failed();
    } catch (RuntimeException e) {
      throw e;
    } catch (Exception e) {
      throw new StorageException(e);
    } finally {
      log.info("Media cleanup: checked={}, skipped={}, deleted={}, failed={}",
          checked, checked - deleted - failed, deleted, failed);
    }
  }

  private record Counts(int deleted, int failed) {}

  private Counts deleteUnlinked(List<String> keys) {
    var linked = repository.referenced(keys);
    int deleted = 0, failed = 0;
    for (String key : keys) {
      if (linked.contains(key) || repository.referenced(List.of(key)).contains(key)) continue;
      try {
        storage.removeObject(RemoveObjectArgs.builder().bucket(bucket).object(key).build());
        deleted++;
      } catch (Exception e) {
        failed++;
        log.warn("Could not delete orphan {} ({})", key, e.getClass().getSimpleName());
      }
    }
    return new Counts(deleted, failed);
  }
}
