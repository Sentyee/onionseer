package io.github.sentyee.despensa.auth.client;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** Configuración del envío de correos de recuperación de contraseña. */
@ConfigurationProperties(prefix = "password-reset")
public record PasswordResetProperties(String mode, String from, long ttlMinutes) {}
