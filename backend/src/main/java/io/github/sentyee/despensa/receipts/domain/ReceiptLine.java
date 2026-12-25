package io.github.sentyee.despensa.receipts.domain;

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
 * Línea de un ticket. En borrador puede no tener producto emparejado ni precio unitario impreso; al
 * confirmar guarda el producto final y el importe total positivo que alimenta la observación de
 * precio.
 */
@Entity
@Table(name = "receipt_lines")
public class ReceiptLine {

  @Id private UUID id;

  @Column(name = "receipt_id", nullable = false, updatable = false)
  private UUID receiptId;

  @Column(name = "line_no", nullable = false)
  private int lineNo;

  @Column(name = "raw_text")
  private String rawText;

  @Column(name = "parsed_name", nullable = false, length = 200)
  private String parsedName;

  @Column(name = "quantity", nullable = false, precision = 12, scale = 3)
  private BigDecimal quantity;

  @Enumerated(EnumType.STRING)
  @Column(name = "unit", nullable = false, length = 10)
  private Unit unit;

  @Column(name = "unit_price", precision = 10, scale = 2)
  private BigDecimal unitPrice;

  @Column(name = "total_price", nullable = false, precision = 10, scale = 2)
  private BigDecimal totalPrice;

  @Column(name = "matched_product_id")
  private UUID matchedProductId;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  @Column(name = "updated_by")
  private UUID updatedBy;

  protected ReceiptLine() {
    // Constructor vacío exigido por JPA.
  }

  public ReceiptLine(
      UUID id,
      UUID receiptId,
      int lineNo,
      String rawText,
      String parsedName,
      BigDecimal quantity,
      Unit unit,
      BigDecimal unitPrice,
      BigDecimal totalPrice,
      UUID matchedProductId,
      UUID actor,
      Instant now) {
    this.id = id;
    this.receiptId = receiptId;
    this.lineNo = lineNo;
    this.rawText = rawText;
    this.parsedName = parsedName;
    this.quantity = quantity;
    this.unit = unit;
    this.unitPrice = unitPrice;
    this.totalPrice = totalPrice;
    this.matchedProductId = matchedProductId;
    this.createdAt = now;
    this.updatedAt = now;
    this.updatedBy = actor;
  }

  public void replaceDetails(
      int lineNo,
      String rawText,
      String parsedName,
      BigDecimal quantity,
      Unit unit,
      BigDecimal unitPrice,
      BigDecimal totalPrice,
      UUID matchedProductId,
      UUID actor,
      Instant now) {
    this.lineNo = lineNo;
    this.rawText = rawText;
    this.parsedName = parsedName;
    this.quantity = quantity;
    this.unit = unit;
    this.unitPrice = unitPrice;
    this.totalPrice = totalPrice;
    this.matchedProductId = matchedProductId;
    this.updatedAt = now;
    this.updatedBy = actor;
  }

  /**
   * Cambia solo el número de línea (se usa un número temporal al reordenar sin chocar el único).
   */
  public void changeLineNo(int lineNo, UUID actor, Instant now) {
    this.lineNo = lineNo;
    this.updatedAt = now;
    this.updatedBy = actor;
  }

  public UUID getId() {
    return id;
  }

  public UUID getReceiptId() {
    return receiptId;
  }

  public int getLineNo() {
    return lineNo;
  }

  public String getRawText() {
    return rawText;
  }

  public String getParsedName() {
    return parsedName;
  }

  public BigDecimal getQuantity() {
    return quantity;
  }

  public Unit getUnit() {
    return unit;
  }

  public BigDecimal getUnitPrice() {
    return unitPrice;
  }

  public BigDecimal getTotalPrice() {
    return totalPrice;
  }

  public UUID getMatchedProductId() {
    return matchedProductId;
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
}
