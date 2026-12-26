package io.github.sentyee.despensa.prices.repository;

import io.github.sentyee.despensa.prices.domain.PriceObservation;
import java.time.LocalDate;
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

  @Query(
      "select p from PriceObservation p"
          + " where p.householdId = :householdId and p.productId = :productId"
          + " and p.observedOn >= :from and p.observedOn <= :to"
          + " order by p.observedOn desc, p.receiptLineId asc")
  List<PriceObservation> findForProductBetween(
      @Param("householdId") UUID householdId,
      @Param("productId") UUID productId,
      @Param("from") LocalDate from,
      @Param("to") LocalDate to);

  @Query(
      "select p from PriceObservation p"
          + " where p.householdId = :householdId"
          + " and p.observedOn >= :from and p.observedOn <= :to"
          + " order by p.observedOn desc, p.receiptLineId asc")
  List<PriceObservation> findForHouseholdBetween(
      @Param("householdId") UUID householdId,
      @Param("from") LocalDate from,
      @Param("to") LocalDate to);

  /** Observaciones de varios productos hasta una fecha final inclusiva (estadísticas). */
  @Query(
      "select p from PriceObservation p"
          + " where p.householdId = :householdId and p.productId in :productIds"
          + " and p.observedOn <= :toInclusive")
  List<PriceObservation> findForProductsUpTo(
      @Param("householdId") UUID householdId,
      @Param("productIds") Collection<UUID> productIds,
      @Param("toInclusive") LocalDate toInclusive);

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
