package io.github.sentyee.despensa.notifications.client;

import java.util.Map;

/** Mensaje de push independiente del proveedor. {@code data} solo lleva valores de texto. */
public record PushMessage(String token, String title, String body, Map<String, String> data) {

  public PushMessage {
    data = data == null ? Map.of() : Map.copyOf(data);
  }
}
