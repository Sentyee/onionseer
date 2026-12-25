package io.github.sentyee.despensa.receipts.repository;

import io.github.sentyee.despensa.receipts.domain.ReceiptLine;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ReceiptLineRepository extends JpaRepository<ReceiptLine, UUID> {

  List<ReceiptLine> findByReceiptIdOrderByLineNoAsc(UUID receiptId);

  Optional<ReceiptLine> findByIdAndReceiptId(UUID id, UUID receiptId);
}
