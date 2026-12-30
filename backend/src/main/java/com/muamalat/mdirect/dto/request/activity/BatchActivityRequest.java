package com.muamalat.mdirect.dto.request.activity;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.time.LocalDate;
import java.util.*;

public record BatchActivityRequest(
    @NotBlank String activityTypeId, String description,
    Double latitude, Double longitude, String locationName,
    @NotEmpty List<@NotNull @Valid Result> results) {
  public record Result(@NotNull UUID leadId, @NotBlank String activityResultId,
                       LocalDate nextActionDate, String remarks) {}
}
