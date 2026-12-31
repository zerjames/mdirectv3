package com.muamalat.mdirect.controller.lead;

import com.fasterxml.jackson.databind.JsonNode;
import com.muamalat.mdirect.dto.request.activity.BatchActivityRequest;
import com.muamalat.mdirect.service.activity.ActivityService;
import jakarta.validation.Valid;
import java.util.*;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/v1/activities")
public class ActivityController {
  private final ActivityService service;
  public ActivityController(ActivityService service) { this.service=service; }
  @PostMapping(consumes="multipart/form-data")
  public JsonNode submit(Authentication actor, @Valid @RequestPart("data") BatchActivityRequest data,
                         @RequestPart(required=false) List<MultipartFile> photos) {
    return service.submitBatch(UUID.fromString(actor.getName()), data, photos == null ? List.of() : photos);
  }
}
