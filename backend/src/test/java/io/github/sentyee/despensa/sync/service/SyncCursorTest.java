package io.github.sentyee.despensa.sync.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import io.github.sentyee.despensa.common.domain.InvalidSyncCursorException;
import io.github.sentyee.despensa.sync.domain.SyncEntity;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class SyncCursorTest {

  private static final Instant T = Instant.parse("2026-03-01T12:34:56.123456Z");
  private static final UUID ID_1 = UUID.fromString("00000000-0000-0000-0000-000000000001");
  private static final UUID ID_2 = UUID.fromString("00000000-0000-0000-0000-000000000002");

  @Test
  void encodeAndDecodeRoundTrip() {
    SyncCursor cursor = new SyncCursor(T, SyncEntity.INVENTORY_ITEM, ID_1);

    String encoded = cursor.encode();
    SyncCursor decoded = SyncCursor.decode(encoded);

    assertThat(decoded).isEqualTo(cursor);
    assertThat(encoded).doesNotContain("|").doesNotContain("=");
  }

  @Test
  void ordersByTimestampThenEntityThenUuid() {
    SyncCursor item1 = new SyncCursor(T, SyncEntity.INVENTORY_ITEM, ID_1);
    SyncCursor item2 = new SyncCursor(T, SyncEntity.INVENTORY_ITEM, ID_2);
    SyncCursor movement = new SyncCursor(T, SyncEntity.INVENTORY_MOVEMENT, ID_1);
    SyncCursor product = new SyncCursor(T, SyncEntity.PRODUCT, ID_1);
    SyncCursor later = new SyncCursor(T.plusNanos(1000), SyncEntity.INVENTORY_ITEM, ID_1);

    assertThat(SyncCursor.ORDER.compare(item1, item2)).isNegative();
    assertThat(SyncCursor.ORDER.compare(item2, movement)).isNegative();
    assertThat(SyncCursor.ORDER.compare(movement, product)).isNegative();
    assertThat(SyncCursor.ORDER.compare(product, later)).isNegative();
  }

  @Test
  void isBeforeComparesStrictly() {
    SyncCursor cursor = new SyncCursor(T, SyncEntity.INVENTORY_ITEM, ID_1);

    assertThat(cursor.isBefore(T, SyncEntity.INVENTORY_ITEM, ID_1)).isFalse();
    assertThat(cursor.isBefore(T, SyncEntity.INVENTORY_ITEM, ID_2)).isTrue();
    assertThat(cursor.isBefore(T, SyncEntity.INVENTORY_MOVEMENT, ID_1)).isTrue();
    assertThat(cursor.isBefore(T.minusNanos(1000), SyncEntity.PRODUCT, ID_2)).isFalse();
    assertThat(cursor.isBefore(T.plusNanos(1000), SyncEntity.INVENTORY_ITEM, ID_1)).isTrue();
  }

  @Test
  void rejectsMalformedCursors() {
    assertThatThrownBy(() -> SyncCursor.decode("esto no es base64 %%%"))
        .isInstanceOf(InvalidSyncCursorException.class);
    assertThatThrownBy(() -> SyncCursor.decode(encodeRaw("v2|" + T + "|product|" + ID_1)))
        .isInstanceOf(InvalidSyncCursorException.class);
    assertThatThrownBy(() -> SyncCursor.decode(encodeRaw("v1|no-es-fecha|product|" + ID_1)))
        .isInstanceOf(InvalidSyncCursorException.class);
    assertThatThrownBy(() -> SyncCursor.decode(encodeRaw("v1|" + T + "|unknown|" + ID_1)))
        .isInstanceOf(InvalidSyncCursorException.class);
    assertThatThrownBy(() -> SyncCursor.decode(encodeRaw("v1|" + T + "|product|no-es-uuid")))
        .isInstanceOf(InvalidSyncCursorException.class);
    assertThatThrownBy(() -> SyncCursor.decode(encodeRaw("v1|" + T + "|product")))
        .isInstanceOf(InvalidSyncCursorException.class);
  }

  private String encodeRaw(String raw) {
    return Base64.getUrlEncoder()
        .withoutPadding()
        .encodeToString(raw.getBytes(StandardCharsets.UTF_8));
  }
}
