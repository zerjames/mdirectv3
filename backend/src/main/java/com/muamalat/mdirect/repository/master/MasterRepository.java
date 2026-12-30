package com.muamalat.mdirect.repository.master;

import static com.muamalat.mdirect.jooq.generated.Tables.*;
import static com.muamalat.mdirect.repository.JdbcRows.*;
import static org.jooq.impl.DSL.*;

import com.muamalat.mdirect.exception.BusinessException;
import com.muamalat.mdirect.model.master.*;
import java.util.*;
import org.jooq.DSLContext;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class MasterRepository {
  public record ActivityTypeMeta(
      UUID id, String code, String name, boolean requiresGeotag, String kpiChannel) {}

  public record SelectableStatusMeta(
      UUID id, String code, String name, String statusClassCode, String statusTitle) {}

  private final DSLContext dsl;
  private final NamedParameterJdbcTemplate jdbc;

  public MasterRepository(DSLContext dsl, NamedParameterJdbcTemplate jdbc) {
    this.dsl = dsl;
    this.jdbc = jdbc;
  }

  public List<Lookup> all(MasterTable t) {
    return dsl.select(t.id(), t.code(), t.nameField())
        .from(t.table())
        .where(
            t.active()
                .isTrue()
                .and(not(upper(t.code()).like("DEMO-%")))
                .and(not(upper(t.nameField()).like("DEMO %"))))
        .orderBy(t.nameField(), t.id())
        .fetch(r -> new Lookup(r.get(t.id()), r.get(t.code()), r.get(t.nameField())));
  }

  public List<ActivityTypeMeta> activityTypes() {
    return jdbc.query(
        """
        SELECT id, code, name, requires_geotag, kpi_channel
        FROM activity_types
        WHERE is_active = TRUE
          AND UPPER(code) NOT LIKE 'DEMO-%'
          AND UPPER(name) NOT LIKE 'DEMO %'
        ORDER BY name, id
        """,
        Map.of(),
        (r, n) ->
            new ActivityTypeMeta(
                uuid(r, "id"),
                r.getString("code"),
                r.getString("name"),
                r.getBoolean("requires_geotag"),
                r.getString("kpi_channel")));
  }

  public List<SelectableStatusMeta> selectableStatuses() {
    return jdbc.query(
        """
        SELECT s.id,
               s.code,
               s.name,
               sc.code AS status_class_code,
               CASE sc.code
                   WHEN 'CLOSED' THEN 'Closed'
                   WHEN 'PENDING' THEN 'Pending'
                   ELSE 'Open'
               END AS status_title
        FROM statuses s
        JOIN status_classes sc ON sc.id = s.status_class_id
        WHERE s.is_active = TRUE
          AND sc.is_active = TRUE
          AND s.is_selectable_result = TRUE
          AND UPPER(s.code) NOT LIKE 'DEMO-%'
          AND UPPER(s.name) NOT LIKE 'DEMO %'
        ORDER BY CASE sc.code WHEN 'OPEN' THEN 0 WHEN 'PENDING' THEN 1 ELSE 2 END, s.name, s.id
        """,
        Map.of(),
        (r, n) ->
            new SelectableStatusMeta(
                uuid(r, "id"),
                r.getString("code"),
                r.getString("name"),
                r.getString("status_class_code"),
                r.getString("status_title")));
  }

  public Optional<Lookup> find(MasterTable t, String input) {
    if (input == null || input.isBlank()) return Optional.empty();
    String key = input.trim();
    var condition =
        lower(t.code())
            .eq(key.toLowerCase(Locale.ROOT))
            .or(lower(t.nameField()).eq(key.toLowerCase(Locale.ROOT)));
    try {
      condition = condition.or(t.id().eq(UUID.fromString(key)));
    } catch (IllegalArgumentException ignored) {
    }
    var found =
        dsl.select(t.id(), t.code(), t.nameField())
            .from(t.table())
            .where(t.active().isTrue().and(condition))
            .orderBy(t.id())
            .limit(2)
            .fetch(r -> new Lookup(r.get(t.id()), r.get(t.code()), r.get(t.nameField())));
    return found.size() == 1 ? Optional.of(found.getFirst()) : Optional.empty();
  }

  public Lookup require(MasterTable table, String value) {
    return find(table, value)
        .orElseThrow(
            () -> BusinessException.badRequest("Data master tidak valid: " + table.name()));
  }

  public UUID requiredCode(MasterTable table, String code) {
    return find(table, code).orElseThrow(BusinessException::configuration).id();
  }

  public List<StatusLookup> statuses() {
    return dsl.select(STATUSES.ID, STATUSES.CODE, STATUSES.NAME, STATUS_CLASSES.CODE)
        .from(STATUSES)
        .join(STATUS_CLASSES)
        .on(STATUS_CLASSES.ID.eq(STATUSES.STATUS_CLASS_ID))
        .where(
            STATUSES
                .IS_ACTIVE
                .isTrue()
                .and(STATUS_CLASSES.IS_ACTIVE.isTrue())
                .and(not(upper(STATUSES.CODE).like("DEMO-%")))
                .and(not(upper(STATUSES.NAME).like("DEMO %"))))
        .orderBy(STATUS_CLASSES.CODE, STATUSES.NAME)
        .fetch(
            r ->
                new StatusLookup(
                    r.get(STATUSES.ID),
                    r.get(STATUSES.CODE),
                    r.get(STATUSES.NAME),
                    r.get(STATUS_CLASSES.CODE)));
  }

  public StatusLookup status(String value) {
    UUID id = require(MasterTable.STATUS, value).id();
    return statuses().stream()
        .filter(s -> s.id().equals(id))
        .findFirst()
        .orElseThrow(() -> BusinessException.badRequest("Status hasil aktivitas tidak aktif."));
  }
}
