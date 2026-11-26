package io.github.sentyee.despensa.users.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** Token FCM de un móvil. La tabla se crea en 1a; los endpoints se cablean en Fase 3. */
@Entity
@Table(name = "device_tokens")
public class DeviceToken {

  @Id
  @GeneratedValue(strategy = GenerationType.UUID)
  private UUID id;

  @Column(name = "user_id", nullable = false)
  private UUID userId;

  @Column(name = "fcm_token", nullable = false, length = 512)
  private String fcmToken;

  @Column(name = "last_seen", nullable = false)
  private Instant lastSeen;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  protected DeviceToken() {
    // Constructor vacío exigido por JPA.
  }

  public DeviceToken(UUID userId, String fcmToken) {
    this.userId = userId;
    this.fcmToken = fcmToken;
    this.lastSeen = Instant.now();
    this.createdAt = Instant.now();
  }

  public UUID getId() {
    return id;
  }

  public UUID getUserId() {
    return userId;
  }

  public String getFcmToken() {
    return fcmToken;
  }

  public Instant getLastSeen() {
    return lastSeen;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }

  public void touch() {
    this.lastSeen = Instant.now();
  }
}
