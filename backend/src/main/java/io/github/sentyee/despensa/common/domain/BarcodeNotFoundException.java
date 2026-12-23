package io.github.sentyee.despensa.common.domain;

/**
 * El código es válido pero Open Food Facts no lo conoce o no tiene un nombre utilizable. Se traduce
 * a 404 con un código propio para que la app distinga "no encontrado" de otros errores.
 */
public class BarcodeNotFoundException extends RuntimeException {

  public BarcodeNotFoundException() {
    super("barcode not found");
  }
}
