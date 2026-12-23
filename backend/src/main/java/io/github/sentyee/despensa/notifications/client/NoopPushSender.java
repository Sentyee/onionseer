package io.github.sentyee.despensa.notifications.client;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Implementación de desarrollo sin credenciales de Firebase: registra el envío y lo da por aceptado
 * para que el job y la deduplicación funcionen en local sin depender de FCM.
 */
public class NoopPushSender implements PushSender {

  private static final Logger log = LoggerFactory.getLogger(NoopPushSender.class);

  @Override
  public PushResult send(PushMessage message) {
    log.info(
        "PushSender NOOP: no se envía a FCM (data={}, title={})",
        message.data().get("kind"),
        message.title());
    return PushResult.SENT;
  }
}
