package io.github.sentyee.despensa.inventory.repository;

import io.github.sentyee.despensa.inventory.domain.InventoryMovement;
import io.github.sentyee.despensa.inventory.domain.MovementType;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface InventoryMovementRepository extends JpaRepository<InventoryMovement, UUID> {

  Page<InventoryMovement> findByItemIdAndHouseholdId(
      UUID itemId, UUID householdId, Pageable pageable);

  List<InventoryMovement> findByHouseholdId(UUID householdId);

  List<InventoryMovement> findByHouseholdIdAndCreatedAtGreaterThanEqual(
      UUID householdId, Instant createdAt);

  /** Movimientos de un tipo en un rango semiabierto de instantes (para la semana del hogar). */
  @Query(
      "select m from InventoryMovement m"
          + " where m.householdId = :householdId and m.type = :type"
          + " and m.createdAt >= :fromInclusive and m.createdAt < :toExclusive")
  List<InventoryMovement> findByHouseholdAndTypeInRange(
      @Param("householdId") UUID householdId,
      @Param("type") MovementType type,
      @Param("fromInclusive") Instant fromInclusive,
      @Param("toExclusive") Instant toExclusive);

  /** Movimientos de varios tipos en un rango semiabierto, para estadísticas de desperdicio. */
  @Query(
      "select m from InventoryMovement m"
          + " where m.householdId = :householdId and m.type in :types"
          + " and m.createdAt >= :fromInclusive and m.createdAt < :toExclusive"
          + " order by m.createdAt asc, m.id asc")
  List<InventoryMovement> findByHouseholdAndTypesInRange(
      @Param("householdId") UUID householdId,
      @Param("types") Collection<MovementType> types,
      @Param("fromInclusive") Instant fromInclusive,
      @Param("toExclusive") Instant toExclusive);

  /** Historial completo de cantidades de los lotes implicados, en orden cronológico estable. */
  @Query(
      "select m from InventoryMovement m"
          + " where m.householdId = :householdId and m.itemId in :itemIds"
          + " order by m.createdAt asc, m.id asc")
  List<InventoryMovement> findByHouseholdAndItemIds(
      @Param("householdId") UUID householdId, @Param("itemIds") Collection<UUID> itemIds);
}
