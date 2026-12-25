package io.github.sentyee.despensa.prices.service;

import io.github.sentyee.despensa.common.service.DatabaseClock;
import io.github.sentyee.despensa.prices.domain.PriceNormalization;
import io.github.sentyee.despensa.prices.domain.PriceNormalizer;
import io.github.sentyee.despensa.prices.domain.PriceObservation;
import io.github.sentyee.despensa.prices.repository.PriceObservationRepository;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Gestión de observaciones de precio. Solo el módulo receipts escribe aquí, tras confirmar un
 * ticket; no se exponen endpoints de historial/comparador en la Fase 7.
 */
@Service
@Transactional
public class PriceObservationService {

  private final PriceObservationRepository repository;
  private final DatabaseClock clock;

  public PriceObservationService(PriceObservationRepository repository, DatabaseClock clock) {
    this.repository = repository;
    this.clock = clock;
  }

  /**
   * Registra una observación por línea confirmada. Es idempotente por línea: un reintento no
   * duplica filas. El precio unitario de la observación usa el precio impreso en la línea cuando
   * existe y, si falta, el importe total dividido por la cantidad con 2 decimales.
   */
  public void recordConfirmedLines(
      UUID householdId, UUID storeId, LocalDate observedOn, List<PriceObservationInput> lines) {
    if (observedOn == null) {
      throw new IllegalArgumentException("observedOn is required");
    }
    if (lines == null || lines.isEmpty()) {
      return;
    }
    Instant now = clock.now();
    for (PriceObservationInput line : lines) {
      if (repository.existsByReceiptLineId(line.receiptLineId())) {
        continue;
      }
      PriceNormalization normalization =
          PriceNormalizer.normalize(line.quantity(), line.unit(), line.totalPrice());
      BigDecimal unitPrice =
          line.unitPrice() != null
              ? line.unitPrice().setScale(2, RoundingMode.HALF_UP)
              : line.totalPrice().divide(line.quantity(), 2, RoundingMode.HALF_UP);
      repository.save(
          new PriceObservation(
              UUID.randomUUID(),
              householdId,
              line.productId(),
              storeId,
              line.receiptLineId(),
              observedOn,
              unitPrice,
              line.totalPrice(),
              normalization.normalizedPrice(),
              normalization.baseUnit(),
              now));
    }
  }

  /** Elimina las observaciones de un ticket borrado lógicamente. */
  public void deleteForReceiptLines(UUID householdId, Collection<UUID> receiptLineIds) {
    if (receiptLineIds == null || receiptLineIds.isEmpty()) {
      return;
    }
    repository.deleteForReceiptLines(householdId, receiptLineIds);
  }
}
