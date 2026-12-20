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
 * Evento del historial de un lote. Solo se inserta, nunca se edita ni se borra lógicamente: por eso
 * no tiene updated_at, updated_by ni deleted_at. quantity_delta es negativo al consumir o
 * descartar, positivo en el alta y puede ser 0 en un ajuste.
 */
@Entity
@Table(name = "inventory_movements")
public class InventoryMovement {

  @Id private UUID id;

  @Column(name = "household_id", nullable = false, updatable = false)
  private UUID householdId;

  @Column(name = "item_id", nullable = false, updatable = false)
  private UUID itemId;

  @Column(name = "user_id")
  private UUID userId;

  @Enumerated(EnumType.STRING)
  @Column(name = "type", nullable = false, length = 16)
  private MovementType type;

  @Column(name = "quantity_delta", precision = 12, scale = 3)
  private BigDecimal quantityDelta;

  @Enumerated(EnumType.STRING)
  @Column(name = "from_location", length = 16)
  private Location fromLocation;

  @Enumerated(EnumType.STRING)
  @Column(name = "to_location", length = 16)
  private Location toLocation;

  @Column(name = "reason", length = 255)
  private String reason;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  protected InventoryMovement() {
    // Constructor vacío exigido por JPA.
  }

  public InventoryMovement(
      UUID householdId,
      UUID itemId,
      UUID userId,
      MovementType type,
      BigDecimal quantityDelta,
      Location fromLocation,
      Location toLocation,
      String reason,
      Instant now) {
    this(
        UUID.randomUUID(),
        householdId,
        itemId,
        userId,
        type,
        quantityDelta,
        fromLocation,
        toLocation,
        reason,
        now);
  }

  /**
   * Constructor con id explícito para la sincronización: el UUID del movimiento lo genera el
   * cliente.
   */
  public InventoryMovement(
      UUID id,
      UUID householdId,
      UUID itemId,
      UUID userId,
      MovementType type,
      BigDecimal quantityDelta,
      Location fromLocation,
      Location toLocation,
      String reason,
      Instant now) {
    this.id = id;
    this.householdId = householdId;
    this.itemId = itemId;
    this.userId = userId;
    this.type = type;
    this.quantityDelta = quantityDelta;
    this.fromLocation = fromLocation;
    this.toLocation = toLocation;
    this.reason = reason;
    this.createdAt = now;
  }

  public UUID getId() {
    return id;
  }

  public UUID getHouseholdId() {
    return householdId;
  }

  public UUID getItemId() {
    return itemId;
  }

  public UUID getUserId() {
    return userId;
  }

  public MovementType getType() {
    return type;
  }

  public BigDecimal getQuantityDelta() {
    return quantityDelta;
  }

  public Location getFromLocation() {
    return fromLocation;
  }

  public Location getToLocation() {
    return toLocation;
  }

  public String getReason() {
    return reason;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }
}
