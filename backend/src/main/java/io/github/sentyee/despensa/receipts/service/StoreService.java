package io.github.sentyee.despensa.receipts.service;

import io.github.sentyee.despensa.common.domain.InvalidReceiptDataException;
import io.github.sentyee.despensa.common.domain.ResourceNotFoundException;
import io.github.sentyee.despensa.common.service.DatabaseClock;
import io.github.sentyee.despensa.households.service.HouseholdAccess;
import io.github.sentyee.despensa.receipts.api.StoreResponse;
import io.github.sentyee.despensa.receipts.domain.Store;
import io.github.sentyee.despensa.receipts.mapper.ReceiptMapper;
import io.github.sentyee.despensa.receipts.repository.StoreRepository;
import java.text.Normalizer;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Tiendas del hogar. El nombre normalizado (sin acentos, minúsculas, sin puntuación ni sufijos
 * societarios) es único por hogar; dos tickets de la misma cadena reutilizan la misma tienda.
 */
@Service
@Transactional
public class StoreService {

  private static final int MAX_NAME_LENGTH = 120;

  private final StoreRepository storeRepository;
  private final HouseholdAccess access;
  private final DatabaseClock clock;
  private final ReceiptMapper mapper;

  public StoreService(
      StoreRepository storeRepository,
      HouseholdAccess access,
      DatabaseClock clock,
      ReceiptMapper mapper) {
    this.storeRepository = storeRepository;
    this.access = access;
    this.clock = clock;
    this.mapper = mapper;
  }

  @Transactional(readOnly = true)
  public List<StoreResponse> list(UUID householdId, UUID userId) {
    access.requireMember(householdId, userId);
    return storeRepository.findByHouseholdIdOrderByNameAsc(householdId).stream()
        .map(mapper::toStoreResponse)
        .toList();
  }

  public Store findOrCreate(UUID householdId, String rawName) {
    String displayName = cleanDisplayName(rawName);
    String normalizedName = normalizeName(displayName);
    if (normalizedName.isEmpty() || normalizedName.length() > MAX_NAME_LENGTH) {
      throw new InvalidReceiptDataException("storeName");
    }
    Store existing =
        storeRepository
            .findByHouseholdIdAndNormalizedName(householdId, normalizedName)
            .orElse(null);
    if (existing != null) {
      return existing;
    }
    Instant now = clock.now();
    Store store = new Store(UUID.randomUUID(), householdId, displayName, normalizedName, now);
    return storeRepository.save(store);
  }

  public Store requireById(UUID householdId, UUID storeId) {
    return storeRepository
        .findByIdAndHouseholdId(storeId, householdId)
        .orElseThrow(ResourceNotFoundException::new);
  }

  /** Resuelve una tienda existente por id o crea/reutiliza una por nombre. */
  public Store resolve(UUID householdId, UUID storeId, String storeName) {
    if (storeId != null) {
      return requireById(householdId, storeId);
    }
    if (storeName != null) {
      return findOrCreate(householdId, storeName);
    }
    return null;
  }

  private String cleanDisplayName(String rawName) {
    if (rawName == null) {
      throw new InvalidReceiptDataException("storeName");
    }
    String cleaned = rawName.strip().replaceAll("\\s+", " ");
    if (cleaned.isEmpty() || cleaned.length() > MAX_NAME_LENGTH) {
      throw new InvalidReceiptDataException("storeName");
    }
    return cleaned;
  }

  static String normalizeName(String displayName) {
    String normalized =
        Normalizer.normalize(displayName, Normalizer.Form.NFD)
            .replaceAll("\\p{M}+", "")
            .toLowerCase(Locale.ROOT)
            .replaceAll("[.,;:]+", " ")
            .replaceAll("\\s+", " ")
            .strip();
    String previous;
    do {
      previous = normalized;
      normalized =
          normalized.replaceFirst("\\s+(?:s\\s+a(?:\\s+u)?|s\\s+l(?:\\s+u)?)$", "").strip();
    } while (!normalized.equals(previous));
    return normalized;
  }
}
