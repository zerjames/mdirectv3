package com.muamalat.mdirect.service.attendance;

import com.fasterxml.jackson.databind.*;
import com.muamalat.mdirect.mapper.LeadMapper;
import com.muamalat.mdirect.repository.attendance.CalendarRepository;
import com.muamalat.mdirect.exception.BusinessException;
import com.muamalat.mdirect.service.user.UserService;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class CalendarService {
  private final CalendarRepository repository;
  private final UserService users;
  private final ObjectMapper json;
  private final Clock clock;
  private final LeadMapper mapper;
  public CalendarService(CalendarRepository repository,UserService users,ObjectMapper json,Clock clock,LeadMapper mapper) {
    this.mapper=mapper;
    this.repository=repository; this.users=users; this.json=json; this.clock=clock;
  }
  @Transactional(readOnly=true)
  public JsonNode calendar(UUID actor,LocalDate start,LocalDate end) {
    users.requireActive(actor);
    if(start==null) start=LocalDate.now(clock).withDayOfMonth(1);
    if(end==null) end=start.withDayOfMonth(start.lengthOfMonth());
    if(end.isBefore(start) || ChronoUnit.DAYS.between(start,end)>93)
      throw BusinessException.badRequest("Rentang kalender harus berurutan dan maksimal 94 hari.");
    try { return mapper.customerPhotos(json.readTree(repository.calendar(actor,start,end))); }
    catch(com.fasterxml.jackson.core.JsonProcessingException e) { throw new IllegalStateException("Gagal membaca kalender.",e); }
  }
}
