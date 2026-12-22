package io.github.sentyee.despensa.inventory.api;

import io.github.sentyee.despensa.inventory.domain.ExpirySource;
import io.github.sentyee.despensa.inventory.domain.ItemKind;
import io.github.sentyee.despensa.inventory.domain.ItemState;
import io.github.sentyee.despensa.inventory.domain.Location;
import io.github.sentyee.despensa.inventory.domain.Unit;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/**
 * Alta o edición completa de un lote. El servidor fija createdAt/updatedAt/updatedBy y
 * locationSince (que solo cambia cuando cambia la ubicación).
 *
 * <p>Reglas cruzadas que se validan en el servicio: INGREDIENT exige productId y PREPARED_DISH lo
 * prohíbe; expiresOn y expirySource van juntos; recipeRef y portions solo aplican a platos
 * preparados.
 */
public record UpsertItemRequest(
    UUID productId,
    @NotNull ItemKind kind,
    @NotNull @DecimalMin(value = "0", inclusive = false) @Digits(integer = 9, fraction = 3)
        BigDecimal quantity,
    @NotNull Unit unit,
    @NotNull Location location,
    @NotNull ItemState state,
    LocalDate purchasedOn,
    LocalDate printedExpiry,
    LocalDate expiresOn,
    ExpirySource expirySource,
    Instant openedAt,
    Instant thawedAt,
    @Size(max = 255) String recipeRef,
    @Min(1) Integer portions) {}
