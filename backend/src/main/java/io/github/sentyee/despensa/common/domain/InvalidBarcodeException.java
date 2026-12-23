package io.github.sentyee.despensa.common.domain;

/** El código de barras recibido no tiene un formato admitido (8–14 dígitos). Se traduce a 400. */
public class InvalidBarcodeException extends RuntimeException {

  public InvalidBarcodeException() {
    super("invalid barcode");
  }
}
