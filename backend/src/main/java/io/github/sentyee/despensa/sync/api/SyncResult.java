package io.github.sentyee.despensa.sync.api;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.github.sentyee.despensa.sync.domain.SyncEntity;
import io.github.sentyee.despensa.sync.domain.SyncRejectReason;
import io.github.sentyee.despensa.sync.domain.SyncResultStatus;
import java.util.UUID;

/** Resultado de un cambio del push. {@code reason} solo viaja cuando el estado es REJECTED. */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record SyncResult(
    SyncEntity entity, UUID id, SyncResultStatus status, SyncRejectReason reason) {

  public static SyncResult applied(SyncEntity entity, UUID id) {
    return new SyncResult(entity, id, SyncResultStatus.APPLIED, null);
  }

  public static SyncResult rejected(SyncEntity entity, UUID id, SyncRejectReason reason) {
    return new SyncResult(entity, id, SyncResultStatus.REJECTED, reason);
  }
}
