package io.github.sentyee.despensa.inventory.domain;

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
 * Lote concreto de comida con su propia cantidad y caducidad. Un plato preparado es un lote sin
 * producto. La caducidad (expires_on / expiry_source) la calcula el cliente; el servidor solo
 * guarda valores razonables y nunca inventa una fecha.
 */
@Entity
@Table(name = "inventory_items")
public class InventoryItem {

  @Id private UUID id;

  @Column(name = "household_id", nullable = false, updatable = false)
  private UUID householdId;

  @Column(name = "product_id")
  private UUID productId;

  @Enumerated(EnumType.STRING)
  @Column(name = "kind", nullable = false, length = 16)
  private ItemKind kind;

  @Column(name = "quantity", nullable = false, precision = 12, scale = 3)
  private BigDecimal quantity;

  @Enumerated(EnumType.STRING)
  @Column(name = "unit", nullable = false, length = 8)
  private Unit unit;

  @Enumerated(EnumType.STRING)
  @Column(name = "location", nullable = false, length = 16)
  private Location location;

  @Enumerated(EnumType.STRING)
  @Column(name = "state", nullable = false, length = 16)
  private ItemState state;

  @Column(name = "purchased_on")
  private LocalDate purchasedOn;

  @Column(name = "printed_expiry")
  private LocalDate printedExpiry;

  @Column(name = "location_since", nullable = false)
  private Instant locationSince;

  @Column(name = "opened_at")
  private Instant openedAt;

  @Column(name = "thawed_at")
  private Instant thawedAt;

  @Column(name = "expires_on")
  private LocalDate expiresOn;

  @Enumerated(EnumType.STRING)
  @Column(name = "expiry_source", length = 16)
  private ExpirySource expirySource;

  @Column(name = "recipe_ref", length = 255)
  private String recipeRef;

  @Column(name = "portions")
  private Integer portions;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  @Column(name = "updated_by")
  private UUID updatedBy;

  @Column(name = "deleted_at")
  private Instant deletedAt;

  protected InventoryItem() {
    // Constructor vacío exigido por JPA.
  }

  public InventoryItem(
      UUID id,
      UUID householdId,
      UUID productId,
      ItemKind kind,
      BigDecimal quantity,
      Unit unit,
      Location location,
      ItemState state,
      LocalDate purchasedOn,
      LocalDate printedExpiry,
      LocalDate expiresOn,
      ExpirySource expirySource,
      Instant openedAt,
      Instant thawedAt,
      String recipeRef,
      Integer portions,
      UUID actor,
      Instant now) {
    this.id = id;
    this.householdId = householdId;
    this.productId = productId;
    this.kind = kind;
    this.quantity = quantity;
    this.unit = unit;
    this.location = location;
    this.state = state;
    this.purchasedOn = purchasedOn;
    this.printedExpiry = printedExpiry;
    this.locationSince = now;
    this.openedAt = openedAt;
    this.thawedAt = thawedAt;
    this.expiresOn = expiresOn;
    this.expirySource = expirySource;
    this.recipeRef = recipeRef;
    this.portions = portions;
    this.createdAt = now;
    this.updatedAt = now;
    this.updatedBy = actor;
  }

  public void replaceDetails(
      UUID productId,
      ItemKind kind,
      BigDecimal quantity,
      Unit unit,
      Location location,
      ItemState state,
      LocalDate purchasedOn,
      LocalDate printedExpiry,
      LocalDate expiresOn,
      ExpirySource expirySource,
      Instant openedAt,
      Instant thawedAt,
      String recipeRef,
      Integer portions,
      Instant locationSince,
      UUID actor,
      Instant now) {
    this.productId = productId;
    this.kind = kind;
    this.quantity = quantity;
    this.unit = unit;
    this.location = location;
    this.state = state;
    this.purchasedOn = purchasedOn;
    this.printedExpiry = printedExpiry;
    this.openedAt = openedAt;
    this.thawedAt = thawedAt;
    this.expiresOn = expiresOn;
    this.expirySource = expirySource;
    this.recipeRef = recipeRef;
    this.portions = portions;
    this.locationSince = locationSince;
    this.updatedAt = now;
    this.updatedBy = actor;
  }

  public void moveTo(Location target, UUID actor, Instant now) {
    this.location = target;
    this.locationSince = now;
    this.updatedAt = now;
    this.updatedBy = actor;
  }

  public void changeState(ItemState newState, UUID actor, Instant now) {
    this.state = newState;
    this.updatedAt = now;
    this.updatedBy = actor;
  }

  /** Abrir fija el instante de apertura que usará el cliente para calcular la caducidad. */
  public void markOpened(Instant openedAt, UUID actor, Instant now) {
    this.openedAt = openedAt;
    this.updatedAt = now;
    this.updatedBy = actor;
  }

  /** Descongelar fija el instante de descongelación que usará el cliente. */
  public void markThawed(Instant thawedAt, UUID actor, Instant now) {
    this.thawedAt = thawedAt;
    this.updatedAt = now;
    this.updatedBy = actor;
  }

  public void changeExpiry(
      LocalDate expiresOn, ExpirySource expirySource, UUID actor, Instant now) {
    this.expiresOn = expiresOn;
    this.expirySource = expirySource;
    this.updatedAt = now;
    this.updatedBy = actor;
  }

  public void reduceQuantity(BigDecimal newQuantity, UUID actor, Instant now) {
    this.quantity = newQuantity;
    this.updatedAt = now;
    this.updatedBy = actor;
  }

  public void softDelete(UUID actor, Instant now) {
    this.deletedAt = now;
    this.updatedAt = now;
    this.updatedBy = actor;
  }

  /** Revive un lote borrado lógicamente. Solo lo usa la sincronización (última escritura gana). */
  public void restore(UUID actor, Instant now) {
    this.deletedAt = null;
    this.updatedAt = now;
    this.updatedBy = actor;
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

  public ItemKind getKind() {
    return kind;
  }

  public BigDecimal getQuantity() {
    return quantity;
  }

  public Unit getUnit() {
    return unit;
  }

  public Location getLocation() {
    return location;
  }

  public ItemState getState() {
    return state;
  }

  public LocalDate getPurchasedOn() {
    return purchasedOn;
  }

  public LocalDate getPrintedExpiry() {
    return printedExpiry;
  }

  public Instant getLocationSince() {
    return locationSince;
  }

  public Instant getOpenedAt() {
    return openedAt;
  }

  public Instant getThawedAt() {
    return thawedAt;
  }

  public LocalDate getExpiresOn() {
    return expiresOn;
  }

  public ExpirySource getExpirySource() {
    return expirySource;
  }

  public String getRecipeRef() {
    return recipeRef;
  }

  public Integer getPortions() {
    return portions;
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

  public Instant getDeletedAt() {
    return deletedAt;
  }
}
