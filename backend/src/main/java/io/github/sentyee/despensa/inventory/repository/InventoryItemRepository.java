package io.github.sentyee.despensa.inventory.repository;

import io.github.sentyee.despensa.inventory.domain.InventoryItem;
import jakarta.persistence.LockModeType;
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

  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query(
      "select i from InventoryItem i"
          + " where i.id = :id and i.householdId = :householdId and i.deletedAt is null")
  Optional<InventoryItem> findActiveForUpdate(
      @Param("id") UUID id, @Param("householdId") UUID householdId);
}
