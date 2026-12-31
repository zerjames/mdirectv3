package com.muamalat.mdirect.repository.lead;

import static com.muamalat.mdirect.jooq.generated.Tables.*;

import com.muamalat.mdirect.model.lead.*;
import com.muamalat.mdirect.repository.PgErrors;
import java.math.BigDecimal;
import java.sql.Types;
import java.time.*;
import java.util.*;
import org.jooq.DSLContext;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.namedparam.*;
import org.springframework.stereotype.Repository;

@Repository
public class LeadRepository {
  private final DSLContext dsl;
  private final NamedParameterJdbcTemplate jdbc;

  public LeadRepository(DSLContext dsl, NamedParameterJdbcTemplate jdbc) {
    this.dsl = dsl;
    this.jdbc = jdbc;
  }

  public Optional<LeadState> state(UUID id, boolean lock) {
    var query = dsl.selectFrom(LEADS).where(LEADS.ID.eq(id));
    var row = lock ? query.forUpdate().fetchOptional() : query.fetchOptional();
    return row.map(
        r -> {
          String statusClass =
              dsl.select(STATUS_CLASSES.CODE)
                  .from(STATUSES)
                  .join(STATUS_CLASSES)
                  .on(STATUS_CLASSES.ID.eq(STATUSES.STATUS_CLASS_ID))
                  .where(STATUSES.ID.eq(r.get(LEADS.CURRENT_STATUS_ID)))
                  .fetchOne(STATUS_CLASSES.CODE);
          return new LeadState(
              r.get(LEADS.ID),
              r.get(LEADS.ASSIGNED_TO_USER_ID),
              r.get(LEADS.ORGANIZATION_UNIT_ID),
              r.get(LEADS.CURRENT_STATUS_ID),
              statusClass,
              r.get(LEADS.DUE_DATE),
              r.get(LEADS.EXPIRED_DATE));
        });
  }

  public UUID createOwnLead(
      UUID actor,
      String referenceNo,
      String clientName,
      String customerCategoryKey,
      String segmentKey,
      String productKey,
      String leadTypeKey,
      String currencyCode,
      BigDecimal amount,
      String remarks,
      LocalDate today,
      Instant now, UUID channelId) {
    var params =
        new MapSqlParameterSource()
            .addValue("actor", actor, Types.OTHER)
            .addValue("channel", channelId, Types.OTHER)
            .addValue("referenceNo", referenceNo, Types.VARCHAR)
            .addValue("clientName", clientName, Types.VARCHAR)
            .addValue("categoryKey", customerCategoryKey, Types.VARCHAR)
            .addValue("segmentKey", segmentKey, Types.VARCHAR)
            .addValue("productKey", productKey, Types.VARCHAR)
            .addValue("leadTypeKey", leadTypeKey, Types.VARCHAR)
            .addValue("currencyCode", currencyCode, Types.VARCHAR)
            .addValue("amount", amount == null ? BigDecimal.ZERO : amount, Types.NUMERIC)
            .addValue("remarks", remarks, Types.VARCHAR)
            .addValue("today", today, Types.DATE)
            .addValue("now", now.atOffset(ZoneOffset.UTC), Types.TIMESTAMP_WITH_TIMEZONE);
    try {
      String id =
          jdbc.queryForObject(
              "SELECT fn_create_own_lead_with_channel(:actor, :referenceNo, :clientName, :categoryKey,"
                  + " :segmentKey, :productKey, :leadTypeKey, :currencyCode, :amount, :remarks,"
                  + " :today, :now, :channel)::text",
              params,
              String.class);
      return UUID.fromString(id);
    } catch (DataAccessException e) {
      throw PgErrors.translate(e);
    }
  }

