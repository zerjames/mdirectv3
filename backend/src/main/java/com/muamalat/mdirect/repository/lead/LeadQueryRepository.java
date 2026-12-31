package com.muamalat.mdirect.repository.lead;

import com.muamalat.mdirect.model.activity.ActivityView;
import com.muamalat.mdirect.model.lead.*;
import com.muamalat.mdirect.model.organization.AccessScope;
import java.sql.Types;
import java.time.*;
import java.util.*;
import org.springframework.jdbc.core.namedparam.*;
import org.springframework.stereotype.Repository;

@Repository
public class LeadQueryRepository {
  private final NamedParameterJdbcTemplate jdbc;
  private static final String BASE_SQL =
      """
SELECT lead_id::text AS "leadId", customer_id::text AS "customerId",
       customer_category_id::text AS "customerCategoryId", segment_id::text AS "segmentId", product_id::text AS "productId",
       customer_avatar_object_key AS "customerAvatarObjectKey", reference_no AS "referenceNo", client_name AS "clientName",
       customer_category AS "customerCategory", customer_category_code AS "customerCategoryCode",
       leads_type AS "leadsType", lead_type_code AS "leadTypeCode", source, source_code AS "sourceCode",
       source_lead_id::text AS "sourceLeadId", channel_id::text AS "channelId", channel, channel_code AS "channelCode",
       segment, segment_code AS "segmentCode",
       product, product_code AS "productCode",
       product_group_id::text AS "productGroupId", product_group_code AS "productGroupCode", product_group AS "productGroup",
       organization_unit_id::text AS "unitId", unit_code AS "unitCode",
       unit_name AS "unitName", unit_region AS "unitRegion", amount, currency_code AS "currencyCode", status,
       status_class_code AS "statusClassCode", status_code AS "statusCode", status_name AS "statusName",
       due_date::text AS "dueDate", expired_date::text AS "expiredDate", closed_at AS "closedAt", remarks,
       assigned_to_user_id::text AS "ownerUserId", owner_sales_account AS "ownerSalesAccount", owner_name AS "ownerName",
       actioned_today AS "actionedToday", last_visit_location AS "lastVisitLocation", last_visit_lat AS "lastVisitLat",
       last_visit_lng AS "lastVisitLng", last_activity_summary AS "lastActivitySummary", photo_count AS "photoCount",
       comment_count AS "commentCount", closed_result AS "closedResult", created_at AS "createdAt", is_overdue AS "isOverdue",
       is_closed_by_system AS "isClosedBySystem"
FROM v_leads_enriched
""";

