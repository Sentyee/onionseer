package io.github.sentyee.despensa.inventory.api;

import io.github.sentyee.despensa.inventory.domain.ExpirySource;
import io.github.sentyee.despensa.inventory.domain.Location;
import jakarta.validation.constraints.NotNull;
import java.time.LocalDate;

/**
 * Cambio de ubicación. {@code expiresOn}/{@code expirySource} son opcionales y llegan calculados
 * por el cliente; el servidor solo los valida y los guarda, nunca recalcula reglas.
 */
public record MoveItemRequest(
    @NotNull Location toLocation, LocalDate expiresOn, ExpirySource expirySource) {}
