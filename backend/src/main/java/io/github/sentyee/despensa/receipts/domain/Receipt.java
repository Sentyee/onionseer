package io.github.sentyee.despensa.receipts.domain;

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
 * Ticket recibido desde la app (solo texto OCR, nunca la imagen). Nace como PENDING_REVIEW con el
 * parser ya aplicado y pasa a CONFIRMED cuando el usuario revisa y confirma; a partir de entonces
 * es inmutable y se borra lógicamente.
 */
@Entity
@Table(name = "receipts")
public class Receipt {

  @Id private UUID id;

  @Column(name = "household_id", nullable = false, updatable = false)
  private UUID householdId;

  @Column(name = "store_id")
  private UUID storeId;

  @Column(name = "purchased_at")
  private LocalDate purchasedAt;

  @Column(name = "total", precision = 10, scale = 2)
  private BigDecimal total;

  @Column(name = "raw_ocr_text", nullable = false, updatable = false)
  private String rawOcrText;

  @Enumerated(EnumType.STRING)
  @Column(name = "status", nullable = false, length = 20)
  private ReceiptStatus status;

  @Column(name = "parser_key", length = 40)
  private String parserKey;

  @Column(name = "uploaded_by")
  private UUID uploadedBy;

  @Column(name = "confirmed_by")
  private UUID confirmedBy;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  @Column(name = "confirmed_at")
  private Instant confirmedAt;

  @Column(name = "deleted_at")
  private Instant deletedAt;

  protected Receipt() {
    // Constructor vacío exigido por JPA.
  }

  public Receipt(
      UUID id,
      UUID householdId,
      UUID storeId,
      LocalDate purchasedAt,
      BigDecimal total,
      String rawOcrText,
      String parserKey,
      UUID uploadedBy,
      Instant now) {
    this.id = id;
    this.householdId = householdId;
    this.storeId = storeId;
    this.purchasedAt = purchasedAt;
    this.total = total;
    this.rawOcrText = rawOcrText;
    this.status = ReceiptStatus.PENDING_REVIEW;
    this.parserKey = parserKey;
    this.uploadedBy = uploadedBy;
    this.createdAt = now;
    this.updatedAt = now;
  }

  public void updateDraft(
      UUID storeId, LocalDate purchasedAt, BigDecimal total, UUID actor, Instant now) {
    this.storeId = storeId;
    this.purchasedAt = purchasedAt;
    this.total = total;
    this.updatedAt = now;
    this.uploadedBy = this.uploadedBy == null ? actor : this.uploadedBy;
  }

  public void updateDraftFields(
      boolean replaceStore,
      UUID newStoreId,
      boolean replacePurchasedAt,
      LocalDate newPurchasedAt,
      boolean replaceTotal,
      BigDecimal newTotal,
      UUID actor,
      Instant now) {
    if (replaceStore) {
      this.storeId = newStoreId;
    }
    if (replacePurchasedAt) {
      this.purchasedAt = newPurchasedAt;
    }
    if (replaceTotal) {
      this.total = newTotal;
    }
    this.updatedAt = now;
  }

  public void confirm(
      UUID newStoreId, LocalDate newPurchasedAt, BigDecimal newTotal, UUID actor, Instant now) {
    this.storeId = newStoreId;
    this.purchasedAt = newPurchasedAt;
    this.total = newTotal;
    this.status = ReceiptStatus.CONFIRMED;
    this.confirmedBy = actor;
    this.confirmedAt = now;
    this.updatedAt = now;
  }

  public void softDelete(Instant now) {
    this.deletedAt = now;
    this.updatedAt = now;
  }

  public UUID getId() {
    return id;
  }

  public UUID getHouseholdId() {
    return householdId;
  }

  public UUID getStoreId() {
    return storeId;
  }

  public LocalDate getPurchasedAt() {
    return purchasedAt;
  }

  public BigDecimal getTotal() {
    return total;
  }

  public String getRawOcrText() {
    return rawOcrText;
  }

  public ReceiptStatus getStatus() {
    return status;
  }

  public String getParserKey() {
    return parserKey;
  }

  public UUID getUploadedBy() {
    return uploadedBy;
  }

  public UUID getConfirmedBy() {
    return confirmedBy;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }

  public Instant getUpdatedAt() {
    return updatedAt;
  }

  public Instant getConfirmedAt() {
    return confirmedAt;
  }

  public Instant getDeletedAt() {
    return deletedAt;
  }
}
