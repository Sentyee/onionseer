package io.github.sentyee.despensa.users.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/**
 * Perfil dietético: relación uno a uno con el usuario compartiendo clave primaria. En este tramo no
 * necesitamos navegar de vuelta al User, así que guardamos userId como campo escalar y dejamos que
 * la FOREIGN KEY de Flyway garantice la integridad.
 */
@Entity
@Table(name = "user_dietary_profile")
public class UserDietaryProfile {

  @Id
  @Column(name = "user_id")
  private UUID userId;

  @Column(name = "diet_type", length = 32)
  private String dietType;

  @JdbcTypeCode(SqlTypes.ARRAY)
  @Column(name = "allergies", nullable = false, columnDefinition = "text[]")
  private List<String> allergies = new ArrayList<>();

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  protected UserDietaryProfile() {
    // Constructor vacío exigido por JPA.
  }

  public UserDietaryProfile(UUID userId, String dietType, List<String> allergies) {
    this.userId = userId;
    this.dietType = dietType;
    this.allergies = allergies == null ? new ArrayList<>() : new ArrayList<>(allergies);
    this.createdAt = Instant.now();
    this.updatedAt = Instant.now();
  }

  public UUID getUserId() {
    return userId;
  }

  public String getDietType() {
    return dietType;
  }

  public List<String> getAllergies() {
    return List.copyOf(allergies);
  }

  public Instant getUpdatedAt() {
    return updatedAt;
  }

  public void update(String dietType, List<String> allergies) {
    this.dietType = dietType;
    this.allergies = allergies == null ? new ArrayList<>() : new ArrayList<>(allergies);
    this.updatedAt = Instant.now();
  }
}
