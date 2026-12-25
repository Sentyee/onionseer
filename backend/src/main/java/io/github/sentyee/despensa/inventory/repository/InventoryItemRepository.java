package io.github.sentyee.despensa.inventory.repository;

import io.github.sentyee.despensa.inventory.domain.InventoryItem;
import io.github.sentyee.despensa.inventory.domain.ItemKind;
import io.github.sentyee.despensa.inventory.domain.Unit;
import jakarta.persistence.LockModeType;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface InventoryItemRepository
    extends JpaRepository<InventoryItem, UUID>, JpaSpecificationExecutor<InventoryItem> {

  Optional<InventoryItem> findByIdAndHouseholdIdAndDeletedAtIsNull(UUID id, UUID householdId);

  Optional<InventoryItem> findByIdAndHouseholdId(UUID id, UUID householdId);

  long countByHouseholdIdAndProductIdAndDeletedAtIsNull(UUID householdId, UUID productId);

  /**
   * Suma de cantidades de los lotes activos de un producto con el tipo y la unidad exactos. La usa
   * el recálculo de la lista automática: sin conversiones entre unidades y en todas las
   * ubicaciones. Devuelve NULL si no hay lotes que sumen.
   */
  @Query(
      "select sum(i.quantity) from InventoryItem i"
          + " where i.householdId = :householdId and i.productId = :productId"
          + " and i.kind = :kind and i.unit = :unit and i.deletedAt is null")
  BigDecimal sumActiveQuantity(
      @Param("householdId") UUID householdId,
      @Param("productId") UUID productId,
      @Param("kind") ItemKind kind,
      @Param("unit") Unit unit);

  List<InventoryItem> findByHouseholdId(UUID householdId);

  List<InventoryItem> findByHouseholdIdAndDeletedAtIsNull(UUID householdId);

  List<InventoryItem> findByHouseholdIdAndUpdatedAtGreaterThanEqual(
      UUID householdId, Instant updatedAt);

  /** Lotes por ids dentro del hogar, incluidos los borrados lógicamente (historial). */
  @Query("select i from InventoryItem i where i.householdId = :householdId and i.id in :ids")
  List<InventoryItem> findByHouseholdIdAndIdIn(
      @Param("householdId") UUID householdId, @Param("ids") Collection<UUID> ids);

  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query(
      "select i from InventoryItem i"
          + " where i.id = :id and i.householdId = :householdId and i.deletedAt is null")
  Optional<InventoryItem> findActiveForUpdate(
      @Param("id") UUID id, @Param("householdId") UUID householdId);
}
