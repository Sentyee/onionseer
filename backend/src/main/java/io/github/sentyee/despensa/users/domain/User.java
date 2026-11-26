package io.github.sentyee.despensa.users.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** Cuenta de usuario. No es una entidad sincronizada: no viaja en pull/push. */
@Entity
@Table(name = "users")
public class User {

  @Id
  @GeneratedValue(strategy = GenerationType.UUID)
  private UUID id;

  @Column(name = "email", nullable = false, unique = true, length = 255)
  private String email;

  @Column(name = "password_hash", nullable = false, length = 255)
  private String passwordHash;

  @Column(name = "display_name", nullable = false, length = 100)
  private String displayName;

  @Column(name = "locale", nullable = false, length = 2)
  private String locale;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  protected User() {
    // Constructor vacío exigido por JPA.
  }

  public User(String email, String passwordHash, String displayName, String locale) {
    this.email = email;
    this.passwordHash = passwordHash;
    this.displayName = displayName;
    this.locale = locale;
    this.createdAt = Instant.now();
  }

  public UUID getId() {
    return id;
  }

  public String getEmail() {
    return email;
  }

  public String getPasswordHash() {
    return passwordHash;
  }

  public String getDisplayName() {
    return displayName;
  }

  public String getLocale() {
    return locale;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }

  public void updateProfile(String displayName, String locale) {
    this.displayName = displayName;
    this.locale = locale;
  }

  public void updatePasswordHash(String passwordHash) {
    this.passwordHash = passwordHash;
  }
}
