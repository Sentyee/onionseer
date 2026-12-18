package io.github.sentyee.despensa.households.domain;

import jakarta.persistence.Column;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import java.time.Instant;

/**
 * Pertenencia de un usuario a un hogar con su rol. Las FK a households y users las garantiza
 * Flyway; aquí se guardan los UUID como escalares para no cruzar dependencias entre módulos.
 */
@Entity
@Table(name = "household_members")
public class HouseholdMember {

  @EmbeddedId private HouseholdMemberId id;

  @Enumerated(EnumType.STRING)
  @Column(name = "role", nullable = false, length = 16)
  private HouseholdRole role;

  @Column(name = "joined_at", nullable = false, updatable = false)
  private Instant joinedAt;

  protected HouseholdMember() {
    // Constructor vacío exigido por JPA.
  }

  public HouseholdMember(HouseholdMemberId id, HouseholdRole role, Instant joinedAt) {
    this.id = id;
    this.role = role;
    this.joinedAt = joinedAt;
  }

  public HouseholdMemberId getId() {
    return id;
  }

  public HouseholdRole getRole() {
    return role;
  }

  public Instant getJoinedAt() {
    return joinedAt;
  }

  public void changeRole(HouseholdRole role) {
    this.role = role;
  }
}
