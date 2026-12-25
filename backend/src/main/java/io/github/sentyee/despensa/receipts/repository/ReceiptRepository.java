package io.github.sentyee.despensa.receipts.repository;

import io.github.sentyee.despensa.receipts.domain.Receipt;
import io.github.sentyee.despensa.receipts.domain.ReceiptStatus;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ReceiptRepository extends JpaRepository<Receipt, UUID> {

  Optional<Receipt> findByIdAndHouseholdId(UUID id, UUID householdId);

  Optional<Receipt> findByIdAndHouseholdIdAndDeletedAtIsNull(UUID id, UUID householdId);

  Page<Receipt> findByHouseholdIdAndDeletedAtIsNull(UUID householdId, Pageable pageable);

  Page<Receipt> findByHouseholdIdAndStatusAndDeletedAtIsNull(
      UUID householdId, ReceiptStatus status, Pageable pageable);
}
