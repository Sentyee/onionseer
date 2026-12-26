package io.github.sentyee.despensa.stats.domain;

import io.github.sentyee.despensa.inventory.domain.Unit;
import java.util.UUID;

/** Metadatos del lote necesarios para agregar cantidades por unidad y resolver su producto. */
public record WasteItemRecord(UUID id, UUID productId, Unit unit) {}
