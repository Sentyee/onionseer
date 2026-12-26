package io.github.sentyee.despensa.common.domain;

/** Token de recuperación de contraseña ausente, caducado o ya utilizado (400). */
public class InvalidPasswordResetException extends RuntimeException {

  public InvalidPasswordResetException() {
    super("Token de recuperación de contraseña no válido");
  }
}
