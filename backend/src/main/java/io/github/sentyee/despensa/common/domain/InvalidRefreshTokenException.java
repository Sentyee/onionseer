package io.github.sentyee.despensa.common.domain;

/** Refresh token desconocido, caducado, revocado o reutilizado. Se traduce a HTTP 401. */
public class InvalidRefreshTokenException extends RuntimeException {

  public InvalidRefreshTokenException() {
    super("invalid refresh token");
  }
}
