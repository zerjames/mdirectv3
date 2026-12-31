package com.muamalat.mdirect.service.attendance;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.muamalat.mdirect.repository.attendance.HolidaySyncRepository;
import com.muamalat.mdirect.repository.attendance.HolidaySyncRepository.Holiday;
import java.net.URI;
import java.time.LocalDate;
import java.util.ArrayList;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;

@Service
public class HolidayCalendarSyncService {
  private final RestClient client;
  private final ObjectMapper json;
  private final HolidaySyncRepository repository;

  public HolidayCalendarSyncService(RestClient.Builder builder, ObjectMapper json, HolidaySyncRepository repository,
      @Value("${app.calendar.api-url:https://refnusa.dev}") String baseUrl) {
    this.client = builder.baseUrl(baseUrl).build(); this.json = json; this.repository = repository;
  }

  public int syncYear(int year) {
    String payload = client.get().uri("/v1/holidays?year={year}", year).retrieve().body(String.class);
    JsonNode root;
    try {
      root = json.readTree(payload);
    } catch (com.fasterxml.jackson.core.JsonProcessingException error) {
      throw new IllegalArgumentException("Invalid holiday response for " + year, error);
    }
    if (root.path("year").asInt(-1) != year || !root.path("holidays").isArray()) throw new IllegalArgumentException("Invalid holiday data for " + year);
    String sourceUrl = root.path("source_url").asText("");
    URI source = URI.create(sourceUrl);
    if (!"https".equalsIgnoreCase(source.getScheme()) || source.getHost() == null) throw new IllegalArgumentException("Invalid holiday data for " + year);
    var rows = new ArrayList<Holiday>();
    for (JsonNode item : root.path("holidays")) {
      LocalDate date = LocalDate.parse(item.path("date").asText());
      String name = item.path("name").asText("").trim();
      String type = item.path("type").asText("").trim().toLowerCase(java.util.Locale.ROOT);
      String kind = switch (type) {
        case "libur_nasional" -> "NATIONAL_HOLIDAY";
        case "cuti_bersama" -> "COLLECTIVE_LEAVE";
        default -> null;
      };
      if (date.getYear() != year || name.isBlank() || kind == null) throw new IllegalArgumentException("Invalid holiday data for " + year);
      rows.add(new Holiday(java.sql.Date.valueOf(date), kind, name, sourceUrl));
    }
    if (rows.isEmpty()) throw new IllegalArgumentException("Invalid holiday data for " + year);
    repository.replaceYear(year, sourceUrl, rows);
    return rows.size();
  }
}
