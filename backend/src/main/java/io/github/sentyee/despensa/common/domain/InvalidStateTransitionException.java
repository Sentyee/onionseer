package io.github.sentyee.despensa.common.domain;

/**
 * Acción incompatible con el estado actual del lote (abrir algo ya abierto, descongelar algo que no
 * está en el congelador o moverlo a la ubicación en la que ya está). Se traduce a HTTP 409.
 */
public class InvalidStateTransitionException extends RuntimeException {

  public InvalidStateTransitionException() {
    super("invalid state transition");
  }
}
