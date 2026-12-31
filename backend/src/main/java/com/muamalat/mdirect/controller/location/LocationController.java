package com.muamalat.mdirect.controller.location;

import com.muamalat.mdirect.service.location.ReverseGeocodeService;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import java.util.Map;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;

@RestController
@Validated
@RequestMapping("/api/v1/location")
public class LocationController {
  private final ReverseGeocodeService geocoder;
  public LocationController(ReverseGeocodeService geocoder) { this.geocoder = geocoder; }

  @GetMapping("/reverse-geocode")
  public Map<String, String> reverse(
      @RequestParam @DecimalMin("-90") @DecimalMax("90") double latitude,
      @RequestParam @DecimalMin("-180") @DecimalMax("180") double longitude) {
    String address = geocoder.reverse(latitude, longitude);
    return address == null ? Map.of() : Map.of("displayName", address);
  }
}
