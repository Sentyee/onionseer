package io.github.sentyee.despensa.catalog.service;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import com.github.benmanes.caffeine.cache.Expiry;
import com.github.benmanes.caffeine.cache.Ticker;
import io.github.sentyee.despensa.catalog.client.BarcodeProperties;
import io.github.sentyee.despensa.catalog.client.ExternalBarcodeProduct;
import java.util.Optional;
import java.util.function.Function;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

/**
 * Caché en memoria de las consultas al proveedor externo. Cachea tanto resultados encontrados como
 * "no encontrado" (con TTL más corto); los errores del proveedor no se cachean porque la función de
 * carga lanza excepción. Caffeine hace single-flight por código.
 */
@Component
public class BarcodeCache {

  private final Cache<String, Optional<ExternalBarcodeProduct>> cache;
  private final long positiveTtlNanos;
  private final long negativeTtlNanos;

  @Autowired
  public BarcodeCache(BarcodeProperties properties) {
    this(properties, Ticker.systemTicker());
  }

  static BarcodeCache withTicker(BarcodeProperties properties, Ticker ticker) {
    return new BarcodeCache(properties, ticker);
  }

  private BarcodeCache(BarcodeProperties properties, Ticker ticker) {
    this.positiveTtlNanos = properties.cache().positiveTtl().toNanos();
    this.negativeTtlNanos = properties.cache().negativeTtl().toNanos();
    this.cache =
        Caffeine.newBuilder()
            .maximumSize(properties.cache().maxSize())
            .ticker(ticker)
            .expireAfter(
                new Expiry<String, Optional<ExternalBarcodeProduct>>() {
                  @Override
                  public long expireAfterCreate(
                      String key, Optional<ExternalBarcodeProduct> value, long currentTime) {
                    return ttlFor(value);
                  }

                  @Override
                  public long expireAfterUpdate(
                      String key,
                      Optional<ExternalBarcodeProduct> value,
                      long currentTime,
                      long currentDuration) {
                    return ttlFor(value);
                  }

                  @Override
                  public long expireAfterRead(
                      String key,
                      Optional<ExternalBarcodeProduct> value,
                      long currentTime,
                      long currentDuration) {
                    return currentDuration;
                  }
                })
            .build();
  }

  private long ttlFor(Optional<ExternalBarcodeProduct> value) {
    return value.isPresent() ? positiveTtlNanos : negativeTtlNanos;
  }

  /**
   * Devuelve el valor cacheado o ejecuta el cargador una sola vez por código. Si el cargador lanza
   * una excepción, no se guarda nada en caché.
   */
  public Optional<ExternalBarcodeProduct> getOrLoad(
      String barcode, Function<String, Optional<ExternalBarcodeProduct>> loader) {
    return cache.get(barcode, loader);
  }
}
