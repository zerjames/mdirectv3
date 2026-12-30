package com.muamalat.mdirect.service.attendance;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.muamalat.mdirect.dto.request.attendance.AttendanceRequest;
import com.muamalat.mdirect.dto.response.attendance.AttendanceResponse;
import com.muamalat.mdirect.repository.attendance.AttendanceRepository;
import java.time.*;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AttendanceService {
  private final AttendanceRepository attendance;
  private final ObjectMapper json;
  private final Clock clock;

  public AttendanceService(AttendanceRepository attendance, ObjectMapper json, Clock clock) {
    this.attendance = attendance;
    this.json = json;
    this.clock = clock;
  }

  @Transactional(readOnly = true)
  public AttendanceResponse today(UUID actor) {
    var date = LocalDate.now(clock);
    var row = attendance.today(Set.of(actor), date).get(actor);
    return row == null
        ? new AttendanceResponse(false, null, date, null, null, null, null, null, null)
        : new AttendanceResponse(
            true,
            row.attendanceId(),
            row.businessDate(),
            row.workModeId(),
            row.workModeCode(),
            row.workModeName(),
            row.leaveRequestId(),
            row.checkedInAt(),
            row.updatedAt(),row.latitude(),row.longitude(),row.locationName());
  }

  @Transactional
  public AttendanceResponse checkIn(UUID actor, AttendanceRequest request) {
    if ((request.latitude()!=null && !Double.isFinite(request.latitude())) || (request.longitude()!=null && !Double.isFinite(request.longitude()))) throw com.muamalat.mdirect.exception.BusinessException.badRequest("Koordinat tidak valid.");
    String raw = attendance.checkInViaDb(actor, request.workMode(), LocalDate.now(clock), request.latitude(), request.longitude(), request.locationName());
    try {
      return json.readValue(raw, AttendanceResponse.class);
    } catch (Exception e) {
      throw new IllegalStateException("Gagal memproses check-in kehadiran dari PostgreSQL.", e);
    }
  }
}