  public void updateDetails(UUID actor, UUID leadId, com.muamalat.mdirect.dto.request.lead.CreateLeadRequest request, LocalDate today, Instant now) {
    try {
      jdbc.queryForObject(
          "SELECT fn_update_lead_details(:actor,:leadId,:referenceNo,:clientName,:category,:segment,:product,:channel,:amount,:currency,:remarks,:today,:now)::text",
          new MapSqlParameterSource().addValue("actor", actor, Types.OTHER)
              .addValue("leadId", leadId, Types.OTHER)
              .addValue("referenceNo", request.referenceNo(), Types.VARCHAR)
              .addValue("clientName", request.clientName(), Types.VARCHAR)
              .addValue("category", request.customerCategoryId(), Types.OTHER)
              .addValue("segment", request.segmentId(), Types.OTHER)
              .addValue("product", request.productId(), Types.OTHER)
              .addValue("channel", request.channelId(), Types.OTHER)
              .addValue("amount", request.amount(), Types.NUMERIC)
              .addValue("currency", request.currencyCode(), Types.VARCHAR)
              .addValue("remarks", request.remarks(), Types.VARCHAR)
              .addValue("today", today, Types.DATE)
              .addValue("now", now.atOffset(ZoneOffset.UTC), Types.TIMESTAMP_WITH_TIMEZONE),
          String.class);
    } catch (DataAccessException e) {
      throw PgErrors.translate(e);
    }
  }

  public String reassignLeadJson(
      UUID actor, UUID leadId, String targetUserKey, String reason, Instant now) {
    var params =
        new MapSqlParameterSource()
            .addValue("actor", actor, Types.OTHER)
            .addValue("leadId", leadId, Types.OTHER)
            .addValue("targetKey", targetUserKey, Types.VARCHAR)
            .addValue("reason", reason, Types.VARCHAR)
            .addValue("now", now.atOffset(ZoneOffset.UTC), Types.TIMESTAMP_WITH_TIMEZONE);
    try {
      return jdbc.queryForObject(
          "SELECT fn_reassign_lead(:actor, :leadId, :targetKey, :reason, :now)::text",
          params,
          String.class);
    } catch (DataAccessException e) {
      throw PgErrors.translate(e);
    }
  }

  public String reassignLeadsBulkJson(
      UUID actor,
      String sourceUserKey,
      String targetUserKey,
      String reason,
      LocalDate today,
      Instant now) {
    var params =
        new MapSqlParameterSource()
            .addValue("actor", actor, Types.OTHER)
            .addValue("sourceKey", sourceUserKey, Types.VARCHAR)
            .addValue("targetKey", targetUserKey, Types.VARCHAR)
            .addValue("reason", reason, Types.VARCHAR)
            .addValue("today", today, Types.DATE)
            .addValue("now", now.atOffset(ZoneOffset.UTC), Types.TIMESTAMP_WITH_TIMEZONE);
    try {
      return jdbc.queryForObject(
          "SELECT fn_reassign_leads_bulk(:actor, :sourceKey, :targetKey, :reason, :today, :now)::text",
          params,
          String.class);
    } catch (DataAccessException e) {
      throw PgErrors.translate(e);
    }
  }

  public int closeExpiredLeads(LocalDate today, Instant now, int limit) {
    var params =
        new MapSqlParameterSource()
            .addValue("today", today, Types.DATE)
            .addValue("now", now.atOffset(ZoneOffset.UTC), Types.TIMESTAMP_WITH_TIMEZONE)
            .addValue("limit", limit, Types.INTEGER);
    try {
      Integer count =
          jdbc.queryForObject(
              "SELECT fn_close_expired_leads(:today, :now, :limit)", params, Integer.class);
      return count == null ? 0 : count;
    } catch (DataAccessException e) {
      throw PgErrors.translate(e);
    }
  }

  public UUID comment(UUID lead, UUID author, String text) {
    return dsl.insertInto(LEAD_COMMENTS)
        .set(LEAD_COMMENTS.LEAD_ID, lead)
        .set(LEAD_COMMENTS.AUTHOR_USER_ID, author)
        .set(LEAD_COMMENTS.BODY, text)
        .returning(LEAD_COMMENTS.ID)
        .fetchOne()
        .get(LEAD_COMMENTS.ID);
  }
}
