package io.github.sentyee.despensa.catalog.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/**
 * Alimento del catálogo global (solo lectura para la app). En la Fase 1c la tabla se crea vacía y
 * solo se usa para validar la FK opcional de products.catalog_food_id; el seed y las reglas de vida
 * útil llegan en la Fase 3.
 */
@Entity
@Table(name = "food_catalog")
public class FoodCatalog {

  @Id private UUID id;

  @Column(name = "name_es", nullable = false, length = 120)
  private String nameEs;

  @Column(name = "name_en", nullable = false, length = 120)
  private String nameEn;

  @Column(name = "food_group", nullable = false, length = 20)
  private String foodGroup;

  @Column(name = "default_unit", nullable = false, length = 8)
  private String defaultUnit;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  protected FoodCatalog() {
    // Constructor vacío exigido por JPA.
  }

  public UUID getId() {
    return id;
  }

  public String getNameEs() {
    return nameEs;
  }

  public String getNameEn() {
    return nameEn;
  }

  public String getFoodGroup() {
    return foodGroup;
  }

  public String getDefaultUnit() {
    return defaultUnit;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }

  public Instant getUpdatedAt() {
    return updatedAt;
  }
}
