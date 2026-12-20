package io.github.sentyee.despensa.sync.api;

import java.util.List;

/**
 * Respuesta de {@code /sync/pull}: lista plana de cambios ordenada por {@code (updatedAt, entidad,
 * id)} y el cursor opaco que el cliente debe enviar en el siguiente pull. Si no hay cambios, {@code
 * nextCursor} es el mismo cursor recibido (o null si era el primer pull).
 */
public record SyncPullResponse(List<SyncChange> changes, String nextCursor) {}
