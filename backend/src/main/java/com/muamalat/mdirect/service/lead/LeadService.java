package com.muamalat.mdirect.service.lead;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.muamalat.mdirect.dto.request.lead.*;
import com.muamalat.mdirect.dto.response.lead.*;
import com.muamalat.mdirect.exception.BusinessException;
import com.muamalat.mdirect.mapper.LeadMapper;
import com.muamalat.mdirect.model.lead.*;
import com.muamalat.mdirect.repository.lead.*;
import com.muamalat.mdirect.service.organization.AccessService;
import com.muamalat.mdirect.service.user.UserService;
import java.time.*;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class LeadService {
  private final LeadRepository leads;
  private final LeadQueryRepository queries;
  private final AccessService access;
  private final UserService users;
  private final LeadMapper mapper;
  private final ObjectMapper json;
  private final Clock clock;

  public LeadService(
      LeadRepository leads,
      LeadQueryRepository queries,
      AccessService access,
      UserService users,
      LeadMapper mapper,
      ObjectMapper json,
      Clock clock) {
    this.leads = leads;
    this.queries = queries;
    this.access = access;
    this.users = users;
    this.mapper = mapper;
    this.json = json;
    this.clock = clock;
  }

  public LeadState state(UUID id, boolean lock) {
    return leads
        .state(id, lock)
        .orElseThrow(() -> BusinessException.notFound("Lead tidak ditemukan."));
  }

  private LeadResponse response(UUID id) {
    return mapper.response(
        queries
            .detail(id, LocalDate.now(clock))
            .orElseThrow(() -> BusinessException.notFound("Lead tidak ditemukan.")));
  }

  @Transactional(readOnly = true)
  public List<LeadResponse> list(
      UUID actor, UUID owner, String status, String reference, String client) {
    var scope = access.scope(actor);
    if (owner != null && !access.canViewUser(scope, owner)) throw BusinessException.forbidden();
    return queries.list(scope, owner, status, reference, client, LocalDate.now(clock)).stream()
        .map(mapper::response)
        .toList();
  }

  @Transactional(readOnly = true)
  public FollowUpQueueResponse followUpQueue(UUID actor) {
    var active =
        queries
            .list(access.scope(actor), actor, "ACTIVE", null, null, LocalDate.now(clock))
            .stream()
            .map(mapper::response)
            .toList();
    long overdue = active.stream().filter(LeadResponse::isOverdue).count();
    var items =
        active.stream()
            .filter(l -> !l.isOverdue())
            .sorted(
                Comparator.comparingInt((LeadResponse l) -> l.actionedToday() ? 1 : 0)
                    .thenComparing(
                        LeadResponse::dueDate, Comparator.nullsLast(Comparator.naturalOrder())))
            .toList();
    long done = items.stream().filter(LeadResponse::actionedToday).count();
    return new FollowUpQueueResponse(overdue, items.size() - done, done, items.size(), items);
  }

  @Transactional(readOnly = true)
  public List<LeadResponse> teamList(UUID actor, String status, String reference, String client) {
    var scope = access.scope(actor);
    access.requireMonitoring(scope);
    return queries.list(scope, null, status, reference, client, LocalDate.now(clock)).stream()
        .map(mapper::response)
        .toList();
  }

  @Transactional(readOnly = true)
  public JsonNode board(
      UUID actor,
      String scopeParam,
      String memberId,
      String quickFilter,
      String status,
      String source,
      String search,
      String datePreset,
      String startDate,
      String endDate,
      String groupBy,
      String sort, String channel) {
    var accessScope = access.scope(actor);
    String normalizedScope =
        scopeParam == null || scopeParam.isBlank()
            ? "my"
            : scopeParam.trim().toLowerCase(Locale.ROOT);
    UUID resolvedMemberId = null;
    if (memberId != null && !memberId.isBlank()) {
      resolvedMemberId = users.resolveKey(memberId.trim());
      if (!access.canViewUser(accessScope, resolvedMemberId)) {
        throw BusinessException.forbidden();
      }
      if (normalizedScope.equals("my")) {
        normalizedScope = "downline";
      }
    }
    switch (normalizedScope) {
      case "my" -> {}
      case "downline" -> {
        if (resolvedMemberId == null) {
          throw BusinessException.badRequest("Parameter memberId wajib diisi untuk scope downline.");
        }
      }
      case "team" -> access.requireMonitoring(accessScope);
      default -> throw BusinessException.badRequest("Scope harus my, downline, atau team.");
    }
    String raw =
        queries.leadsBoardJson(
            actor,
            normalizedScope,
            resolvedMemberId,
            quickFilter,
            status,
            source,
            search,
            datePreset,
            parseDate(startDate),
            parseDate(endDate),
            groupBy,
            sort,
            LocalDate.now(clock), channel);
    return mapper.customerPhotos(parseJson(raw));
  }

  @Transactional(readOnly=true)
  public Map<String,Object> selection(UUID actor,String query,UUID customer,List<UUID> ids,int page,int size) {
    users.requireActive(actor);
    if(page<0 || page>100000 || size<1 || size>50) throw BusinessException.badRequest("Paginasi tidak valid.");
    var rows=queries.selection(actor,query,customer,ids,page,size,LocalDate.now(clock));
    var groups=new LinkedHashMap<UUID,Map<String,Object>>();
    for(var row:rows) {
      var group=groups.computeIfAbsent(row.customerId(),id -> {
        var result=new LinkedHashMap<String,Object>(); result.put("customerId",id);
        result.put("clientName",row.clientName()); result.put("referenceNo",row.referenceNo());
        result.put("leads",new ArrayList<LeadResponse>()); return result;
      });
      @SuppressWarnings("unchecked") var selected=(List<LeadResponse>)group.get("leads"); selected.add(mapper.response(row));
    }
    var customers=new ArrayList<>(groups.values()); boolean more=customers.size()>size;
    if(more) customers.remove(customers.size()-1);
    return Map.of("customers",customers,"hasMore",more,"page",page);
  }

  @Transactional(readOnly = true)
  public LeadDetailResponse detail(UUID actor, UUID id) {
    var lead = state(id, false);
    var scope = access.scope(actor);
    access.requireView(scope, lead);
    var activities = queries.activities(id).stream().map(mapper::activity).toList();
    var events = queries.events(id).stream().map(mapper::event).toList();
    return new LeadDetailResponse(
        response(id),
        actor.equals(lead.ownerId()) && lead.canFollowUp(LocalDate.now(clock)),
        access.canReassign(scope, lead),
        activities,
        events,
        mapper.pipeline(activities, events),
        queries.comments(id).stream().map(mapper::comment).toList());
  }

  @Transactional
  public LeadResponse create(UUID actor, CreateLeadRequest request) {
    UUID id =
        leads.createOwnLead(
            actor,
            request.referenceNo(),
            request.clientName(),
            request.customerCategoryId(),
            request.segmentId(),
            request.productId(),
            request.leadTypeId(),
            request.currencyCode(),
            request.amount(),
            request.remarks(),
            LocalDate.now(clock),
            clock.instant(), request.channelId());
    return response(id);
  }

  @Transactional
  public LeadResponse update(UUID actor, UUID id, CreateLeadRequest request) {
    leads.updateDetails(actor, id, request, LocalDate.now(clock), clock.instant());
    return response(id);
  }

  @Transactional
  public ReassignResponse reassign(UUID actor, UUID id, ReassignRequest request) {
    JsonNode node =
        parseJson(
            leads.reassignLeadJson(
                actor, id, request.targetUserId(), request.reason(), clock.instant()));
    return new ReassignResponse(
        "Lead berhasil dipindahkan",
        UUID.fromString(node.path("eventId").asText()),
        UUID.fromString(node.path("previousOwnerUserId").asText()),
        UUID.fromString(node.path("newOwnerUserId").asText()),
        response(id));
  }

  @Transactional
  public BulkReassignResponse reassignBulk(UUID actor, BulkReassignRequest request) {
    String raw =
        leads.reassignLeadsBulkJson(
            actor,
            request.sourceUserId(),
            request.targetUserId(),
            request.reason(),
            LocalDate.now(clock),
            clock.instant());
    try {
      return json.readValue(raw, BulkReassignResponse.class);
    } catch (Exception e) {
      throw new IllegalStateException("Gagal memproses payload bulk reassign dari PostgreSQL.", e);
    }
  }

  @Transactional
  public CommentCreatedResponse comment(UUID actor, UUID id, CommentRequest request) {
    var lead = state(id, true);
    access.requireView(access.scope(actor), lead);
    return new CommentCreatedResponse(leads.comment(id, actor, request.commentText().trim()));
  }

  @Transactional
  public int closeExpired() {
    return leads.closeExpiredLeads(LocalDate.now(clock), clock.instant(), 500);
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

  public static String clean(String value) {
    return value == null || value.isBlank() ? null : value.trim();
  }
}
