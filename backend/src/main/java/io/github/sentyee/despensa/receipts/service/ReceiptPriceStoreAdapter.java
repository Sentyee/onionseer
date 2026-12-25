package io.github.sentyee.despensa.receipts.service;

import io.github.sentyee.despensa.prices.service.PriceStorePort;
import io.github.sentyee.despensa.receipts.domain.Store;
import io.github.sentyee.despensa.receipts.repository.StoreRepository;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Nombres de tienda del hogar para el módulo prices, usando el repositorio propio de receipts. */
@Service
@Transactional(readOnly = true)
public class ReceiptPriceStoreAdapter implements PriceStorePort {

  private final StoreRepository storeRepository;

  public ReceiptPriceStoreAdapter(StoreRepository storeRepository) {
    this.storeRepository = storeRepository;
  }

  @Override
  public Map<UUID, String> loadStoreNames(UUID householdId, Collection<UUID> storeIds) {
    if (storeIds == null || storeIds.isEmpty()) {
      return Map.of();
    }
    List<Store> stores = storeRepository.findByHouseholdIdAndIdIn(householdId, storeIds);
    Map<UUID, String> result = new HashMap<>();
    for (Store store : stores) {
      result.put(store.getId(), store.getName());
    }
    return Map.copyOf(result);
  }
}
