package com.muamalat.mdirect.service.team;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.muamalat.mdirect.dto.response.team.*;
import com.muamalat.mdirect.exception.BusinessException;
import com.muamalat.mdirect.mapper.*;
import com.muamalat.mdirect.repository.organization.OrganizationRepository;
import com.muamalat.mdirect.repository.team.TeamRepository;
import com.muamalat.mdirect.service.lead.LeadService;
import com.muamalat.mdirect.service.organization.AccessService;
import com.muamalat.mdirect.service.storage.StorageService;
import com.muamalat.mdirect.service.user.UserService;
import java.time.*;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class TeamService {
  private final TeamRepository repository;
  private final OrganizationRepository organizations;
  private final AccessService access;
  private final UserService users;
  private final LeadService leads;
  private final UserMapper userMapper;
  private final StorageService storage;
  private final ObjectMapper json;
  private final Clock clock;

  public TeamService(
      TeamRepository repository,
      OrganizationRepository organizations,
      AccessService access,
      UserService users,
      LeadService leads,
      UserMapper userMapper,
      StorageService storage,
      ObjectMapper json,
      Clock clock) {
    this.repository = repository;
    this.organizations = organizations;
    this.access = access;
    this.users = users;
    this.leads = leads;
    this.userMapper = userMapper;
    this.storage = storage;
    this.json = json;
    this.clock = clock;
  }

  public JsonNode monitoring(
      UUID actor,
      String startDate,
      String endDate,
      String status,
      String branchId,
      String search,
      String headUserId) {
    access.requireMonitoring(access.scope(actor));
    String raw =
        repository.teamMonitoringJson(
            actor,
            parseDate(startDate),
            parseDate(endDate),
            status,
            parseUuid(branchId),
            search,
            parseUuid(headUserId),
            LocalDate.now(clock));
    return parseJson(raw);
  }

  public List<AssignableRmResponse> assignable(UUID actor, UUID exclude) {
    var scope = access.scope(actor);
    if (!scope.canMonitor()) return List.of();
    var ids = organizations.primaryUsersInScope(actor, scope.unitIds());
    ids.remove(actor);
    if (exclude != null) ids.remove(exclude);
    return users.profiles(ids).values().stream()
        .filter(p -> !p.canMonitorTeam() && p.primary() != null)
        .map(userMapper::response)
        .map(
            u ->
                new AssignableRmResponse(
                    u.userId(),
                    u.username(),
                    u.salesAccount(),
                    u.nik(),
                    u.name(),
                    u.position(),
                    u.unitId(),
                    u.unitCode(),
                    u.unitName(),
                    u.region(),
                    "RM",
                    u.attendanceToday(),
                    true))
        .sorted(Comparator.comparing(AssignableRmResponse::salesAccount))
        .toList();
  }

  public DownlineLeadsResponse downline(
      UUID actor, String member, String status, String reference, String client) {
    UUID target = users.resolveKey(member);
    var scope = access.scope(actor);
    if (!access.canViewUser(scope, target)) throw BusinessException.forbidden();
    return new DownlineLeadsResponse(
        userMapper.response(users.profile(target)),
        leads.list(actor, target, status, reference, client));
  }

  public JsonNode visits(
      UUID actor,
      String startDate,
      String endDate,
      String branchId,
      String rmNik,
      String status) {
    access.requireMonitoring(access.scope(actor));
    String raw =
        repository.visitMapJson(
            actor,
            parseDate(startDate),
            parseDate(endDate),
            parseUuid(branchId),
            rmNik,
            status,
            LocalDate.now(clock));
    JsonNode root = parseJson(raw);
    if (root instanceof ObjectNode obj && obj.get("points") instanceof ArrayNode points) {
      for (JsonNode item : points) {
        if (item instanceof ObjectNode pt) {
          String key = pt.path("firstPhotoKey").asText(null);
          if (key != null && !key.isBlank()) {
            pt.put("photoPath", storage.url(key));
            pt.put("photoName", StorageService.fileName(key));
          } else {
            pt.putNull("photoPath");
            pt.putNull("photoName");
          }
          pt.remove("firstPhotoKey");
        }
      }
    }
    return root;
  }

  public JsonNode dashboard(UUID actor, String startDate, String endDate) {
    users.requireActive(actor);
    String raw =
        repository.dashboardSummaryJson(
            actor, parseDate(startDate), parseDate(endDate), LocalDate.now(clock));
    return parseJson(raw);
  }

  private JsonNode parseJson(String raw) {
    try {
      return json.readTree(raw == null ? "{}" : raw);
    } catch (Exception e) {
      throw new IllegalStateException("Gagal memproses payload JSON dari PostgreSQL.", e);
    }
  }

  private static LocalDate parseDate(String value) {
    if (value == null || value.isBlank()) return null;
    try {
      String s = value.trim();
      return LocalDate.parse(s.substring(0, Math.min(10, s.length())));
    } catch (java.time.format.DateTimeParseException e) {
      return null;
    }
  }

  private static UUID parseUuid(String value) {
    if (value == null || value.isBlank() || value.trim().equalsIgnoreCase("ALL")) return null;
    try {
      return UUID.fromString(value.trim());
    } catch (IllegalArgumentException e) {
      return null;
    }
  }
}
