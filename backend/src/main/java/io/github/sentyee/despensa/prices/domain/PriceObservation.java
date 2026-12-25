package io.github.sentyee.despensa.prices.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/**
 * Precio observado de un producto en una tienda a partir de una línea de ticket confirmada. Se crea
 * solo al confirmar el ticket; si el ticket se borra lógicamente, la observación se elimina.
 */
@Entity
@Table(name = "price_observations")
public class PriceObservation {

  @Id private UUID id;

  @Column(name = "household_id", nullable = false, updatable = false)
  private UUID householdId;

  @Column(name = "product_id", nullable = false, updatable = false)
  private UUID productId;

  @Column(name = "store_id", nullable = false, updatable = false)
  private UUID storeId;

  @Column(name = "receipt_line_id", nullable = false, updatable = false)
  private UUID receiptLineId;

  @Column(name = "observed_on", nullable = false, updatable = false)
  private LocalDate observedOn;

  @Column(name = "unit_price", nullable = false, precision = 10, scale = 2)
  private BigDecimal unitPrice;

  @Column(name = "total_price", nullable = false, precision = 10, scale = 2)
  private BigDecimal totalPrice;

  @Column(name = "normalized_price", nullable = false, precision = 12, scale = 4)
  private BigDecimal normalizedPrice;

  @Enumerated(EnumType.STRING)
  @Column(name = "base_unit", nullable = false, length = 10)
  private PriceBaseUnit baseUnit;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  protected PriceObservation() {
    // Constructor vacío exigido por JPA.
  }

  public PriceObservation(
      UUID id,
      UUID householdId,
      UUID productId,
      UUID storeId,
      UUID receiptLineId,
      LocalDate observedOn,
      BigDecimal unitPrice,
      BigDecimal totalPrice,
      BigDecimal normalizedPrice,
      PriceBaseUnit baseUnit,
      Instant createdAt) {
    this.id = id;
    this.householdId = householdId;
    this.productId = productId;
    this.storeId = storeId;
    this.receiptLineId = receiptLineId;
    this.observedOn = observedOn;
    this.unitPrice = unitPrice;
    this.totalPrice = totalPrice;
    this.normalizedPrice = normalizedPrice;
    this.baseUnit = baseUnit;
    this.createdAt = createdAt;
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

  public UUID getStoreId() {
    return storeId;
  }

  public UUID getReceiptLineId() {
    return receiptLineId;
  }

  public LocalDate getObservedOn() {
    return observedOn;
  }

  public BigDecimal getUnitPrice() {
    return unitPrice;
  }

  public BigDecimal getTotalPrice() {
    return totalPrice;
  }

  public BigDecimal getNormalizedPrice() {
    return normalizedPrice;
  }

  public PriceBaseUnit getBaseUnit() {
    return baseUnit;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }
}
