package com.muamalat.mdirect.controller.storage;

import com.muamalat.mdirect.service.storage.AvatarService;
import java.util.List;
import java.util.UUID;
import org.springframework.http.MediaType;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/v1")
public class MediaController {
  private final AvatarService avatars;

  public MediaController(AvatarService avatars) {
    this.avatars = avatars;
  }

  public record AvatarResponse(String avatarUrl) {}
  public record ContentMediaResponse(List<String> mediaUrls) {}

  @PutMapping(value = "/users/me/avatar", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
  public AvatarResponse profile(Authentication actor, @RequestParam("photo") MultipartFile photo) {
    return new AvatarResponse(avatars.replace(UUID.fromString(actor.getName()), null, photo));
  }

  @PutMapping(value = "/leads/{leadId}/customer/avatar", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
  public AvatarResponse customer(Authentication actor, @PathVariable UUID leadId,
      @RequestParam("photo") MultipartFile photo) {
    return new AvatarResponse(avatars.replace(UUID.fromString(actor.getName()), leadId, photo));
  }

  @GetMapping("/content/{id}/media")
  public ContentMediaResponse media(Authentication actor, @PathVariable UUID id) {
    return new ContentMediaResponse(avatars.deliveredMedia(UUID.fromString(actor.getName()), id));
  }
}