  public LeadQueryRepository(NamedParameterJdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  public List<LeadView> list(
      AccessScope scope,
      UUID owner,
      String status,
      String reference,
      String client,
      LocalDate today) {
    var params = new MapSqlParameterSource("owners", scope.ownerIds());
    StringBuilder query =
        new StringBuilder(BASE_SQL).append(" l WHERE (l.assigned_to_user_id IN (:owners)");
    if (!scope.unitIds().isEmpty()) {
      query.append(" OR l.organization_unit_id IN (:units)");
      params.addValue("units", scope.unitIds());
    }
    query.append(")");
    if (owner != null) {
      query.append(" AND l.assigned_to_user_id=:owner");
      params.addValue("owner", owner);
    }
    if (status != null && !status.isBlank() && !status.equalsIgnoreCase("ALL")) {
      String code = status.toUpperCase(Locale.ROOT);
      if (code.equals("CLOSED")) query.append(" AND l.status_class_code IN ('CLOSED_WON','CLOSED_LOST','CLOSED_BY_SYSTEM')");
      else if (code.equals("ACTIVE")) query.append(" AND l.status_class_code IN ('OPEN','PENDING')");
      else {
        query.append(" AND l.status_class_code=:status");
        params.addValue("status", code);
      }
    }
    if (reference != null && !reference.isBlank()) {
      query.append(" AND l.reference_no ILIKE :reference");
      params.addValue("reference", "%" + reference.trim() + "%");
    }
    if (client != null && !client.isBlank()) {
      query.append(" AND l.client_name ILIKE :client");
      params.addValue("client", "%" + client.trim() + "%");
    }
    query.append(" ORDER BY l.due_date ASC NULLS LAST,l.lead_id DESC");
    return jdbc.query(query.toString(), params, LeadRows::lead);
  }

  public Optional<LeadView> detail(UUID id, LocalDate today) {
    return jdbc
        .query(BASE_SQL + " l WHERE l.lead_id=:id", Map.of("id", id), LeadRows::lead)
        .stream()
        .findFirst();
  }

  public List<ActivityView> activities(UUID id) {
    return jdbc.query(
        """
        SELECT lead_activity_id::text AS "leadActivityId", lead_id::text AS "leadId",
               actor_nik AS "actorNik", actor_name AS "actorName", activity_type_code AS "activityTypeCode",
               activity_type AS "activityType", status_code AS "statusCode", activity_result AS "activityResult",
               status_after AS "statusAfter", status_class_code AS "statusClassCode",
               next_action_date::text AS "nextActionDate", remarks, photo_keys AS "photoKeys",
               visit_location AS "visitLocation", visit_lat AS "visitLat", visit_lng AS "visitLng",
               occurred_at AS "occurredAt", created_at AS "createdAt"
        FROM v_lead_activity_details WHERE lead_id=:id ORDER BY occurred_at,created_at,lead_activity_id
        """,
        Map.of("id", id),
        LeadRows::activity);
  }

  public List<LeadEventView> events(UUID id) {
    return jdbc.query(
        """
        SELECT event_id::text AS "eventId", lead_id::text AS "leadId", event_type_code AS "eventTypeCode",
               event_type_name AS "eventTypeName", actor_nik AS "actorNik", actor_name AS "actorName",
               previous_owner_name AS "previousOwnerName", previous_owner_sales_account AS "previousOwnerSalesAccount",
               new_owner_name AS "newOwnerName", new_owner_sales_account AS "newOwnerSalesAccount",
               new_status_name AS "newStatusName", status_after AS "statusAfter", remarks,
               occurred_at AS "occurredAt", created_at AS "createdAt"
        FROM v_lead_event_details WHERE lead_id=:id ORDER BY occurred_at,created_at,event_id
        """,
        Map.of("id", id),
        LeadRows::event);
  }

  public List<CommentView> comments(UUID id) {
    return jdbc.query(
        """
        SELECT lead_comment_id::text AS "leadCommentId", lead_id::text AS "leadId",
               author_nik AS "authorNik", author_name AS "authorName", author_role AS "authorRole",
               comment_text AS "commentText", created_at AS "createdAt"
        FROM v_lead_comment_details WHERE lead_id=:id ORDER BY created_at DESC,lead_comment_id DESC
        """,
        Map.of("id", id),
        LeadRows::comment);
  }

  public List<LeadView> selection(UUID actor,String query,UUID customer,List<UUID> ids,int page,int size,LocalDate today) {
    var params=new MapSqlParameterSource().addValue("actor",actor,Types.OTHER)
        .addValue("query",query==null?"":query.trim(),Types.VARCHAR).addValue("customer",customer,Types.OTHER)
        .addValue("today",today,Types.DATE).addValue("offset",page*size).addValue("limit",size+1);
    String idFilter="";
    if(ids!=null && !ids.isEmpty()) { params.addValue("ids",ids); idFilter=" AND l.lead_id IN (:ids)"; }
    String sql="WITH eligible AS ("+BASE_SQL+" l WHERE l.assigned_to_user_id=:actor AND l.status_class_code IN ('OPEN','PENDING') AND (l.due_date IS NULL OR l.due_date>=:today) AND (l.expired_date IS NULL OR l.expired_date>=:today) AND (CAST(:customer AS uuid) IS NULL OR l.customer_id=:customer)"+idFilter+")"
        + " , matched AS (SELECT \"customerId\",min(\"clientName\") AS name FROM eligible WHERE (\"clientName\" || ' ' || \"referenceNo\" || ' ' || product || ' ' || segment) ILIKE '%' || :query || '%' GROUP BY \"customerId\" ORDER BY name,\"customerId\" OFFSET :offset LIMIT :limit)"
        + " SELECT e.* FROM eligible e JOIN matched m ON m.\"customerId\"=e.\"customerId\" ORDER BY m.name,e.\"customerId\",e.\"actionedToday\",e.\"dueDate\",e.\"leadId\"";
    return jdbc.query(sql,params,LeadRows::lead);
  }

  public String leadsBoardJson(
      UUID actor,
      String scope,
      UUID memberId,
      String quickFilter,
      String status,
      String source,
      String search,
      String datePreset,
      LocalDate startDate,
      LocalDate endDate,
      String groupBy,
      String sort,
      LocalDate today, String channel) {
    var params =
        new MapSqlParameterSource()
            .addValue("actor", actor, Types.OTHER)
            .addValue("channel", channel, Types.VARCHAR)
            .addValue("scope", scope, Types.VARCHAR)
            .addValue("memberId", memberId, Types.OTHER)
            .addValue("quickFilter", quickFilter, Types.VARCHAR)
            .addValue("status", status, Types.VARCHAR)
            .addValue("source", source, Types.VARCHAR)
            .addValue("search", search, Types.VARCHAR)
            .addValue("datePreset", datePreset, Types.VARCHAR)
            .addValue("startDate", startDate, Types.DATE)
            .addValue("endDate", endDate, Types.DATE)
            .addValue("groupBy", groupBy, Types.VARCHAR)
            .addValue("sort", sort, Types.VARCHAR)
            .addValue("today", today, Types.DATE);
    return jdbc.queryForObject(
        "SELECT fn_leads_board(:actor, :scope, :memberId, :quickFilter, :status, :source, :search,"
            + " :datePreset, :startDate, :endDate, :groupBy, :sort, :today, :channel)::text",
        params,
        String.class);
  }
}
