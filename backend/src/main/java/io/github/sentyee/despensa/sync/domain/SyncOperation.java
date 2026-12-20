package io.github.sentyee.despensa.sync.domain;

/** Operación de un cambio de sincronización: alta/edición (incluida revivir) o borrado lógico. */
public enum SyncOperation {
  UPSERT,
  DELETE
}
