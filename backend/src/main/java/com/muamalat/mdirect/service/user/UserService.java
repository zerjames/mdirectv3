package com.muamalat.mdirect.service.user;

import com.muamalat.mdirect.dto.response.attendance.AttendanceResponse;
import com.muamalat.mdirect.exception.BusinessException;
import com.muamalat.mdirect.model.organization.*;
import com.muamalat.mdirect.model.user.*;
import com.muamalat.mdirect.repository.attendance.AttendanceRepository;
import com.muamalat.mdirect.repository.organization.OrganizationRepository;
import com.muamalat.mdirect.repository.user.UserRepository;
import java.time.*;
import java.util.*;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class UserService {
  private final UserRepository users;
  private final OrganizationRepository organizations;
  private final AttendanceRepository attendance;
  private final Clock clock;

  public UserService(
      UserRepository users,
      OrganizationRepository organizations,
      AttendanceRepository attendance,
      Clock clock) {
    this.users = users;
    this.organizations = organizations;
    this.attendance = attendance;
    this.clock = clock;
  }

  @Transactional(readOnly = true)
  public Map<UUID, UserProfile> profiles(Collection<UUID> ids) {
    if (ids.isEmpty()) return Map.of();
    var accounts = users.active(ids);
    var activeIds = accounts.keySet();
    var assignments =
        organizations.assignments(activeIds).stream()
            .collect(
                Collectors.groupingBy(
                    UserAssignment::userId,
                    Collectors.mapping(UserAssignment::assignment, Collectors.toList())));
    var roles = users.roles(activeIds);
    var targets = users.targets(activeIds);
    var unread = users.unread(activeIds);
    var activeLeads = users.activeLeadCounts(activeIds);
    var supervisors = organizations.supervisors(activeIds);
    var scoped = organizations.scopedUsers(activeIds);
    var uplineChains = organizations.uplineChains(activeIds);
    var todayDate = LocalDate.now(clock);
    var today = attendance.today(activeIds, todayDate);
    var approvedLeaveToday = attendance.approvedLeaveUsers(activeIds, todayDate);
    var result = new LinkedHashMap<UUID, UserProfile>();
    accounts.forEach(
        (id, account) -> {
          var list = assignments.getOrDefault(id, List.of());
          var primary = list.stream().filter(Assignment::primary).findFirst().orElse(null);
          boolean hq = scoped.contains(id), monitor = hq || supervisors.contains(id);
          var att = today.get(id);
          boolean onApprovedLeave = approvedLeaveToday.contains(id);
          String attendanceCode =
              onApprovedLeave ? "CUTI" : (att == null ? null : att.workModeCode());
          AttendanceResponse todayAttendance =
              onApprovedLeave
                  ? new AttendanceResponse(
                      true,
                      att == null ? null : att.attendanceId(),
                      todayDate,
                      att == null ? null : att.workModeId(),
                      "CUTI",
                      "Cuti",
                      att == null ? null : att.leaveRequestId(),
                      att == null ? null : att.checkedInAt(),
                      att == null ? null : att.updatedAt())
                  : att == null
                      ? new AttendanceResponse(
                          false, null, todayDate, null, null, null, null, null, null)
                      : new AttendanceResponse(
                          true,
                          att.attendanceId(),
                          att.businessDate(),
                          att.workModeId(),
                          att.workModeCode(),
                          att.workModeName(),
                          att.leaveRequestId(),
                          att.checkedInAt(),
                          att.updatedAt(),att.latitude(),att.longitude(),att.locationName());
          result.put(
              id,
              new UserProfile(
                  account,
                  primary,
                  list,
                  uplineChains.getOrDefault(id, List.of()),
                  roles.getOrDefault(id, List.of()),
                  hq ? "HQ" : monitor ? "SPV" : "RM",
                  monitor,
                  attendanceCode,
                  att == null ? null : att.checkedInAt(),
                  todayAttendance,
                  activeLeads.getOrDefault(id, 0),
                  targets.getOrDefault(id, List.of()),
                  unread.getOrDefault(id, 0)));
        });
    return result;
  }

  public UserProfile profile(UUID id) {
    var found = profiles(Set.of(id)).get(id);
    if (found == null) throw BusinessException.notFound("User tidak ditemukan.");
    return found;
  }

  public Assignment primary(UUID id) {
    requireActive(id);
    return organizations.assignments(Set.of(id)).stream()
        .map(UserAssignment::assignment)
        .filter(Assignment::primary)
        .findFirst()
        .orElseThrow(
            () -> BusinessException.conflict("Pengguna belum memiliki penempatan utama aktif."));
  }

  public void requireActive(UUID id) {
    users.active(id).orElseThrow(() -> BusinessException.notFound("User tidak ditemukan."));
  }

  public UUID resolveKey(String key) {
    return users
        .resolveKey(key)
        .orElseThrow(() -> BusinessException.notFound("User tidak ditemukan."));
  }

  public List<UUID> activeIds() {
    return users.activeIds();
  }
}
