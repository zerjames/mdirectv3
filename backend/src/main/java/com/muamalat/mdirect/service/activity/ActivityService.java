package com.muamalat.mdirect.service.activity;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.muamalat.mdirect.dto.request.activity.FollowUpRequest;
import com.muamalat.mdirect.dto.response.activity.*;
import com.muamalat.mdirect.exception.BusinessException;
import com.muamalat.mdirect.repository.activity.ActivityRepository;
import com.muamalat.mdirect.service.storage.StorageService;
import java.time.*;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.multipart.MultipartFile;

@Service
public class ActivityService {
  private final ActivityRepository activities;
  private final StorageService storage;
  private final TransactionTemplate transaction;
  private final ObjectMapper json;
  private final Clock clock;

  public ActivityService(
      ActivityRepository activities,
      StorageService storage,
      PlatformTransactionManager manager,
      ObjectMapper json,
      Clock clock) {
    this.activities = activities;
    this.storage = storage;
    this.transaction = new TransactionTemplate(manager);
    this.json = json;
    this.clock = clock;
  }

  public FollowUpResponse submit(
      UUID actor, UUID id, FollowUpRequest request, List<MultipartFile> files) {
    Double lat = request.visitLat(), lng = request.visitLng();
    if ((lat != null && !Double.isFinite(lat)) || (lng != null && !Double.isFinite(lng))) {
      throw BusinessException.badRequest("Koordinat lokasi tidak valid.");
    }
    LocalDate today = LocalDate.now(clock);
    // Preflight validation in PostgreSQL before writing any objects to MinIO
    activities.validateFollowUpPreflight(
        actor, id, request.activityType(), request.activityResult(), lat, lng, today);

    var keys = storage.upload(files, "activities", true);
    try {
      return transaction.execute(
          tx -> {
            String raw =
                activities.submitFollowUpJson(
                    actor,
                    id,
                    request.activityType(),
                    request.activityResult(),
                    request.nextActionDate(),
                    request.remarks(),
                    keys,
                    request.visitLocation(),
                    lat,
                    lng,
                    today,
                    clock.instant());
            JsonNode res = parseJson(raw);
            return new FollowUpResponse(
                "Follow up berhasil disimpan",
                new FollowUpResult(
                    UUID.fromString(res.path("activityId").asText()),
                    res.path("statusAfter").asText("Open"),
                    keys));
          });
    } catch (RuntimeException e) {
      storage.cleanup(keys);
      throw e;
    }
  }

  private JsonNode parseJson(String raw) {
    try {
      return json.readTree(raw == null ? "{}" : raw);
    } catch (Exception e) {
      throw new IllegalStateException("Gagal memproses payload follow-up dari PostgreSQL.", e);
    }
  }
}
