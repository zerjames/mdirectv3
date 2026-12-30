package com.muamalat.mdirect.controller.attendance;

import com.fasterxml.jackson.databind.JsonNode;
import com.muamalat.mdirect.service.attendance.CalendarService;
import java.time.LocalDate;
import java.util.UUID;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/calendar")
public class CalendarController {
  private final CalendarService service;
  public CalendarController(CalendarService service) { this.service=service; }
  @GetMapping
  public JsonNode calendar(Authentication actor,
      @RequestParam(required=false) @DateTimeFormat(iso=DateTimeFormat.ISO.DATE) LocalDate startDate,
      @RequestParam(required=false) @DateTimeFormat(iso=DateTimeFormat.ISO.DATE) LocalDate endDate) {
    return service.calendar(UUID.fromString(actor.getName()),startDate,endDate);
  }
}
