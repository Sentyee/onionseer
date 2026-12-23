package io.github.sentyee.despensa.shopping.repository;

import io.github.sentyee.despensa.shopping.domain.ShoppingItem;
import io.github.sentyee.despensa.shopping.domain.ShoppingSource;
import io.github.sentyee.despensa.shopping.domain.ShoppingStatus;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ShoppingItemRepository extends JpaRepository<ShoppingItem, UUID> {

  Page<ShoppingItem> findByHouseholdIdAndStatusAndDeletedAtIsNull(
      UUID householdId, ShoppingStatus status, Pageable pageable);

  Optional<ShoppingItem> findByIdAndHouseholdId(UUID id, UUID householdId);

  Optional<ShoppingItem> findByIdAndHouseholdIdAndDeletedAtIsNull(UUID id, UUID householdId);

  List<ShoppingItem> findByHouseholdId(UUID householdId);

  List<ShoppingItem> findByHouseholdIdAndUpdatedAtGreaterThanEqual(
      UUID householdId, Instant updatedAt);

  List<ShoppingItem> findByHouseholdIdAndStatusAndDeletedAtIsNull(
      UUID householdId, ShoppingStatus status);

  Optional<ShoppingItem> findByHouseholdIdAndProductIdAndStatusAndDeletedAtIsNull(
      UUID householdId, UUID productId, ShoppingStatus status);

  boolean existsByHouseholdIdAndProductIdAndStatusAndDeletedAtIsNullAndIdNot(
      UUID householdId, UUID productId, ShoppingStatus status, UUID id);

  List<ShoppingItem> findByHouseholdIdAndProductIdAndSourceAndStatusAndDeletedAtIsNull(
      UUID householdId, UUID productId, ShoppingSource source, ShoppingStatus status);
}
