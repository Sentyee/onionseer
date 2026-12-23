package io.github.sentyee.despensa.catalog.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.github.benmanes.caffeine.cache.Ticker;
import io.github.sentyee.despensa.catalog.client.BarcodeProperties;
import io.github.sentyee.despensa.catalog.client.ExternalBarcodeProduct;
import java.time.Duration;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.Test;

class BarcodeCacheTest {

  private static final ExternalBarcodeProduct PRODUCT =
      new ExternalBarcodeProduct(
          "8412345678905", "Leche", "Leche", "Milk", "Marca", List.of("en:milks"), "l");

  private static BarcodeProperties properties(Duration positive, Duration negative) {
    return new BarcodeProperties(
        new BarcodeProperties.Provider(
            "https://off.test",
            "Test/1.0 (test@example.com)",
            Duration.ofSeconds(1),
            Duration.ofSeconds(2)),
        new BarcodeProperties.Cache(positive, negative, 100));
  }

  @Test
  void cachesPositiveAndNegativeResultsUntilTheirTtlExpires() {
    AtomicLong nanos = new AtomicLong();
    Ticker ticker = nanos::get;
    BarcodeCache cache =
        BarcodeCache.withTicker(properties(Duration.ofSeconds(10), Duration.ofSeconds(5)), ticker);

    AtomicInteger positiveCalls = new AtomicInteger();
    assertThat(
            cache.getOrLoad(
                "8412345678905",
                code -> {
                  positiveCalls.incrementAndGet();
                  return Optional.of(PRODUCT);
                }))
        .contains(PRODUCT);
    assertThat(
            cache.getOrLoad(
                "8412345678905",
                code -> {
                  positiveCalls.incrementAndGet();
                  return Optional.empty();
                }))
        .contains(PRODUCT);
    assertThat(positiveCalls).hasValue(1);

    nanos.set(Duration.ofSeconds(11).toNanos());
    assertThat(
            cache.getOrLoad(
                "8412345678905",
                code -> {
                  positiveCalls.incrementAndGet();
                  return Optional.empty();
                }))
        .isEmpty();
    assertThat(positiveCalls).hasValue(2);

    AtomicInteger negativeCalls = new AtomicInteger();
    assertThat(
            cache.getOrLoad(
                "0000000000000",
                code -> {
                  negativeCalls.incrementAndGet();
                  return Optional.empty();
                }))
        .isEmpty();
    assertThat(
            cache.getOrLoad(
                "0000000000000",
                code -> {
                  negativeCalls.incrementAndGet();
                  return Optional.of(PRODUCT);
                }))
        .isEmpty();
    assertThat(negativeCalls).hasValue(1);

    nanos.set(nanos.get() + Duration.ofSeconds(6).toNanos());
    assertThat(
            cache.getOrLoad(
                "0000000000000",
                code -> {
                  negativeCalls.incrementAndGet();
                  return Optional.of(PRODUCT);
                }))
        .contains(PRODUCT);
    assertThat(negativeCalls).hasValue(2);
  }

  @Test
  void doesNotCacheLoaderExceptions() {
    BarcodeCache cache =
        BarcodeCache.withTicker(properties(Duration.ofHours(1), Duration.ofMinutes(10)), () -> 0L);
    AtomicInteger calls = new AtomicInteger();

    assertThatThrownBy(
            () ->
                cache.getOrLoad(
                    "8412345678905",
                    code -> {
                      calls.incrementAndGet();
                      throw new IllegalStateException("proveedor caído");
                    }))
        .isInstanceOf(IllegalStateException.class);

    assertThat(
            cache.getOrLoad(
                "8412345678905",
                code -> {
                  calls.incrementAndGet();
                  return Optional.of(PRODUCT);
                }))
        .contains(PRODUCT);
    assertThat(calls).hasValue(2);
  }
}
