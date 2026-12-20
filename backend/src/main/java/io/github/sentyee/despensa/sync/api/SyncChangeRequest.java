package io.github.sentyee.despensa.sync.api;

import com.fasterxml.jackson.databind.JsonNode;
import io.github.sentyee.despensa.sync.domain.SyncEntity;
import io.github.sentyee.despensa.sync.domain.SyncOperation;
import jakarta.validation.constraints.NotNull;
import java.util.UUID;

/**
 * Un cambio enviado por {@code /sync/push}. El payload se valida por cambio: si no encaja con la
 * entidad se responde REJECTED sin tumbar el resto del lote. Los campos de auditoría ({@code
 * createdAt}, {@code updatedAt}, {@code updatedBy}, {@code createdAt} de movimientos) se ignoran;
 * los pone siempre el servidor.
 */
public record SyncChangeRequest(
    @NotNull SyncEntity entity,
    @NotNull UUID id,
    @NotNull SyncOperation operation,
    JsonNode payload) {}
