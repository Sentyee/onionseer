package io.github.sentyee.despensa.common.domain;

/**
 * Datos de inventario incoherentes (por ejemplo, una caducidad sin origen, anterior a la compra o
 * fuera de un rango razonable, o un producto/cantidad que no cuadran). Se traduce a HTTP 400.
 */
public class InvalidInventoryDataException extends RuntimeException {

  public InvalidInventoryDataException() {
    super("invalid inventory data");
  }
}
