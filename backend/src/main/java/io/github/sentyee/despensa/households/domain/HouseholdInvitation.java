package io.github.sentyee.despensa.households.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/**
 * Invitación a un hogar: código de un solo uso con caducidad. {@code usedAt} y {@code usedBy} no se
 * modifican con setters, sino con el UPDATE condicional atómico del repositorio, para que dos
 * peticiones simultáneas no puedan consumir el mismo código.
 */
@Entity
@Table(name = "household_invitations")
public class HouseholdInvitation {

  @Id
  @GeneratedValue(strategy = GenerationType.UUID)
  private UUID id;

  @Column(name = "household_id", nullable = false)
  private UUID householdId;

  @Column(name = "code", nullable = false, unique = true, length = 32)
  private String code;

  @Column(name = "expires_at", nullable = false)
  private Instant expiresAt;

  @Column(name = "created_by")
  private UUID createdBy;

  @Column(name = "used_at")
  private Instant usedAt;

  @Column(name = "used_by")
  private UUID usedBy;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  protected HouseholdInvitation() {
    // Constructor vacío exigido por JPA.
  }

  public HouseholdInvitation(
      UUID householdId, String code, Instant expiresAt, UUID createdBy, Instant createdAt) {
    this.householdId = householdId;
    this.code = code;
    this.expiresAt = expiresAt;
    this.createdBy = createdBy;
    this.createdAt = createdAt;
  }

  public UUID getId() {
    return id;
  }

  public UUID getHouseholdId() {
    return householdId;
  }

  public String getCode() {
    return code;
  }

  public Instant getExpiresAt() {
    return expiresAt;
  }

  public UUID getCreatedBy() {
    return createdBy;
  }

  public Instant getUsedAt() {
    return usedAt;
  }

  public UUID getUsedBy() {
    return usedBy;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }
}
