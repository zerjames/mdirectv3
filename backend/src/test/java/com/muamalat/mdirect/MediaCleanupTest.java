package com.muamalat.mdirect;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

import com.muamalat.mdirect.config.StorageProperties;
import com.muamalat.mdirect.repository.storage.MediaRepository;
import com.muamalat.mdirect.service.storage.OrphanMediaCleanupService;
import io.minio.*;
import io.minio.messages.Item;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Test;

class MediaCleanupTest {
  private final MinioClient client = mock(MinioClient.class);
  private final MediaRepository repository = mock(MediaRepository.class);
  private final Clock clock = Clock.fixed(Instant.parse("2026-12-31T16:55:00Z"), ZoneOffset.UTC);
  private final OrphanMediaCleanupService service = new OrphanMediaCleanupService(client,
      new StorageProperties(null, null, null, null, "media-test", Duration.ofMinutes(15), 6291456),
      repository, clock);

  private Result<Item> object(String key, int hours) {
    var item = mock(Item.class);
    when(item.objectName()).thenReturn(key);
    when(item.lastModified()).thenReturn(ZonedDateTime.now(clock).minusHours(hours));
    return new Result<>(item);
  }

  @Test
  void protectsRecentSharedAndNewlyLinkedFilesAndRetriesAfterDeleteFailure() throws Exception {
    when(client.listObjects(any(ListObjectsArgs.class))).thenAnswer(call -> {
      ListObjectsArgs args = call.getArgument(0);
      return switch (args.prefix()) {
        case "activities/" -> List.of(object("activities/shared", 25), object("activities/new", 23),
            object("activities/relinked", 25), object("other/foreign", 50));
        case "avatars/users/" -> List.of(object("avatars/users/old", 24), object("avatars/users/older", 25));
        default -> List.of();
      };
    });
    when(repository.referenced(any())).thenAnswer(call -> {
      Collection<String> keys = call.getArgument(0);
      return keys.size() == 1 ? Set.of("activities/relinked") : Set.of("activities/shared");
    });
    doThrow(new java.io.IOException()).doNothing().when(client).removeObject(any(RemoveObjectArgs.class));
    service.clean();
    var removed = org.mockito.ArgumentCaptor.forClass(RemoveObjectArgs.class);
    verify(client, times(2)).removeObject(removed.capture());
    assertEquals(List.of("avatars/users/old","avatars/users/older"),
        removed.getAllValues().stream().map(RemoveObjectArgs::object).toList());
  }

  @Test
  void databaseFailureStopsDeletion() throws Exception {
    var old = object("activities/x",25);
    when(client.listObjects(any(ListObjectsArgs.class))).thenReturn(List.of(old));
    when(repository.referenced(any())).thenThrow(new IllegalStateException("database unavailable"));
    assertThrows(IllegalStateException.class, service::clean);
    verify(client,never()).removeObject(any(RemoveObjectArgs.class));
  }
}
