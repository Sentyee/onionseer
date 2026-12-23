package io.github.sentyee.despensa.notifications.domain;

import jakarta.persistence.Column;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.time.Instant;

/**
 * Preferencias personales de notificación de un usuario en un hogar. Si no existe fila se aplican
 * los valores por defecto (3 días de antelación, resumen diario desactivado, 09:00).
 */
@Entity
@Table(name = "notification_preferences")
public class NotificationPreference {

  public static final int DEFAULT_DAYS_BEFORE = 3;
  public static final boolean DEFAULT_DAILY_SUMMARY = false;
  public static final String DEFAULT_SUMMARY_TIME = "09:00";

  @EmbeddedId private NotificationPreferenceId id;

  @Column(name = "days_before_default", nullable = false)
  private int daysBeforeDefault;

  @Column(name = "daily_summary", nullable = false)
  private boolean dailySummary;

  @Column(name = "summary_time", nullable = false, length = 5)
  private String summaryTime;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  protected NotificationPreference() {
    // Constructor vacío exigido por JPA.
  }

  public NotificationPreference(
      NotificationPreferenceId id,
      int daysBeforeDefault,
      boolean dailySummary,
      String summaryTime) {
    this.id = id;
    this.daysBeforeDefault = daysBeforeDefault;
    this.dailySummary = dailySummary;
    this.summaryTime = summaryTime;
    this.createdAt = Instant.now();
    this.updatedAt = this.createdAt;
  }

  public void update(int daysBeforeDefault, boolean dailySummary, String summaryTime) {
    this.daysBeforeDefault = daysBeforeDefault;
    this.dailySummary = dailySummary;
    this.summaryTime = summaryTime;
    this.updatedAt = Instant.now();
  }

  public NotificationPreferenceId getId() {
    return id;
  }

  public int getDaysBeforeDefault() {
    return daysBeforeDefault;
  }

  public boolean isDailySummary() {
    return dailySummary;
  }

  public String getSummaryTime() {
    return summaryTime;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }

  public Instant getUpdatedAt() {
    return updatedAt;
  }
}
