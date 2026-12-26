package io.github.sentyee.despensa.common.security;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;

/**
 * Almacén en memoria de contadores por regla y cliente con ventana fija acotada. Cada regla usa una
 * caché Caffeine con expiración por escritura y tamaño máximo para no crecer sin límite. Solo es
 * válido para una única instancia del backend; un despliegue horizontal necesitaría un almacén
 * compartido.
 */
public class RateLimitStore {

  private static final long DEFAULT_MAX_KEYS = 10_000;

  private final long maxKeys;
  private final Clock clock;
  private final ConcurrentMap<String, Cache<String, Counter>> caches = new ConcurrentHashMap<>();

  public RateLimitStore(long maxKeys, Clock clock) {
    this.maxKeys = maxKeys > 0 ? maxKeys : DEFAULT_MAX_KEYS;
    this.clock = clock;
  }

  public Decision tryAcquire(String ruleName, int limit, Duration window, String clientKey) {
    if (limit <= 0 || window == null || window.isZero() || window.isNegative()) {
      return Decision.permit();
    }
    Cache<String, Counter> cache =
        caches.computeIfAbsent(
            ruleName,
            name -> Caffeine.newBuilder().expireAfterWrite(window).maximumSize(maxKeys).build());
    Instant now = clock.instant();
    Counter counter =
        cache
            .asMap()
            .compute(
                clientKey,
                (key, existing) -> {
                  if (existing == null || !now.isBefore(existing.resetAt())) {
                    return new Counter(1, now.plus(window));
                  }
                  return new Counter(existing.count() + 1, existing.resetAt());
                });
    if (counter.count() > limit) {
      long remainingMillis = Duration.between(now, counter.resetAt()).toMillis();
      long retryAfterSeconds = Math.max(1, (remainingMillis + 999) / 1000);
      return Decision.deny(retryAfterSeconds);
    }
    return Decision.permit();
  }

  private record Counter(int count, Instant resetAt) {}

  /** Resultado de evaluar una petición frente a una regla. */
  public record Decision(boolean allowed, long retryAfterSeconds) {

    public static Decision permit() {
      return new Decision(true, 0);
    }

    public static Decision deny(long retryAfterSeconds) {
      return new Decision(false, retryAfterSeconds);
    }
  }
}
