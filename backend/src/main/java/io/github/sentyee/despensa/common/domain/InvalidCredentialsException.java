package io.github.sentyee.despensa.common.domain;

/** Email o contraseña incorrectos. Se traduce a HTTP 401 sin revelar cuál de los dos falló. */
public class InvalidCredentialsException extends RuntimeException {

  public InvalidCredentialsException() {
    super("invalid credentials");
  }
}
