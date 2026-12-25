package io.github.sentyee.despensa.prices.service;

import java.util.Collection;
import java.util.Map;
import java.util.UUID;

/**
 * Nombres de tienda para las respuestas de precios. Lo implementa receipts (dueño de stores); la
 * dirección de dependencia queda receipts → prices, nunca al revés.
 */
public interface PriceStorePort {

  Map<UUID, String> loadStoreNames(UUID householdId, Collection<UUID> storeIds);
}
