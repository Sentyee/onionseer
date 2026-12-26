package io.github.sentyee.despensa.auth.client;

/**
 * Envío del enlace de recuperación de contraseña. Es una interfaz propia para que el dominio de
 * autenticación no dependa de SMTP y se pueda sustituir en desarrollo o en tests.
 */
public interface PasswordResetSender {

  /**
   * @param email destino
   * @param resetLink enlace completo {@code onionseer://reset-password?token=...}
   * @param locale idioma preferido del usuario ({@code es} o {@code en})
   */
  void send(String email, String resetLink, String locale);
}
