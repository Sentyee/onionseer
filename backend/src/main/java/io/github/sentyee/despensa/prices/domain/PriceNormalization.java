package io.github.sentyee.despensa.prices.domain;

import java.math.BigDecimal;

/** Resultado de normalizar una línea: unidad base y precio por unidad base con 4 decimales. */
public record PriceNormalization(PriceBaseUnit baseUnit, BigDecimal normalizedPrice) {}
