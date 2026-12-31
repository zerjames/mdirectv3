package com.muamalat.mdirect.service.master;

import com.muamalat.mdirect.dto.response.master.*;
import com.muamalat.mdirect.model.master.Lookup;
import com.muamalat.mdirect.repository.master.*;
import com.muamalat.mdirect.repository.organization.OrganizationRepository;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class MasterService {
  private final MasterRepository masters;
  private final OrganizationRepository organizations;

  public MasterService(MasterRepository masters, OrganizationRepository organizations) {
    this.masters = masters;
    this.organizations = organizations;
  }

  private LookupResponse item(Lookup l) {
    return new LookupResponse(l.id(), l.code(), l.name());
  }

  private List<LookupResponse> items(MasterTable table) {
    return masters.all(table).stream().map(this::item).toList();
  }

  @Transactional(readOnly = true)
  public MasterResponse all(UUID actorId) {
    var schedule = organizations.userWorkSchedule(actorId);
    var activities =
        masters.activityTypes().stream()
            .map(
                a ->
                    new ActivityTypeResponse(
                        a.id(), a.id(), a.code(), a.name(), a.requiresGeotag(), a.kpiChannel()))
            .toList();
    var results =
        masters.selectableStatuses().stream()
            .map(
                s ->
                    new ActivityResultResponse(
                        s.id(),
                        s.id(),
                        s.code(),
                        s.name(),
                        s.statusClassCode(),
                        s.statusTitle()))
            .toList();
    var segments = items(MasterTable.SEGMENT);
    var products =
        masters.productDetails().stream()
            .map(
                p ->
                    new ProductItemResponse(
                        p.id(),
                        p.code(),
                        p.name(),
                        p.productGroupId(),
                        p.productGroupCode(),
                        p.productGroupName()))
            .toList();
    var productGroups = items(MasterTable.PRODUCT_GROUP);
    var types = items(MasterTable.LEAD_TYPE);
    return new MasterResponse(
        activities,
        results,
        segments.stream().map(LookupResponse::name).toList(),
        products.stream().map(ProductItemResponse::name).toList(),
        segments,
        products,
        productGroups,
        items(MasterTable.CUSTOMER_CATEGORY),
        types,
        items(MasterTable.LEAD_SOURCE),
        items(MasterTable.LEAD_CHANNEL),
        items(MasterTable.WORK_MODE),
        items(MasterTable.LEAVE_TYPE),
        items(MasterTable.LEAVE_STATUS),
        schedule,
        Map.of(
            "work_start_time", schedule.startTime(),
            "cutoff_time", schedule.cutoffTime(),
            "timezone", schedule.timezone(),
            "timezone_label", schedule.timezoneLabel(),
            "default_own_lead_due_days", "7"));
  }
}
