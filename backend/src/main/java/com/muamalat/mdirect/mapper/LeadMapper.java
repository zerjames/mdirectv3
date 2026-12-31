package com.muamalat.mdirect.mapper;

import com.muamalat.mdirect.dto.response.activity.ActivityResponse;
import com.muamalat.mdirect.dto.response.lead.*;
import com.muamalat.mdirect.model.activity.ActivityView;
import com.muamalat.mdirect.model.lead.*;
import com.muamalat.mdirect.service.storage.StorageService;
import java.util.*;
import org.springframework.stereotype.Component;

@Component
public class LeadMapper {
  private final StorageService storage;

  public LeadMapper(StorageService storage) {
    this.storage = storage;
  }

  public LeadResponse response(LeadView v) {
    return new LeadResponse(
        v.leadId(),
        v.customerId(),
        v.customerCategoryId(),
        v.segmentId(),
        v.productId(),
        v.referenceNo(),
        v.clientName(),
        v.customerCategory(),
        v.customerCategoryCode(),
        v.leadsType(),
        v.leadTypeCode(),
        v.source() == null ? "Belum ditentukan" : v.source(),
        v.sourceCode(),
        v.segment(),
        v.segmentCode(),
        v.product(),
        v.productCode(),
        v.productGroupId(),
        v.productGroupCode(),
        v.productGroup(),
        v.unitId(),
        v.unitCode(),
        v.unitName(),
        v.unitRegion(),
        v.amount(),
        v.currencyCode(),
        v.status(),
        v.statusClassCode(),
        v.statusCode(),
        v.statusName(),
        v.dueDate(),
        v.expiredDate(),
        v.closedAt(),
        v.remarks(),
        v.ownerUserId(),
        v.ownerSalesAccount(),
        v.ownerName(),
        v.actionedToday(),
        v.lastVisitLocation(),
        v.lastVisitLat(),
        v.lastVisitLng(),
        v.lastActivitySummary(),
        v.photoCount(),
        v.commentCount(),
        v.closedResult(),
        v.createdAt(),
        v.isOverdue(),
        v.isClosedBySystem(), v.channelId(), v.channel(), v.channelCode(), v.sourceLeadId(), storage.url(v.customerAvatarObjectKey()));
  }

  public com.fasterxml.jackson.databind.JsonNode customerPhotos(com.fasterxml.jackson.databind.JsonNode node) {
    var cache=new HashMap<String,String>();
    enrich(node,cache);
    return node;
  }
  private void enrich(com.fasterxml.jackson.databind.JsonNode node,Map<String,String> cache) {
    if(node.isObject()) {
      var object=(com.fasterxml.jackson.databind.node.ObjectNode)node;
      var key=object.remove("customerAvatarObjectKey");
      if(key!=null) { String value=key.isNull()?null:key.asText();
        object.put("customerPhotoUrl",value==null?null:cache.computeIfAbsent(value,storage::url)); }
    }
    if(node.isContainerNode()) node.forEach(child -> enrich(child,cache));
  }

  public ActivityResponse activity(ActivityView v) {
    var urls = storage.urls(v.photoKeys());
    return new ActivityResponse(
        v.leadActivityId(),
        v.leadId(),
        v.actorNik(),
        v.actorName(),
        v.activityTypeCode(),
        v.activityType(),
        v.statusCode(),
        v.activityResult(),
        v.statusAfter(),
        v.statusClassCode(),
        v.nextActionDate(),
        v.remarks(),
        v.photoKeys(),
        v.visitLocation(),
        v.visitLat(),
        v.visitLng(),
        v.occurredAt(),
        v.createdAt(),
        urls,
        urls.isEmpty() ? null : urls.getFirst(),
        v.photoKeys().isEmpty() ? null : StorageService.fileName(v.photoKeys().getFirst()));
  }

  public LeadEventResponse event(LeadEventView v) {
    return new LeadEventResponse(
        v.eventId(),
        v.leadId(),
        v.eventTypeCode(),
        v.eventTypeName(),
        v.actorNik(),
        v.actorName(),
        v.previousOwnerName(),
        v.previousOwnerSalesAccount(),
        v.newOwnerName(),
        v.newOwnerSalesAccount(),
        v.newStatusName(),
        v.statusAfter(),
        v.remarks(),
        v.occurredAt(),
        v.createdAt());
  }

  public CommentResponse comment(CommentView v) {
    return new CommentResponse(
        v.leadCommentId(),
        v.leadId(),
        v.authorNik(),
        v.authorName(),
        v.authorRole(),
        v.commentText(),
        v.createdAt());
  }

  public List<PipelineResponse> pipeline(
      List<ActivityResponse> activities, List<LeadEventResponse> events) {
    var result = new ArrayList<PipelineResponse>();
    for (var a : activities)
      result.add(
          new PipelineResponse(
              a.leadActivityId(),
              "ACTIVITY",
              a.activityType(),
              a.activityResult(),
              a.statusAfter(),
              a.actorName(),
              a.remarks(),
              a.nextActionDate(),
              a.photoUrls(),
              a.visitPhotoPath(),
              a.visitPhotoName(),
              a.visitLocation(),
              a.visitLat(),
              a.visitLng(),
              a.occurredAt(),
              a.createdAt()));
    for (var e : events)
      result.add(
          new PipelineResponse(
              e.eventId(),
              "EVENT",
              e.eventTypeName(),
              e.newStatusName(),
              e.statusAfter(),
              e.actorName(),
              e.remarks(),
              null,
              List.of(),
              null,
              null,
              null,
              null,
              null,
              e.occurredAt(),
              e.createdAt()));
    result.sort(
        Comparator.comparing(PipelineResponse::occurredAt)
            .thenComparing(PipelineResponse::createdAt)
            .thenComparing(PipelineResponse::source)
            .thenComparing(p -> p.id().toString()));
    return List.copyOf(result);
  }
}
