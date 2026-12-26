package io.github.sentyee.despensa.prices.service;

import io.github.sentyee.despensa.prices.domain.PriceObservation;
import io.github.sentyee.despensa.prices.repository.PriceObservationRepository;
import io.github.sentyee.despensa.stats.domain.WasteBaseUnit;
import io.github.sentyee.despensa.stats.domain.WastePriceObservation;
import io.github.sentyee.despensa.stats.service.WastePricePort;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Adaptador del puerto de precios para estadísticas: lee las observaciones del propio hogar hasta
 * la fecha final del periodo. No depende de receipts ni recrea reglas de negocio.
 */
@Service
@Transactional(readOnly = true)
public class PriceWasteAdapter implements WastePricePort {

  private final PriceObservationRepository repository;

  public PriceWasteAdapter(PriceObservationRepository repository) {
    this.repository = repository;
  }

  @Override
  public List<WastePriceObservation> loadObservations(
      UUID householdId, Collection<UUID> productIds, LocalDate toInclusive) {
    if (productIds == null || productIds.isEmpty() || toInclusive == null) {
      return List.of();
    }
    List<PriceObservation> observations =
        repository.findForProductsUpTo(householdId, productIds, toInclusive);
    List<WastePriceObservation> result = new ArrayList<>();
    for (PriceObservation observation : observations) {
      if (observation.getBaseUnit() == null) {
        continue;
      }
      result.add(
          new WastePriceObservation(
              observation.getProductId(),
              observation.getObservedOn(),
              observation.getReceiptLineId(),
              observation.getNormalizedPrice(),
              WasteBaseUnit.valueOf(observation.getBaseUnit().name())));
    }
    return result;
  }
}
