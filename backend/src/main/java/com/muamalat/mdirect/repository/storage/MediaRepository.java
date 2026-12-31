package com.muamalat.mdirect.repository.storage;

import java.util.*;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class MediaRepository {
  private final NamedParameterJdbcTemplate jdbc;

  public MediaRepository(NamedParameterJdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  public Set<String> referenced(Collection<String> keys) {
    if (keys.isEmpty()) return Set.of();
    return new HashSet<>(jdbc.queryForList(
        "SELECT object_key FROM v_referenced_media_keys WHERE object_key IN (:keys)",
        Map.of("keys", keys), String.class));
  }

  public Optional<List<String>> delivered(UUID user, UUID content) {
    return jdbc.query(
        "SELECT media_keys FROM v_delivered_media WHERE user_id=:user AND content_id=:content",
        Map.of("user", user, "content", content),
        (row, index) -> List.of((String[]) row.getArray("media_keys").getArray()))
        .stream().findFirst();
  }

  public int setUserAvatar(UUID user, String key) {
    return jdbc.update(
        "UPDATE users SET avatar_object_key=:key, updated_at=now() WHERE id=:user AND is_active",
        Map.of("user", user, "key", key));
  }

  public int setCustomerAvatar(UUID lead, UUID user, String key) {
    return jdbc.update("""
        UPDATE customers c SET avatar_object_key=:key, updated_at=now()
        FROM leads l WHERE l.id=:lead AND l.customer_id=c.id AND l.assigned_to_user_id=:user
        """, Map.of("lead", lead, "user", user, "key", key));
  }
}
