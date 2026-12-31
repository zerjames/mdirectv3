package com.muamalat.mdirect.repository.report;

import static com.muamalat.mdirect.repository.JdbcRows.date;

import com.muamalat.mdirect.model.organization.AccessScope;
import com.muamalat.mdirect.model.report.ReportRow;
import com.muamalat.mdirect.model.report.ReportSummary;
import com.muamalat.mdirect.repository.lead.LeadScopeSql;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class ReportRepository {
  private static final String SELECT_COLUMNS = """
SELECT l.record_date::text AS record_date,l.sales_account,l.upline,l.reference_no,l.client_name,l.leads_type,
       l.activity,l.result,l.created_date::text AS created_date,l.expired_date::text AS expired_date,
       l.close_date::text AS close_date,l.product,l.product_category,l.amount,l.status,l.aging,l.remarks
""";
  private static final String CORE_FROM = " FROM v_leads_report l ";
  private static final String ORDER_BY = " ORDER BY l.sales_account ASC,l.created_at DESC,l.lead_id ASC";

  private static final RowMapper<ReportRow> ROW_MAPPER =
      (r, n) ->
          new ReportRow(
              date(r, "record_date"),
              r.getString("sales_account"),
              r.getString("upline"),
              r.getString("reference_no"),
              r.getString("client_name"),
              r.getString("leads_type"),
              r.getString("activity"),
              r.getString("result"),
              date(r, "created_date"),
              date(r, "expired_date"),
              date(r, "close_date"),
              r.getString("product"),
              r.getString("product_category"),
              r.getBigDecimal("amount"),
              r.getString("status"),
              r.getInt("aging"),
              r.getString("remarks"));

  private final NamedParameterJdbcTemplate jdbc;

  public ReportRepository(NamedParameterJdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  public List<ReportRow> leads(
      AccessScope scope,
      LocalDate today,
      LocalDate startDate,
      LocalDate endDate,
      UUID leadTypeId,
      UUID rmUserId) {
    return leads(scope, today, startDate, endDate, leadTypeId, null, rmUserId);
  }

  public List<ReportRow> leads(
      AccessScope scope,
      LocalDate today,
      LocalDate startDate,
      LocalDate endDate,
      UUID leadTypeId,
      String leadsType,
      UUID rmUserId) {
    var filter = buildFilter(scope, today, startDate, endDate, leadTypeId, leadsType, rmUserId);
    String sql = SELECT_COLUMNS + CORE_FROM + filter.whereSql() + ORDER_BY;
    return jdbc.query(sql, filter.params(), ROW_MAPPER);
  }

  public List<ReportRow> leadsPage(
      AccessScope scope,
      LocalDate today,
      LocalDate startDate,
      LocalDate endDate,
      UUID leadTypeId,
      String leadsType,
      UUID rmUserId,
      int page,
      int size) {
    var filter = buildFilter(scope, today, startDate, endDate, leadTypeId, leadsType, rmUserId);
    filter.params().addValue("limit", size).addValue("offset", (long) page * size);
    String sql =
        SELECT_COLUMNS
            + CORE_FROM
            + filter.whereSql()
            + ORDER_BY
            + " LIMIT :limit OFFSET :offset";
    return jdbc.query(sql, filter.params(), ROW_MAPPER);
  }

  public ReportSummary summary(
      AccessScope scope,
      LocalDate today,
      LocalDate startDate,
      LocalDate endDate,
      UUID leadTypeId,
      String leadsType,
      UUID rmUserId) {
    var filter = buildFilter(scope, today, startDate, endDate, leadTypeId, leadsType, rmUserId);
    String sql =
        """
SELECT COUNT(*) AS total_rows,COALESCE(SUM(l.amount) FILTER (WHERE l.is_pipeline_amount),0) AS total_amount
""" + CORE_FROM + filter.whereSql();
    var result =
        jdbc.queryForObject(
            sql,
            filter.params(),
            (r, n) -> {
              BigDecimal sum = r.getBigDecimal("total_amount");
              return new ReportSummary(
                  r.getLong("total_rows"), sum == null ? BigDecimal.ZERO : sum);
            });
    return result == null ? new ReportSummary(0L, BigDecimal.ZERO) : result;
  }

  private FilterQuery buildFilter(
      AccessScope scope,
      LocalDate today,
      LocalDate startDate,
      LocalDate endDate,
      UUID leadTypeId,
      String leadsType,
      UUID rmUserId) {
    var params = LeadScopeSql.parameters(scope);
    var where = new StringBuilder("WHERE ").append(LeadScopeSql.condition(scope));
    if (endDate != null) {
      where.append(" AND (l.created_at AT TIME ZONE 'Asia/Jakarta')::date <= :endDate");
      params.addValue("endDate", endDate);
    }
    if (startDate != null) {
      where.append(
          " AND (l.status_class_code IN ('OPEN','PENDING') OR l.effective_close_date >= :startDate)");
      params.addValue("startDate", startDate);
    }
    if (leadTypeId != null) {
      where.append(" AND l.lead_type_id = :leadTypeId");
      params.addValue("leadTypeId", leadTypeId);
    }
    if (leadsType != null && !leadsType.isBlank()) {
      where.append(" AND (LOWER(l.lead_type_code) = LOWER(:leadsType) OR LOWER(l.leads_type) = LOWER(:leadsType))");
      params.addValue("leadsType", leadsType.trim());
    }
    if (rmUserId != null) {
      where.append(" AND l.assigned_to_user_id = :rmUserId");
      params.addValue("rmUserId", rmUserId);
    }
    return new FilterQuery(where.toString(), params);
  }

  private record FilterQuery(String whereSql, MapSqlParameterSource params) {}
}
