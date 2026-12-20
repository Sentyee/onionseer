package io.github.sentyee.despensa.sync.api;

import io.github.sentyee.despensa.inventory.domain.Location;
import io.github.sentyee.despensa.inventory.domain.MovementType;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.util.UUID;

/**
 * Payload de un movimiento nuevo en el push. El cliente aporta el UUID (id del cambio), el lote, el
 * tipo y los detalles del evento; {@code userId} y {@code createdAt} los fija el servidor (autor de
 * la petición y hora del servidor). Las reglas cruzadas tipo/cantidad/ubicaciones/motivo se validan
 * en el servicio, iguales que los CHECK de la tabla.
 */
public record SyncMovementPayload(
    @NotNull UUID itemId,
    @NotNull MovementType type,
    @Digits(integer = 9, fraction = 3) BigDecimal quantityDelta,
    Location fromLocation,
    Location toLocation,
    @Size(max = 255) String reason) {}
