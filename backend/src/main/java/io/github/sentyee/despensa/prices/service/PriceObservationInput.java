package io.github.sentyee.despensa.prices.service;

import io.github.sentyee.despensa.inventory.domain.Unit;
import java.math.BigDecimal;
import java.util.UUID;

/**
 * Precio por línea de ticket que llega desde receipts al confirmar. La normalización a unidad base
 * (kg, l o unidad) y el precio unitario efectivo se calculan en el módulo prices.
 */
public record PriceObservationInput(
    UUID receiptLineId,
    UUID productId,
    BigDecimal quantity,
    Unit unit,
    BigDecimal unitPrice,
    BigDecimal totalPrice) {}
