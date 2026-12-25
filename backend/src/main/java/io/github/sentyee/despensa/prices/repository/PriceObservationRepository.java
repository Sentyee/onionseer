package io.github.sentyee.despensa.prices.repository;

import io.github.sentyee.despensa.prices.domain.PriceObservation;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface PriceObservationRepository extends JpaRepository<PriceObservation, UUID> {

  boolean existsByReceiptLineId(UUID receiptLineId);

  List<PriceObservation> findByHouseholdIdAndProductIdOrderByObservedOnDescCreatedAtDesc(
      UUID householdId, UUID productId);

  List<PriceObservation> findByHouseholdIdAndReceiptLineIdIn(
      UUID householdId, Collection<UUID> receiptLineIds);

  @Modifying(flushAutomatically = true, clearAutomatically = true)
  @Query(
      "delete from PriceObservation p"
          + " where p.householdId = :householdId and p.receiptLineId in :receiptLineIds")
  int deleteForReceiptLines(
      @Param("householdId") UUID householdId,
      @Param("receiptLineIds") Collection<UUID> receiptLineIds);
}
