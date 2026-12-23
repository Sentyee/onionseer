package io.github.sentyee.despensa.inventory.service;

import io.github.sentyee.despensa.inventory.domain.Unit;
import java.math.BigDecimal;
import java.util.UUID;

/** Vista de solo lectura de un producto que el inventario expone a otros módulos. */
public record InventoryProductView(
    UUID id, String name, Unit defaultUnit, boolean priority, BigDecimal minQuantity) {}
