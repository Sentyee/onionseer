package io.github.sentyee.despensa.households.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import java.io.Serializable;
import java.util.Objects;
import java.util.UUID;

/**
 * Clave compuesta de {@link HouseholdMember}: (householdId, userId). Implementa equals/hashCode
 * porque JPA la usa como identidad de entidad y en el caché de primer nivel.
 */
@Embeddable
public class HouseholdMemberId implements Serializable {

  @Column(name = "household_id", nullable = false)
  private UUID householdId;

  @Column(name = "user_id", nullable = false)
  private UUID userId;

  protected HouseholdMemberId() {
    // Constructor vacío exigido por JPA.
  }

  public HouseholdMemberId(UUID householdId, UUID userId) {
    this.householdId = householdId;
    this.userId = userId;
  }

  public UUID getHouseholdId() {
    return householdId;
  }

  public UUID getUserId() {
    return userId;
  }

  @Override
  public boolean equals(Object o) {
    if (this == o) {
      return true;
    }
    if (!(o instanceof HouseholdMemberId that)) {
      return false;
    }
    return Objects.equals(householdId, that.householdId) && Objects.equals(userId, that.userId);
  }

  @Override
  public int hashCode() {
    return Objects.hash(householdId, userId);
  }
}
