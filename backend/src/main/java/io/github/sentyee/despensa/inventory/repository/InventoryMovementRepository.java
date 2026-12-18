package io.github.sentyee.despensa.inventory.repository;

import io.github.sentyee.despensa.inventory.domain.InventoryMovement;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

public interface InventoryMovementRepository extends JpaRepository<InventoryMovement, UUID> {

  Page<InventoryMovement> findByItemIdAndHouseholdId(
      UUID itemId, UUID householdId, Pageable pageable);
}
