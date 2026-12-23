package io.github.sentyee.despensa.catalog.client;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/** Configuración del proveedor de códigos de barras y de su caché en memoria. */
@ConfigurationProperties(prefix = "barcodes")
public record BarcodeProperties(Provider provider, Cache cache) {

  public record Provider(
      String baseUrl, String userAgent, Duration connectTimeout, Duration readTimeout) {}

  public record Cache(Duration positiveTtl, Duration negativeTtl, long maxSize) {}
}
