package io.github.sentyee.despensa.notifications.client;

/** Resultado de intentar enviar un mensaje a un token FCM. */
public enum PushResult {
  SENT,
  /** Token inválido o no registrado: el emisor debe eliminarlo de la base. */
  INVALID_TOKEN,
  /** Error transitorio o desconocido: el token se conserva para reintentar más tarde. */
  FAILED
}
