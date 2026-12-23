package io.github.sentyee.despensa.catalog.api;

import java.util.UUID;

/** Resultado normalizado de una consulta por código de barras, listo para precargar el alta. */
public record BarcodeResponse(
    String barcode,
    String name,
    String brand,
    String defaultUnit,
    String foodGroup,
    UUID catalogFoodId) {}
