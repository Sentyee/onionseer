package io.github.sentyee.despensa.inventory.api;

import io.github.sentyee.despensa.inventory.domain.ExpirySource;
import java.time.LocalDate;

/**
 * Cuerpo opcional de open y thaw: si el cliente ha recalculado la caducidad, la envía aquí. El
 * servidor solo valida que sea razonable y la guarda.
 */
public record ExpiryUpdateRequest(LocalDate expiresOn, ExpirySource expirySource) {}
