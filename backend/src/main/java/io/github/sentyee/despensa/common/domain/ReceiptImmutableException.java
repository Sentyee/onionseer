package io.github.sentyee.despensa.common.domain;

/** Un ticket ya confirmado no se puede editar ni confirmar de nuevo con cambios. HTTP 409. */
public class ReceiptImmutableException extends RuntimeException {

  public ReceiptImmutableException() {
    super("receipt is immutable");
  }
}
