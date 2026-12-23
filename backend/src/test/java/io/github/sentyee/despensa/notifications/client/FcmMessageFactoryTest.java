package io.github.sentyee.despensa.notifications.client;

import static org.assertj.core.api.Assertions.assertThat;

import com.google.firebase.messaging.Message;
import java.lang.reflect.Field;
import java.util.Map;
import org.junit.jupiter.api.Test;

class FcmMessageFactoryTest {

  private static Object field(Object target, String name) throws Exception {
    Field field = target.getClass().getDeclaredField(name);
    field.setAccessible(true);
    return field.get(target);
  }

  @Test
  @SuppressWarnings("unchecked")
  void mapsTokenTitleBodyChannelAndDataWithoutNetwork() throws Exception {
    PushMessage push =
        new PushMessage(
            "fcm-token-123",
            "Caducidad próxima",
            "Leche caduca en 2 días (2026-06-17)",
            Map.of("kind", "EXPIRING", "householdId", "h1", "itemId", "i1"));

    Message message = FcmMessageFactory.toFcmMessage(push);

    assertThat(field(message, "token")).isEqualTo("fcm-token-123");
    Object notification = field(message, "notification");
    assertThat(field(notification, "title")).isEqualTo("Caducidad próxima");
    assertThat(field(notification, "body")).isEqualTo("Leche caduca en 2 días (2026-06-17)");
    Object androidConfig = field(message, "androidConfig");
    assertThat(field(androidConfig, "priority")).isEqualTo("high");
    Object androidNotification = field(androidConfig, "notification");
    assertThat(field(androidNotification, "channelId"))
        .isEqualTo(FcmMessageFactory.ANDROID_CHANNEL_ID)
        .isEqualTo("reminders");
    assertThat((Map<String, String>) field(message, "data"))
        .containsEntry("kind", "EXPIRING")
        .containsEntry("householdId", "h1")
        .containsEntry("itemId", "i1");
    assertThat((Map<String, String>) field(androidConfig, "data"))
        .containsEntry("kind", "EXPIRING")
        .containsEntry("householdId", "h1")
        .containsEntry("itemId", "i1");
  }

  @Test
  void mapsSummaryWithoutItemData() throws Exception {
    Message message =
        FcmMessageFactory.toFcmMessage(
            new PushMessage(
                "fcm-2",
                "Expiry summary",
                "1 batch is expiring soon: Milk",
                Map.of("kind", "DAILY_SUMMARY")));

    assertThat(field(message, "token")).isEqualTo("fcm-2");
    Object notification = field(message, "notification");
    assertThat(field(notification, "title")).isEqualTo("Expiry summary");
    assertThat(field(notification, "body")).isEqualTo("1 batch is expiring soon: Milk");
    Object androidConfig = field(message, "androidConfig");
    Object androidNotification = field(androidConfig, "notification");
    assertThat(field(androidNotification, "channelId")).isEqualTo("reminders");
  }
}
