package io.github.sentyee.despensa.common.domain;

/** El email ya pertenece a otra cuenta. Se traduce a HTTP 409. */
public class DuplicateEmailException extends RuntimeException {

  public DuplicateEmailException() {
    super("email already registered");
  }
}
