package com.muamalat.mdirect.service.activity;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.muamalat.mdirect.dto.request.activity.FollowUpRequest;
import com.muamalat.mdirect.dto.request.activity.BatchActivityRequest;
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
    var batch = new BatchActivityRequest(request.activityType(), request.remarks(), request.visitLat(),
        request.visitLng(), request.visitLocation(), List.of(new BatchActivityRequest.Result(id,
        request.activityResult(), request.nextActionDate(), request.remarks())));
    var result = submitBatch(actor,batch,files);
    return new FollowUpResponse("Follow up berhasil disimpan", new FollowUpResult(
        UUID.fromString(result.path("activityId").asText()),result.path("results").get(0).path("status").asText(),
        json.convertValue(result.path("photoKeys"), new com.fasterxml.jackson.core.type.TypeReference<List<String>>() {})));
  }

  public JsonNode submitBatch(UUID actor, BatchActivityRequest request, List<MultipartFile> files) {
    Double lat=request.latitude(), lng=request.longitude();
    if ((lat!=null && !Double.isFinite(lat)) || (lng!=null && !Double.isFinite(lng)))
      throw BusinessException.badRequest("Koordinat lokasi tidak valid.");
    String results=encode(request.results());
    LocalDate today=LocalDate.now(clock);
    activities.batch(actor,request.activityTypeId(),request.description(),results,"[]",request.locationName(),lat,lng,today,clock.instant(),true);
    var keys=storage.upload(files,"activities",true);
    try {
      return transaction.execute(tx -> parseJson(activities.batch(actor,request.activityTypeId(),request.description(),
          results,encode(keys),request.locationName(),lat,lng,today,clock.instant(),false)));
    } catch(RuntimeException e) { storage.cleanup(keys); throw e; }
  }

  private String encode(Object value) {
    try { return json.writeValueAsString(value); }
    catch(Exception e) { throw new IllegalStateException("Gagal memproses aktivitas.",e); }
  }

  private JsonNode parseJson(String raw) {
    try {
      return json.readTree(raw == null ? "{}" : raw);
    } catch (Exception e) {
      throw new IllegalStateException("Gagal memproses payload follow-up dari PostgreSQL.", e);
    }
  }
}
