package io.github.sentyee.despensa.notifications.api;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Pattern;

/**
 * Preferencias de notificación del usuario autenticado en un hogar. Los campos omitidos toman los
 * valores por defecto (3 días, resumen desactivado, 09:00). El rango y el formato HH:mm se validan
 * con Jakarta Validation; el servicio normaliza los nulos.
 */
public record NotificationPreferencesRequest(
    @Min(1) @Max(30) Integer daysBeforeDefault,
    Boolean dailySummary,
    @Pattern(regexp = "^([01][0-9]|2[0-3]):[0-5][0-9]$") String summaryTime) {}
