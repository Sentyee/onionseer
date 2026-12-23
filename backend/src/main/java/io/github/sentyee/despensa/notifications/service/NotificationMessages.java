package io.github.sentyee.despensa.notifications.service;

import java.time.LocalDate;
import java.util.List;

/**
 * Textos de las notificaciones en es/en según el locale del usuario destinatario. Es lógica pura
 * (sin Spring) para que el job y los tests compartan el mismo formato.
 */
public final class NotificationMessages {

  public record Text(String title, String body) {}

  private NotificationMessages() {}

  public static Text expiring(
      String locale, String itemName, LocalDate expiresOn, long daysUntilExpiry) {
    if (isEnglish(locale)) {
      String body;
      if (daysUntilExpiry <= 0) {
        body = itemName + " expires today";
      } else if (daysUntilExpiry == 1) {
        body = itemName + " expires in 1 day (" + expiresOn + ")";
      } else {
        body = itemName + " expires in " + daysUntilExpiry + " days (" + expiresOn + ")";
      }
      return new Text("Expiring soon", body);
    }
    String body;
    if (daysUntilExpiry <= 0) {
      body = itemName + " caduca hoy";
    } else if (daysUntilExpiry == 1) {
      body = itemName + " caduca en 1 día (" + expiresOn + ")";
    } else {
      body = itemName + " caduca en " + daysUntilExpiry + " días (" + expiresOn + ")";
    }
    return new Text("Caducidad próxima", body);
  }

  public static Text dailySummary(String locale, List<String> itemNames) {
    int count = itemNames.size();
    List<String> shown = itemNames.size() > 5 ? itemNames.subList(0, 5) : itemNames;
    int remaining = count - shown.size();
    String names = String.join(", ", shown);
    if (isEnglish(locale)) {
      if (remaining > 0) {
        names = names + " and " + remaining + " more";
      }
      String body =
          count == 1
              ? "1 batch is expiring soon: " + names
              : count + " batches are expiring soon: " + names;
      return new Text("Expiry summary", body);
    }
    if (remaining > 0) {
      names = names + " y " + remaining + " más";
    }
    String body =
        count == 1 ? "1 lote caduca pronto: " + names : count + " lotes caducan pronto: " + names;
    return new Text("Resumen de caducidades", body);
  }

  private static boolean isEnglish(String locale) {
    return locale != null && "en".equalsIgnoreCase(locale.trim());
  }
}
