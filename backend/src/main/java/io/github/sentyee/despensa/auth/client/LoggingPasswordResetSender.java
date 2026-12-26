package io.github.sentyee.despensa.auth.client;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Envío de desarrollo: escribe el enlace en el log para poder probar el flujo sin SMTP. Nunca se
 * selecciona en el perfil {@code prod}.
 */
public class LoggingPasswordResetSender implements PasswordResetSender {

  private static final Logger log = LoggerFactory.getLogger(LoggingPasswordResetSender.class);

  @Override
  public void send(String email, String resetLink, String locale) {
    log.info(
        "Correo de recuperación de contraseña (solo desarrollo) para {} [{}]: {}",
        email,
        locale,
        resetLink);
  }
}
