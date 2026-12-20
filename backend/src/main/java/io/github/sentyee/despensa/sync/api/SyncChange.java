package io.github.sentyee.despensa.sync.api;

import io.github.sentyee.despensa.sync.domain.SyncEntity;
import io.github.sentyee.despensa.sync.domain.SyncOperation;
import java.time.Instant;
import java.util.UUID;

/**
 * Un cambio devuelto por {@code /sync/pull}. {@code payload} es el DTO completo del recurso
 * (incluido {@code deletedAt} en productos y lotes); {@code operation} es DELETE cuando el recurso
 * está borrado lógicamente. {@code updatedAt} es {@code updated_at} en productos y lotes, y {@code
 * created_at} en movimientos.
 */
public record SyncChange(
    SyncEntity entity, UUID id, SyncOperation operation, Object payload, Instant updatedAt) {}
