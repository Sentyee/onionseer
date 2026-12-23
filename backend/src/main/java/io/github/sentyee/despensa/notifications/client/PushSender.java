package io.github.sentyee.despensa.notifications.client;

/**
 * Interfaz propia de envío de notificaciones push. El resto del backend solo conoce esta interfaz;
 * en producción se implementa con Firebase Admin SDK y en local/tests con Noop o un doble falso.
 */
public interface PushSender {

  PushResult send(PushMessage message);
}
