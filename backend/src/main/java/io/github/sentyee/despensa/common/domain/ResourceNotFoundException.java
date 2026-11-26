package io.github.sentyee.despensa.common.domain;

/**
 * Recurso inexistente o de otro hogar. Se traduce a HTTP 404, nunca a 403, para no filtrar la
 * existencia de recursos ajenos.
 */
public class ResourceNotFoundException extends RuntimeException {

  public ResourceNotFoundException() {
    super("resource not found");
  }
}
