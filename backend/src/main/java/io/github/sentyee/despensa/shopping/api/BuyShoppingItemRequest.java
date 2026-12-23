package io.github.sentyee.despensa.shopping.api;

import io.github.sentyee.despensa.inventory.domain.ExpirySource;
import io.github.sentyee.despensa.inventory.domain.Location;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

/**
 * Compra de un ítem pendiente. Trae el UUID del lote nuevo que se ingresará al inventario, la
 * cantidad real comprada, la ubicación y las fechas/caducidad calculadas por el cliente. Si el ítem
 * no tenía producto debe traer {@code productId} (existente) o {@code newProduct} (se crea en la
 * misma transacción); si ya lo tenía no debe traer ninguno de los dos.
 */
public record BuyShoppingItemRequest(
    @NotNull UUID itemId,
    @NotNull @DecimalMin(value = "0", inclusive = false) @Digits(integer = 9, fraction = 3)
        BigDecimal quantity,
    @NotNull Location location,
    LocalDate purchasedOn,
    LocalDate printedExpiry,
    LocalDate expiresOn,
    ExpirySource expirySource,
    UUID productId,
    @Valid NewProductRequest newProduct) {}
