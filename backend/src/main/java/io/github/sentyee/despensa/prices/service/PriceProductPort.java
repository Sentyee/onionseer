package io.github.sentyee.despensa.prices.service;

import io.github.sentyee.despensa.prices.domain.PriceProductData;
import java.util.Collection;
import java.util.Map;
import java.util.UUID;

/**
 * Datos de producto que necesita el módulo prices para nombrar y agrupar observaciones. Lo
 * implementa inventory (dueño de products y del catálogo); prices no accede a sus repositorios.
 */
public interface PriceProductPort {

  /**
   * Productos por id dentro del hogar, incluidos los borrados lógicamente. El grupo se resuelve por
   * alimento del catálogo, después por {@code products.food_group} y, si no hay, como {@code
   * SIN_CLASIFICAR}.
   */
  Map<UUID, PriceProductData> loadProducts(UUID householdId, Collection<UUID> productIds);
}
