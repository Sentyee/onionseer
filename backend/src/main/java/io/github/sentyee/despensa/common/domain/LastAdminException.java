package io.github.sentyee.despensa.common.domain;

/**
 * La operación dejaría un hogar sin ningún ADMIN. Se traduce a 409: el estado actual del hogar
 * impide completar la acción.
 */
public class LastAdminException extends RuntimeException {

  public LastAdminException() {
    super("household must keep at least one admin");
  }
}
