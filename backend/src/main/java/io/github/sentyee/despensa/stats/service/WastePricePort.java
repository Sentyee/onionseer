package io.github.sentyee.despensa.stats.service;

import io.github.sentyee.despensa.stats.domain.WastePriceObservation;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.UUID;

/**
 * Observaciones de precio del propio hogar para valorar desperdicio. Lo implementa prices (dueño de
 * price_observations); stats no accede a sus repositorios.
 */
public interface WastePricePort {

  /**
   * Observaciones de los productos indicados con {@code observedOn <= toInclusive}. La selección de
   * la última por producto y unidad base es responsabilidad del calculador.
   */
  List<WastePriceObservation> loadObservations(
      UUID householdId, Collection<UUID> productIds, LocalDate toInclusive);
}
