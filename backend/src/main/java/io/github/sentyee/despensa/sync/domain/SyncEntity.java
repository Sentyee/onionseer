package io.github.sentyee.despensa.sync.domain;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;

/**
 * Entidades que viajan por la sincronización. El orden de declaración es alfabético por {@code
 * key}, que es el orden de desempate del cursor: timestamp, entidad, id.
 */
public enum SyncEntity {
  INVENTORY_ITEM("inventory_item"),
  INVENTORY_MOVEMENT("inventory_movement"),
  PRODUCT("product"),
  SHOPPING_ITEM("shopping_item");

  private final String key;

  SyncEntity(String key) {
    this.key = key;
  }

  @JsonValue
  public String key() {
    return key;
  }

  @JsonCreator
  public static SyncEntity fromKey(String key) {
    for (SyncEntity entity : values()) {
      if (entity.key.equals(key)) {
        return entity;
      }
    }
    throw new IllegalArgumentException("Entidad de sincronización desconocida: " + key);
  }
}
