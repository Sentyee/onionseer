package io.github.sentyee.despensa.receipts.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/**
 * Tienda del hogar para asociar tickets y precios. El nombre normalizado (sin acentos, en
 * minúsculas, sin sufijos societarios ni puntuación) es único dentro del hogar.
 */
@Entity
@Table(name = "stores")
public class Store {

  @Id private UUID id;

  @Column(name = "household_id", nullable = false, updatable = false)
  private UUID householdId;

  @Column(name = "name", nullable = false, length = 120)
  private String name;

  @Column(name = "normalized_name", nullable = false, length = 120)
  private String normalizedName;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  protected Store() {
    // Constructor vacío exigido por JPA.
  }

  public Store(UUID id, UUID householdId, String name, String normalizedName, Instant createdAt) {
    this.id = id;
    this.householdId = householdId;
    this.name = name;
    this.normalizedName = normalizedName;
    this.createdAt = createdAt;
  }

  public UUID getId() {
    return id;
  }

  public UUID getHouseholdId() {
    return householdId;
  }

  public String getName() {
    return name;
  }

  public String getNormalizedName() {
    return normalizedName;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }
}
