package com.muamalat.mdirect.repository.master;

import static com.muamalat.mdirect.repository.JdbcRows.uuid;

import com.muamalat.mdirect.exception.BusinessException;
import com.muamalat.mdirect.model.master.*;
import java.util.*;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class MasterRepository {
  public record ActivityTypeMeta(
      UUID id, String code, String name, boolean requiresGeotag, String kpiChannel) {}

  public record SelectableStatusMeta(
      UUID id, String code, String name, String statusClassCode, String statusTitle) {}

  public record ProductMeta(
      UUID id,
      String code,
      String name,
      UUID productGroupId,
      String productGroupCode,
      String productGroupName) {}

  private final NamedParameterJdbcTemplate jdbc;

  public MasterRepository(NamedParameterJdbcTemplate jdbc) { this.jdbc = jdbc; }

  public List<Lookup> all(MasterTable t) {
    return jdbc.query("SELECT id,code,name FROM v_master_lookup WHERE entity_code=:entity AND is_active AND UPPER(code) NOT LIKE 'DEMO-%' AND UPPER(name) NOT LIKE 'DEMO %' ORDER BY name,id",
        Map.of("entity", t.name()), (r,n) -> new Lookup(r.getObject("id", UUID.class),r.getString("code"),r.getString("name")));
  }

  public List<ProductMeta> productDetails() {
    return jdbc.query(
        """
        SELECT id, code, name, product_group_id, product_group_code, product_group_name
        FROM v_product_metadata
        WHERE is_active AND UPPER(code) NOT LIKE 'DEMO-%' AND UPPER(name) NOT LIKE 'DEMO %'
        ORDER BY name, id
        """,
        Map.of(),
        (r, n) ->
            new ProductMeta(
                uuid(r, "id"),
                r.getString("code"),
                r.getString("name"),
                uuid(r, "product_group_id"),
                r.getString("product_group_code"),
                r.getString("product_group_name")));
  }

  public List<ActivityTypeMeta> activityTypes() {
    return jdbc.query(
        """
        SELECT id, code, name, requires_geotag, kpi_channel
        FROM v_activity_type_metadata WHERE is_active
          AND UPPER(code) NOT LIKE 'DEMO-%' AND UPPER(name) NOT LIKE 'DEMO %' ORDER BY name,id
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
    return jdbc.query("SELECT id,code,name,status_class_code,status_title FROM v_selectable_status_metadata WHERE is_active AND UPPER(code) NOT LIKE 'DEMO-%' AND UPPER(name) NOT LIKE 'DEMO %' ORDER BY CASE status_class_code WHEN 'OPEN' THEN 0 WHEN 'PENDING' THEN 1 ELSE 2 END,name,id",
        Map.of(), (r,n) -> new SelectableStatusMeta(r.getObject("id",UUID.class),r.getString("code"),r.getString("name"),r.getString("status_class_code"),r.getString("status_title")));
  }

  public Optional<Lookup> find(MasterTable t, String input) {
    if (input == null || input.isBlank()) return Optional.empty();
    String key = input.trim();
    UUID id = null;
    try { id = UUID.fromString(key); } catch (IllegalArgumentException ignored) { }
    var params = new org.springframework.jdbc.core.namedparam.MapSqlParameterSource()
        .addValue("entity",t.name()).addValue("value",key.toLowerCase(Locale.ROOT)).addValue("id",id,java.sql.Types.OTHER);
    var found = jdbc.query("SELECT id,code,name FROM v_master_lookup WHERE entity_code=:entity AND is_active AND (lower(code)=:value OR lower(name)=:value OR (:id IS NOT NULL AND id=:id)) ORDER BY id LIMIT 2",params,
        (r,n) -> new Lookup(r.getObject("id",UUID.class),r.getString("code"),r.getString("name")));
    return found.size()==1 ? Optional.of(found.getFirst()) : Optional.empty();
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
    return jdbc.query("SELECT id,code,name,status_class_code FROM v_selectable_status_metadata WHERE is_active AND UPPER(code) NOT LIKE 'DEMO-%' AND UPPER(name) NOT LIKE 'DEMO %' ORDER BY status_class_code,name",
        Map.of(), (r,n) -> new StatusLookup(r.getObject("id",UUID.class),r.getString("code"),r.getString("name"),r.getString("status_class_code")));
  }

  public StatusLookup status(String value) {
    UUID id = require(MasterTable.STATUS, value).id();
    return statuses().stream()
        .filter(s -> s.id().equals(id))
        .findFirst()
        .orElseThrow(() -> BusinessException.badRequest("Status hasil aktivitas tidak aktif."));
  }
}
