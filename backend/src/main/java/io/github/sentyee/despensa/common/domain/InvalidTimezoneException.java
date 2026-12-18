package io.github.sentyee.despensa.common.domain;

/** La zona horaria recibida no es un identificador IANA válido. Se traduce a 400. */
public class InvalidTimezoneException extends RuntimeException {

  public InvalidTimezoneException() {
    super("invalid timezone");
  }
}
