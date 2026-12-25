package io.github.sentyee.despensa.receipts.repository;

import io.github.sentyee.despensa.receipts.domain.Store;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface StoreRepository extends JpaRepository<Store, UUID> {

  Optional<Store> findByHouseholdIdAndNormalizedName(UUID householdId, String normalizedName);

  Optional<Store> findByIdAndHouseholdId(UUID id, UUID householdId);

  List<Store> findByHouseholdIdOrderByNameAsc(UUID householdId);

  List<Store> findByHouseholdIdAndIdIn(UUID householdId, Collection<UUID> ids);
}
