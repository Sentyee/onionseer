package io.github.sentyee.despensa.shopping.domain;

import io.github.sentyee.despensa.inventory.domain.Unit;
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
 * Ítem de la lista de la compra compartida. Es una entidad sincronizada: el UUID lo genera el
 * cliente y lleva deleted_at para propagar los borrados lógicos. Un ítem BOUGHT es historial de
 * solo lectura (no se edita ni se borra).
 */
@Entity
@Table(name = "shopping_items")
public class ShoppingItem {

  @Id private UUID id;

  @Column(name = "household_id", nullable = false, updatable = false)
  private UUID householdId;

  @Column(name = "product_id")
  private UUID productId;

  @Column(name = "name", nullable = false, length = 120)
  private String name;

  @Column(name = "quantity", nullable = false, precision = 12, scale = 3)
  private BigDecimal quantity;

  @Enumerated(EnumType.STRING)
  @Column(name = "unit", nullable = false, length = 8)
  private Unit unit;

  @Enumerated(EnumType.STRING)
  @Column(name = "source", nullable = false, length = 16)
  private ShoppingSource source;

  @Enumerated(EnumType.STRING)
  @Column(name = "status", nullable = false, length = 16)
  private ShoppingStatus status;

  @Column(name = "added_by")
  private UUID addedBy;

  @Column(name = "bought_by")
  private UUID boughtBy;

  @Column(name = "bought_at")
  private Instant boughtAt;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  @Column(name = "updated_by")
  private UUID updatedBy;

  @Column(name = "deleted_at")
  private Instant deletedAt;

  protected ShoppingItem() {
    // Constructor vacío exigido por JPA.
  }

  public ShoppingItem(
      UUID id,
      UUID householdId,
      UUID productId,
      String name,
      BigDecimal quantity,
      Unit unit,
      ShoppingSource source,
      ShoppingStatus status,
      UUID actor,
      Instant now) {
    this.id = id;
    this.householdId = householdId;
    this.productId = productId;
    this.name = name;
    this.quantity = quantity;
    this.unit = unit;
    this.source = source;
    this.status = status;
    this.addedBy = actor;
    this.createdAt = now;
    this.updatedAt = now;
    this.updatedBy = actor;
    if (status == ShoppingStatus.BOUGHT) {
      this.boughtBy = actor;
      this.boughtAt = now;
    }
  }

  /**
   * Reemplaza los detalles editables. Si un ítem PENDING pasa a BOUGHT fija bought_at/bought_by con
   * la auditoría del servidor; si sigue PENDING los deja vacíos.
   */
  public void replaceDetails(
      UUID productId,
      String name,
      BigDecimal quantity,
      Unit unit,
      ShoppingSource source,
      ShoppingStatus status,
      UUID actor,
      Instant now) {
    this.productId = productId;
    this.name = name;
    this.quantity = quantity;
    this.unit = unit;
    this.source = source;
    this.status = status;
    if (status == ShoppingStatus.BOUGHT) {
      if (this.boughtAt == null) {
        this.boughtAt = now;
      }
      this.boughtBy = actor;
    } else {
      this.boughtAt = null;
      this.boughtBy = null;
    }
    this.updatedAt = now;
    this.updatedBy = actor;
  }

  /** Actualiza solo los campos recalculados de un ítem automático pendiente. */
  public void updateAutomaticDetails(
      String name, BigDecimal quantity, Unit unit, UUID actor, Instant now) {
    this.name = name;
    this.quantity = quantity;
    this.unit = unit;
    this.updatedAt = now;
    this.updatedBy = actor;
  }

  /** Marca el ítem como comprado al ingresar el lote en el inventario. */
  public void markBought(UUID productId, Unit unit, UUID actor, Instant now) {
    this.productId = productId;
    this.unit = unit;
    this.status = ShoppingStatus.BOUGHT;
    this.boughtBy = actor;
    this.boughtAt = now;
    this.updatedAt = now;
    this.updatedBy = actor;
  }

  public void softDelete(UUID actor, Instant now) {
    this.deletedAt = now;
    this.updatedAt = now;
    this.updatedBy = actor;
  }

  /** Revive un ítem borrado lógicamente. Solo lo usa la sincronización (última escritura gana). */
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

  public UUID getProductId() {
    return productId;
  }

  public String getName() {
    return name;
  }

  public BigDecimal getQuantity() {
    return quantity;
  }

  public Unit getUnit() {
    return unit;
  }

  public ShoppingSource getSource() {
    return source;
  }

  public ShoppingStatus getStatus() {
    return status;
  }

  public UUID getAddedBy() {
    return addedBy;
  }

  public UUID getBoughtBy() {
    return boughtBy;
  }

  public Instant getBoughtAt() {
    return boughtAt;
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
