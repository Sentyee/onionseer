package io.github.sentyee.despensa.inventory.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/**
 * Producto del hogar ("leche"). El id lo genera el cliente para que el alta sea idempotente sin
 * conexión. Es una entidad sincronizada, por eso lleva deleted_at (borrado lógico) y updated_at que
 * fija siempre el servidor.
 */
@Entity
@Table(name = "products")
public class Product {

  @Id private UUID id;

  @Column(name = "household_id", nullable = false, updatable = false)
  private UUID householdId;

  @Column(name = "catalog_food_id")
  private UUID catalogFoodId;

  @Column(name = "name", nullable = false, length = 120)
  private String name;

  @Column(name = "barcode", length = 64)
  private String barcode;

  @Column(name = "food_group", length = 20)
  private String foodGroup;

  @Enumerated(EnumType.STRING)
  @Column(name = "default_unit", nullable = false, length = 8)
  private Unit defaultUnit;

  @Column(name = "is_priority", nullable = false)
  private boolean priority;

  @Column(name = "min_quantity", precision = 12, scale = 3)
  private BigDecimal minQuantity;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  @Column(name = "updated_by")
  private UUID updatedBy;

  @Column(name = "deleted_at")
  private Instant deletedAt;

  protected Product() {
    // Constructor vacío exigido por JPA.
  }

  public Product(
      UUID id,
      UUID householdId,
      UUID catalogFoodId,
      String name,
      String barcode,
      String foodGroup,
      Unit defaultUnit,
      boolean priority,
      BigDecimal minQuantity,
      UUID actor,
      Instant now) {
    this.id = id;
    this.householdId = householdId;
    this.catalogFoodId = catalogFoodId;
    this.name = name;
    this.barcode = barcode;
    this.foodGroup = foodGroup;
    this.defaultUnit = defaultUnit;
    this.priority = priority;
    this.minQuantity = minQuantity;
    this.createdAt = now;
    this.updatedAt = now;
    this.updatedBy = actor;
  }

  public void update(
      UUID catalogFoodId,
      String name,
      String barcode,
      String foodGroup,
      Unit defaultUnit,
      boolean priority,
      BigDecimal minQuantity,
      UUID actor,
      Instant now) {
    this.catalogFoodId = catalogFoodId;
    this.name = name;
    this.barcode = barcode;
    this.foodGroup = foodGroup;
    this.defaultUnit = defaultUnit;
    this.priority = priority;
    this.minQuantity = minQuantity;
    this.updatedAt = now;
    this.updatedBy = actor;
  }

  public void softDelete(UUID actor, Instant now) {
    this.deletedAt = now;
    this.updatedAt = now;
    this.updatedBy = actor;
  }

  /**
   * Revive un producto borrado lógicamente. Solo lo usa la sincronización (última escritura gana).
   */
  public void restore(UUID actor, Instant now) {
    this.deletedAt = null;
    this.updatedAt = now;
    this.updatedBy = actor;
  }

  public UUID getId() {
    return id;
  }

  public UUID getHouseholdId() {
    return householdId;
  }

  public UUID getCatalogFoodId() {
    return catalogFoodId;
  }

  public String getName() {
    return name;
  }

  public String getBarcode() {
    return barcode;
  }

  public String getFoodGroup() {
    return foodGroup;
  }

  public Unit getDefaultUnit() {
    return defaultUnit;
  }

  public boolean isPriority() {
    return priority;
  }

  public BigDecimal getMinQuantity() {
    return minQuantity;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }

  public Instant getUpdatedAt() {
    return updatedAt;
  }

  public UUID getUpdatedBy() {
    return updatedBy;
  }

  public Instant getDeletedAt() {
    return deletedAt;
  }
}
