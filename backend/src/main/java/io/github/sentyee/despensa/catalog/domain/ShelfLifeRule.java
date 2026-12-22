package io.github.sentyee.despensa.catalog.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/**
 * Regla de vida útil del catálogo global. Cada regla pertenece a un alimento concreto ({@code
 * foodId}) o a un grupo de alimentos ({@code foodGroup}), nunca a ambos. Para {@code THAWED} la
 * ubicación es irrelevante y queda {@code null}; para {@code SEALED}/{@code OPENED} es obligatoria.
 * Solo lectura para la API: el seed vive en las migraciones Flyway.
 */
@Entity
@Table(name = "shelf_life_rules")
public class ShelfLifeRule {

  @Id private UUID id;

  @Column(name = "food_id")
  private UUID foodId;

  @Column(name = "food_group", length = 20)
  private String foodGroup;

  @Column(name = "location", length = 16)
  private String location;

  @Column(name = "state", nullable = false, length = 16)
  private String state;

  @Column(name = "days", nullable = false)
  private int days;

  @Column(name = "notes_es", length = 255)
  private String notesEs;

  @Column(name = "notes_en", length = 255)
  private String notesEn;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  protected ShelfLifeRule() {
    // Constructor vacío exigido por JPA.
  }

  public UUID getId() {
    return id;
  }

  public UUID getFoodId() {
    return foodId;
  }

  public String getFoodGroup() {
    return foodGroup;
  }

  public String getLocation() {
    return location;
  }

  public String getState() {
    return state;
  }

  public int getDays() {
    return days;
  }

  public String getNotesEs() {
    return notesEs;
  }

  public String getNotesEn() {
    return notesEn;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }

  public Instant getUpdatedAt() {
    return updatedAt;
  }
}
