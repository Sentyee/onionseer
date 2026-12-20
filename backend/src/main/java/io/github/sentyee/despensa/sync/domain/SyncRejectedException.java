package io.github.sentyee.despensa.sync.domain;

/** Señal interna del servicio de sincronización para rechazar un cambio con un motivo concreto. */
public class SyncRejectedException extends RuntimeException {

  private final SyncRejectReason reason;

  public SyncRejectedException(SyncRejectReason reason) {
    super(reason.name());
    this.reason = reason;
  }

  public SyncRejectReason getReason() {
    return reason;
  }
}
