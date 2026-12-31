package com.muamalat.mdirect.service.storage;

import com.muamalat.mdirect.exception.BusinessException;
import com.muamalat.mdirect.repository.storage.MediaRepository;
import com.muamalat.mdirect.service.lead.LeadService;
import com.muamalat.mdirect.service.user.UserService;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.multipart.MultipartFile;

@Service
public class AvatarService {
  private final StorageService storage;
  private final MediaRepository repository;
  private final UserService users;
  private final LeadService leads;
  private final TransactionTemplate transaction;
  private final Clock clock;

  public AvatarService(StorageService storage, MediaRepository repository, UserService users,
      LeadService leads, TransactionTemplate transaction, Clock clock) {
    this.storage = storage;
    this.repository = repository;
    this.users = users;
    this.leads = leads;
    this.transaction = transaction;
    this.clock = clock;
  }

  private void authorize(UUID actor, UUID leadId, boolean lock) {
    users.requireActive(actor);
    if (leadId == null) return;
    var lead = leads.state(leadId, lock);
    if (!actor.equals(lead.ownerId())) throw BusinessException.forbidden();
    if (!lead.canFollowUp(LocalDate.now(clock)))
      throw BusinessException.conflict("Lead sudah ditutup atau melewati tenggat.");
  }

  public String replace(UUID actor, UUID leadId, MultipartFile photo) {
    authorize(actor, leadId, false);
    String folder = leadId == null ? "avatars/users" : "avatars/customers";
    String key = storage.uploadAvatar(photo, folder);
    try {
      String url = storage.url(key);
      transaction.executeWithoutResult(tx -> {
        authorize(actor, leadId, true);
        int changed = leadId == null ? repository.setUserAvatar(actor, key)
            : repository.setCustomerAvatar(leadId, actor, key);
        if (changed != 1) throw BusinessException.conflict("Data berubah. Muat ulang lalu coba lagi.");
      });
      return url;
    } catch (RuntimeException e) {
      storage.cleanup(List.of(key));
      throw e;
    }
  }

  public List<String> deliveredMedia(UUID actor, UUID content) {
    users.requireActive(actor);
    var keys = repository.delivered(actor, content)
        .orElseThrow(() -> BusinessException.notFound("Konten tidak ditemukan."));
    return storage.urls(keys);
  }
}
