package io.github.sentyee.despensa.households.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** Hogar compartido. No es una entidad sincronizada: no viaja en pull/push. */
@Entity
@Table(name = "households")
public class Household {

  @Id
  @GeneratedValue(strategy = GenerationType.UUID)
  private UUID id;

  @Column(name = "name", nullable = false, length = 100)
  private String name;

  @Column(name = "currency", nullable = false, length = 3)
  private String currency;

  @Column(name = "timezone", nullable = false, length = 64)
  private String timezone;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  protected Household() {
    // Constructor vacío exigido por JPA.
  }

  public Household(String name, String currency, String timezone) {
    this.name = name;
    this.currency = currency;
    this.timezone = timezone;
    this.createdAt = Instant.now();
    this.updatedAt = this.createdAt;
  }

  public UUID getId() {
    return id;
  }

  public String getName() {
    return name;
  }

  public String getCurrency() {
    return currency;
  }

  public String getTimezone() {
    return timezone;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }

  public Instant getUpdatedAt() {
    return updatedAt;
  }

  public void update(String name, String currency, String timezone) {
    this.name = name;
    this.currency = currency;
    this.timezone = timezone;
    this.updatedAt = Instant.now();
  }
}
