package io.github.sentyee.despensa.notifications.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import java.io.Serializable;
import java.util.Objects;
import java.util.UUID;

/** Clave compuesta de {@link NotificationPreference}: (userId, householdId). */
@Embeddable
public class NotificationPreferenceId implements Serializable {

  @Column(name = "user_id", nullable = false)
  private UUID userId;

  @Column(name = "household_id", nullable = false)
  private UUID householdId;

  protected NotificationPreferenceId() {
    // Constructor vacío exigido por JPA.
  }

  public NotificationPreferenceId(UUID userId, UUID householdId) {
    this.userId = userId;
    this.householdId = householdId;
  }

  public UUID getUserId() {
    return userId;
  }

  public UUID getHouseholdId() {
    return householdId;
  }

  @Override
  public boolean equals(Object o) {
    if (this == o) {
      return true;
    }
    if (!(o instanceof NotificationPreferenceId that)) {
      return false;
    }
    return Objects.equals(userId, that.userId) && Objects.equals(householdId, that.householdId);
  }

  @Override
  public int hashCode() {
    return Objects.hash(userId, householdId);
  }
}
