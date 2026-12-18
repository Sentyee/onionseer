package io.github.sentyee.despensa.common.domain;

/**
 * Código de invitación inexistente, caducado o ya consumido. Se usa la misma excepción para los
 * tres casos para no filtrar detalles y se traduce a 400.
 */
public class InvalidInvitationException extends RuntimeException {

  public InvalidInvitationException() {
    super("invalid or expired invitation");
  }
}
