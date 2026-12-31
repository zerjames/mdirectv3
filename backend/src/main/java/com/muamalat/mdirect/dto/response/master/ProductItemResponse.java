package com.muamalat.mdirect.dto.response.master;

import java.util.UUID;

public record ProductItemResponse(
    UUID id,
    String code,
    String name,
    UUID productGroupId,
    String productGroupCode,
    String productGroupName) {}
