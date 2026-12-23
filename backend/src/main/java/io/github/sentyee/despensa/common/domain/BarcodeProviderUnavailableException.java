package io.github.sentyee.despensa.common.domain;

/**
 * Open Food Facts falló (red, timeout, 429 o 5xx). Se traduce a 503 para que la app rellene a mano.
 */
public class BarcodeProviderUnavailableException extends RuntimeException {

  public BarcodeProviderUnavailableException() {
    super("barcode provider unavailable");
  }

  public BarcodeProviderUnavailableException(Throwable cause) {
    super("barcode provider unavailable", cause);
  }
}
