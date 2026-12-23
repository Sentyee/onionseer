package io.github.sentyee.despensa.notifications.client;

import com.google.firebase.messaging.FirebaseMessaging;
import com.google.firebase.messaging.FirebaseMessagingException;
import com.google.firebase.messaging.Message;
import com.google.firebase.messaging.MessagingErrorCode;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** Implementación de {@link PushSender} con Firebase Cloud Messaging (Firebase Admin SDK). */
public class FirebasePushSender implements PushSender {

  private static final Logger log = LoggerFactory.getLogger(FirebasePushSender.class);

  private final FirebaseMessaging messaging;

  public FirebasePushSender(FirebaseMessaging messaging) {
    this.messaging = messaging;
  }

  @Override
  public PushResult send(PushMessage pushMessage) {
    Message message = FcmMessageFactory.toFcmMessage(pushMessage);
    try {
      messaging.send(message);
      return PushResult.SENT;
    } catch (FirebaseMessagingException e) {
      if (isInvalidToken(e)) {
        log.info(
            "FCM rechaza el token como inválido/no registrado (code={}); se eliminará",
            e.getMessagingErrorCode());
        return PushResult.INVALID_TOKEN;
      }
      log.warn(
          "Error de FCM al enviar notificación (messagingCode={}, errorCode={})",
          e.getMessagingErrorCode(),
          e.getErrorCode());
      return PushResult.FAILED;
    } catch (RuntimeException e) {
      log.warn("Error inesperado al enviar notificación FCM: {}", e.getClass().getSimpleName());
      return PushResult.FAILED;
    }
  }

  private boolean isInvalidToken(FirebaseMessagingException e) {
    MessagingErrorCode code = e.getMessagingErrorCode();
    return code == MessagingErrorCode.UNREGISTERED
        || code == MessagingErrorCode.INVALID_ARGUMENT
        || code == MessagingErrorCode.SENDER_ID_MISMATCH;
  }
}
