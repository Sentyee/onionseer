package io.github.sentyee.despensa.catalog.domain;

import java.util.UUID;

/** Vista mínima de un alimento del catálogo para el mapeo de productos escaneados. */
public record CatalogFoodRef(UUID id, String nameEs, String nameEn, String foodGroup) {}
