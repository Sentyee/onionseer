package io.github.sentyee.despensa.common.domain;

/** El usuario ya pertenece al hogar que intenta unir con una invitación. Se traduce a 409. */
public class AlreadyMemberException extends RuntimeException {

  public AlreadyMemberException() {
    super("already a member of the household");
  }
}
