package io.github.sentyee.despensa.common.domain;

/**
 * El usuario pertenece al recurso pero su rol no le permite realizar la acción. Se traduce a 403.
 * Para un no-miembro nunca se usa esta excepción: se lanza {@link ResourceNotFoundException} (404)
 * para no revelar que el recurso existe.
 */
public class ForbiddenOperationException extends RuntimeException {

  public ForbiddenOperationException() {
    super("forbidden operation");
  }
}
