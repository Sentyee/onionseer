package io.github.sentyee.despensa.notifications.client;

import com.google.firebase.messaging.AndroidConfig;
import com.google.firebase.messaging.AndroidNotification;
import com.google.firebase.messaging.Message;
import com.google.firebase.messaging.Notification;

/**
 * Traducción pura de {@link PushMessage} al mensaje de Firebase Admin SDK. Está separada para poder
 * testear el mapeo (token, título, cuerpo, canal Android y data) sin red ni credenciales.
 */
public final class FcmMessageFactory {

  /** Debe coincidir con el canal que crea la app al arrancar (y con defaultChannel del plugin). */
  public static final String ANDROID_CHANNEL_ID = "reminders";

  private FcmMessageFactory() {}

  public static Message toFcmMessage(PushMessage push) {
    Notification notification =
        Notification.builder().setTitle(push.title()).setBody(push.body()).build();

    AndroidNotification androidNotification =
        AndroidNotification.builder().setChannelId(ANDROID_CHANNEL_ID).build();

    AndroidConfig androidConfig =
        AndroidConfig.builder()
            .setPriority(AndroidConfig.Priority.HIGH)
            .setNotification(androidNotification)
            .putAllData(push.data())
            .build();

    return Message.builder()
        .setToken(push.token())
        .setNotification(notification)
        .setAndroidConfig(androidConfig)
        .putAllData(push.data())
        .build();
  }
}
