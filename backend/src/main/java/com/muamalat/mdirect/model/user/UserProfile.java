package com.muamalat.mdirect.model.user;

import com.muamalat.mdirect.dto.response.attendance.AttendanceResponse;
import java.time.*;
import java.util.*;

public record UserProfile(
    UserAccount account,
    com.muamalat.mdirect.model.organization.Assignment primary,
    List<com.muamalat.mdirect.model.organization.Assignment> assignments,
    List<com.muamalat.mdirect.model.organization.UplineNode> uplineChain,
    List<String> roles,
    String uiRole,
    boolean canMonitorTeam,
    String attendanceToday,
    Instant attendanceCheckedInAt,
    AttendanceResponse todayAttendance,
    int activeLeadsBadgeCount,
    List<Target> targets,
    int unreadContentCount) {}
