package io.github.sentyee.despensa.notifications.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/**
 * Registro de un aviso ya enviado. {@code sentOn} es la fecha local del hogar; las restricciones
 * únicas parciales de la base impiden duplicar un EXPIRING por usuario/lote/día y un DAILY_SUMMARY
 * por usuario/día (dentro del mismo hogar).
 */
@Entity
@Table(name = "notification_log")
public class NotificationLog {

  @Id
  @GeneratedValue(strategy = GenerationType.UUID)
  private UUID id;

  @Column(name = "user_id", nullable = false)
  private UUID userId;

  @Column(name = "household_id", nullable = false)
  private UUID householdId;

  @Column(name = "item_id")
  private UUID itemId;

  @Enumerated(EnumType.STRING)
  @Column(name = "kind", nullable = false, length = 16)
  private NotificationKind kind;

  @Column(name = "sent_on", nullable = false)
  private LocalDate sentOn;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  protected NotificationLog() {
    // Constructor vacío exigido por JPA.
  }

  public NotificationLog(
      UUID userId,
      UUID householdId,
      UUID itemId,
      NotificationKind kind,
      LocalDate sentOn,
      Instant createdAt) {
    this.userId = userId;
    this.householdId = householdId;
    this.itemId = itemId;
    this.kind = kind;
    this.sentOn = sentOn;
    this.createdAt = createdAt;
  }

  public UUID getId() {
    return id;
  }

  public UUID getUserId() {
    return userId;
  }

  public UUID getHouseholdId() {
    return householdId;
  }

  public UUID getItemId() {
    return itemId;
  }

  public NotificationKind getKind() {
    return kind;
  }

  public LocalDate getSentOn() {
    return sentOn;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }
}
