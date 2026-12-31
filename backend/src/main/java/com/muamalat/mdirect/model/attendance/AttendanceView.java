package com.muamalat.mdirect.model.attendance;

import java.time.*;
import java.util.*;

public record AttendanceView(
    UUID attendanceId,
    LocalDate businessDate,
    UUID workModeId,
    String workModeCode,
    String workModeName,
    UUID leaveRequestId,
    Instant checkedInAt,
    Instant updatedAt, Double latitude, Double longitude, String locationName) {}
