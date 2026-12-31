package com.muamalat.mdirect.service.attendance;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.muamalat.mdirect.repository.attendance.HolidaySyncRepository;
import com.muamalat.mdirect.repository.attendance.HolidaySyncRepository.Holiday;
import java.net.URI;
import java.time.LocalDate;
import java.util.ArrayList;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;

@Service
public class HolidayCalendarSyncService {
  private static final Logger log = LoggerFactory.getLogger(HolidayCalendarSyncService.class);
  private final RestClient client;
  private final ObjectMapper json;
  private final HolidaySyncRepository repository;

  public HolidayCalendarSyncService(RestClient.Builder builder, ObjectMapper json, HolidaySyncRepository repository,
      @Value("${app.calendar.api-url:https://refnusa.dev}") String baseUrl) {
    this.client = builder.baseUrl(baseUrl).build(); this.json = json; this.repository = repository;
  }

  @Scheduled(initialDelayString = "${app.calendar.initial-delay:30000}", fixedDelayString = "${app.calendar.refresh-delay:86400000}")
  public void syncCurrentAndNextYear() {
    int year = LocalDate.now(java.time.ZoneId.of("Asia/Jakarta")).getYear();
    syncYear(year); syncYear(year + 1);
  }

  void syncYear(int year) {
    try {
      String payload = client.get().uri("/v1/holidays?year={year}", year).retrieve().body(String.class);
      JsonNode root = json.readTree(payload);
      if (root.path("year").asInt(-1) != year || !root.path("holidays").isArray()) return;
      String sourceUrl = root.path("source_url").asText("");
      URI source = URI.create(sourceUrl);
      if (!"https".equalsIgnoreCase(source.getScheme()) || source.getHost() == null) return;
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
        if (date.getYear() != year || name.isBlank() || kind == null) return;
        rows.add(new Holiday(java.sql.Date.valueOf(date), kind, name, sourceUrl));
      }
      if (rows.isEmpty()) return;
      repository.replaceYear(year, sourceUrl, rows);
      log.info("Synced {} Indonesian holidays for {}", rows.size(), year);
    } catch (Exception error) {
      log.warn("Indonesian holiday sync failed for {}: {}", year, error.getMessage());
    }
  }
}
