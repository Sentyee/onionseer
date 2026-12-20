package io.github.sentyee.despensa.sync.service;

import io.github.sentyee.despensa.common.domain.InvalidSyncCursorException;
import io.github.sentyee.despensa.sync.domain.SyncEntity;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.Base64;
import java.util.Comparator;
import java.util.UUID;

/**
 * Cursor opaco de {@code /sync/pull}: codifica la tupla {@code (timestamp, entidad, id)} de la
 * última fila entregada. El cliente nunca lo interpreta ni lo construye.
 *
 * <p>El orden de la tupla compara el timestamp, después el nombre de la entidad (alfabético) y por
 * último el UUID como texto canónico. El UUID se compara como cadena porque el orden de {@link
 * UUID#compareTo} en Java es con signo y no coincide con el de PostgreSQL; aquí todo se ordena en
 * Java, así que basta con ser consistente.
 */
public record SyncCursor(Instant timestamp, SyncEntity entity, UUID id) {

  private static final String VERSION = "v1";

  public static final Comparator<SyncCursor> ORDER =
      Comparator.comparing(SyncCursor::timestamp)
          .thenComparing(cursor -> cursor.entity().key())
          .thenComparing(cursor -> cursor.id().toString());

  public String encode() {
    String raw = VERSION + "|" + timestamp + "|" + entity.key() + "|" + id;
    return Base64.getUrlEncoder()
        .withoutPadding()
        .encodeToString(raw.getBytes(StandardCharsets.UTF_8));
  }

  public static SyncCursor decode(String encoded) {
    try {
      String raw = new String(Base64.getUrlDecoder().decode(encoded), StandardCharsets.UTF_8);
      String[] parts = raw.split("\\|", -1);
      if (parts.length != 4 || !VERSION.equals(parts[0])) {
        throw new InvalidSyncCursorException();
      }
      return new SyncCursor(
          Instant.parse(parts[1]), SyncEntity.fromKey(parts[2]), UUID.fromString(parts[3]));
    } catch (InvalidSyncCursorException e) {
      throw e;
    } catch (IllegalArgumentException | DateTimeParseException e) {
      throw new InvalidSyncCursorException();
    }
  }

  /** true si la fila {@code (timestamp, entity, id)} es estrictamente posterior a este cursor. */
  public boolean isBefore(Instant rowTimestamp, SyncEntity rowEntity, UUID rowId) {
    return ORDER.compare(this, new SyncCursor(rowTimestamp, rowEntity, rowId)) < 0;
  }
}
