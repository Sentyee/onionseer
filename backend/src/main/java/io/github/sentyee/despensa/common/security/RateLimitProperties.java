package io.github.sentyee.despensa.common.security;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Reglas de rate limiting en memoria. Cada regla tiene límite y ventana por cliente; en {@code
 * /auth/*} el cliente es la IP y en {@code /barcodes/**} el usuario autenticado (o la IP si no hay
 * usuario).
 */
@ConfigurationProperties(prefix = "security.rate-limit")
public record RateLimitProperties(
    boolean enabled,
    boolean trustForwardedFor,
    long maxKeys,
    Rule login,
    Rule register,
    Rule passwordForgot,
    Rule passwordReset,
    Rule refresh,
    Rule logout,
    Rule barcodes) {

  public record Rule(int limit, Duration window) {}
}
