package io.github.sentyee.despensa.notifications.service;

import io.github.sentyee.despensa.households.service.HouseholdAccess;
import io.github.sentyee.despensa.notifications.api.NotificationPreferencesRequest;
import io.github.sentyee.despensa.notifications.api.NotificationPreferencesResponse;
import io.github.sentyee.despensa.notifications.domain.NotificationPreference;
import io.github.sentyee.despensa.notifications.domain.NotificationPreferenceId;
import io.github.sentyee.despensa.notifications.repository.NotificationPreferenceRepository;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Preferencias personales de notificación por hogar. Cualquier miembro puede leer y editar las
 * suyas (no son ajustes del hogar); un no-miembro recibe 404 vía {@link HouseholdAccess}.
 */
@Service
@Transactional
public class NotificationPreferencesService {

  private final NotificationPreferenceRepository preferenceRepository;
  private final HouseholdAccess access;

  public NotificationPreferencesService(
      NotificationPreferenceRepository preferenceRepository, HouseholdAccess access) {
    this.preferenceRepository = preferenceRepository;
    this.access = access;
  }

  @Transactional(readOnly = true)
  public NotificationPreferencesResponse get(UUID householdId, UUID userId) {
    access.requireMember(householdId, userId);
    return preferenceRepository
        .findById(new NotificationPreferenceId(userId, householdId))
        .map(this::toResponse)
        .orElseGet(NotificationPreferencesService::defaults);
  }

  public NotificationPreferencesResponse save(
      UUID householdId, UUID userId, NotificationPreferencesRequest request) {
    access.requireMember(householdId, userId);
    int days =
        request.daysBeforeDefault() == null
            ? NotificationPreference.DEFAULT_DAYS_BEFORE
            : request.daysBeforeDefault();
    boolean dailySummary =
        request.dailySummary() != null
            ? request.dailySummary()
            : NotificationPreference.DEFAULT_DAILY_SUMMARY;
    String summaryTime =
        request.summaryTime() == null || request.summaryTime().isBlank()
            ? NotificationPreference.DEFAULT_SUMMARY_TIME
            : request.summaryTime();
    NotificationPreferenceId id = new NotificationPreferenceId(userId, householdId);
    NotificationPreference preference =
        preferenceRepository
            .findById(id)
            .map(
                existing -> {
                  existing.update(days, dailySummary, summaryTime);
                  return existing;
                })
            .orElseGet(() -> new NotificationPreference(id, days, dailySummary, summaryTime));
    return toResponse(preferenceRepository.save(preference));
  }

  private NotificationPreferencesResponse toResponse(NotificationPreference preference) {
    return new NotificationPreferencesResponse(
        preference.getDaysBeforeDefault(),
        preference.isDailySummary(),
        preference.getSummaryTime());
  }

  private static NotificationPreferencesResponse defaults() {
    return new NotificationPreferencesResponse(
        NotificationPreference.DEFAULT_DAYS_BEFORE,
        NotificationPreference.DEFAULT_DAILY_SUMMARY,
        NotificationPreference.DEFAULT_SUMMARY_TIME);
  }
}
