package com.muamalat.mdirect.service.location;

import java.util.concurrent.ConcurrentHashMap;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;

@Service
public class ReverseGeocodeService {
  private final RestClient client;
  private final ConcurrentHashMap<String, String> cache = new ConcurrentHashMap<>();
  private long lastRequestAt;

  public ReverseGeocodeService(
      RestClient.Builder builder,
      @Value("${app.geocoding.nominatim-url:https://nominatim.openstreetmap.org}") String baseUrl) {
    this.client = builder.baseUrl(baseUrl).defaultHeader("User-Agent", "MDirect/1.0 (https://github.com/zerjames/mdirectv3)")
        .defaultHeader("Accept-Language", "id").build();
  }

  public String reverse(double latitude, double longitude) {
    String key = String.format(java.util.Locale.ROOT, "%.5f,%.5f", latitude, longitude);
    String cached = cache.get(key);
    if (cached != null) return cached;
    try {
      synchronized (this) {
        cached = cache.get(key);
        if (cached != null) return cached;
        long wait = 1_100 - (System.currentTimeMillis() - lastRequestAt);
        if (wait > 0) Thread.sleep(wait);
        String address = client.get().uri(uri -> uri.path("/reverse").queryParam("format", "jsonv2")
            .queryParam("lat", latitude).queryParam("lon", longitude).build()).retrieve()
            .body(String.class);
        lastRequestAt = System.currentTimeMillis();
        if (address == null || address.isBlank()) return null;
        var json = new com.fasterxml.jackson.databind.ObjectMapper().readTree(address);
        String displayName = json.path("display_name").asText(null);
        if (displayName != null && !displayName.isBlank()) {
          if (cache.size() > 2_000) cache.clear();
          cache.put(key, displayName);
        }
        return displayName;
      }
    } catch (InterruptedException interrupted) {
      Thread.currentThread().interrupt();
      return null;
    } catch (Exception ignored) {
      return null;
    }
  }
}
