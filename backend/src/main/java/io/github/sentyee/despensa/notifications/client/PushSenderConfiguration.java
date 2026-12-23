package io.github.sentyee.despensa.notifications.client;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.google.auth.oauth2.GoogleCredentials;
import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;
import com.google.firebase.messaging.FirebaseMessaging;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;

/**
 * Selecciona la implementación de {@link PushSender}.
 *
 * <p>Con {@code notifications.push.mode=auto} (por defecto) usa Firebase si hay credenciales (ruta
 * a service account o el trío project-id/client-email/private-key) y Noop si faltan, salvo en el
 * perfil {@code prod}, donde la ausencia de credenciales hace fallar el arranque con un mensaje
 * claro. Con {@code mode=firebase} también falla si faltan. Las credenciales se leen de variables
 * de entorno ({@code FIREBASE_*}) y nunca se guardan en git.
 */
@Configuration
public class PushSenderConfiguration {

  private static final Logger log = LoggerFactory.getLogger(PushSenderConfiguration.class);
  private static final String FIREBASE_APP_NAME = "onionseer-notifications";

  @Bean
  public PushSender pushSender(
      @Value("${notifications.push.mode:auto}") String mode,
      @Value("${notifications.push.credentials-path:}") String credentialsPath,
      @Value("${notifications.push.project-id:}") String projectId,
      @Value("${notifications.push.client-email:}") String clientEmail,
      @Value("${notifications.push.private-key:}") String privateKey,
      Environment environment,
      ObjectMapper objectMapper) {
    String normalizedMode = mode == null ? "auto" : mode.trim().toLowerCase(Locale.ROOT);
    boolean prodProfile = environment.acceptsProfiles(Profiles.of("prod"));
    String effectivePath = nonBlankOrNull(credentialsPath);
    if (effectivePath == null) {
      effectivePath = nonBlankOrNull(System.getenv("GOOGLE_APPLICATION_CREDENTIALS"));
    }
    boolean hasJsonCredentials =
        effectivePath != null
            || (nonBlankOrNull(projectId) != null
                && nonBlankOrNull(clientEmail) != null
                && nonBlankOrNull(privateKey) != null);
    boolean hasPartialEnvCredentials =
        !hasJsonCredentials
            && (nonBlankOrNull(projectId) != null
                || nonBlankOrNull(clientEmail) != null
                || nonBlankOrNull(privateKey) != null);

    if ("noop".equals(normalizedMode)) {
      return new NoopPushSender();
    }
    if (!"auto".equals(normalizedMode) && !"firebase".equals(normalizedMode)) {
      throw new IllegalStateException(
          "notifications.push.mode debe ser auto, firebase o noop (valor: " + mode + ")");
    }

    if (!hasJsonCredentials) {
      if ("firebase".equals(normalizedMode) || prodProfile) {
        throw new IllegalStateException(
            "Faltan credenciales de Firebase para enviar notificaciones FCM: define "
                + "FIREBASE_CREDENTIALS_PATH (ruta al service account JSON) o "
                + "FIREBASE_PROJECT_ID + FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY"
                + (hasPartialEnvCredentials ? " (hay credenciales parciales)" : ""));
      }
      log.warn(
          "PushSender NOOP activo: no hay credenciales FCM. Define FIREBASE_CREDENTIALS_PATH o "
              + "FIREBASE_PROJECT_ID/FIREBASE_CLIENT_EMAIL/FIREBASE_PRIVATE_KEY para enviar de verdad.");
      return new NoopPushSender();
    }

    GoogleCredentials credentials =
        loadCredentials(effectivePath, projectId, clientEmail, privateKey, objectMapper);
    FirebaseOptions.Builder options = FirebaseOptions.builder().setCredentials(credentials);
    if (nonBlankOrNull(projectId) != null) {
      options.setProjectId(projectId.trim());
    }
    FirebaseApp app = existingOrInitialize(options.build());
    return new FirebasePushSender(FirebaseMessaging.getInstance(app));
  }

  private GoogleCredentials loadCredentials(
      String credentialsPath,
      String projectId,
      String clientEmail,
      String privateKey,
      ObjectMapper objectMapper) {
    try {
      if (credentialsPath != null) {
        try (InputStream in = Files.newInputStream(Path.of(credentialsPath))) {
          return GoogleCredentials.fromStream(in);
        }
      }
      Map<String, String> json = new HashMap<>();
      json.put("type", "service_account");
      json.put("project_id", projectId.trim());
      json.put("client_email", clientEmail.trim());
      json.put("private_key", privateKey.replace("\\n", "\n"));
      json.put("token_uri", "https://oauth2.googleapis.com/token");
      byte[] jsonBytes = objectMapper.writeValueAsBytes(json);
      return GoogleCredentials.fromStream(new ByteArrayInputStream(jsonBytes));
    } catch (IOException e) {
      throw new IllegalStateException(
          "No se pudieron cargar las credenciales de Firebase desde "
              + (credentialsPath != null ? credentialsPath : "las variables FIREBASE_*"),
          e);
    }
  }

  private FirebaseApp existingOrInitialize(FirebaseOptions options) {
    return FirebaseApp.getApps().stream()
        .filter(app -> FIREBASE_APP_NAME.equals(app.getName()))
        .findFirst()
        .orElseGet(() -> FirebaseApp.initializeApp(options, FIREBASE_APP_NAME));
  }

  private static String nonBlankOrNull(String value) {
    if (value == null) {
      return null;
    }
    String trimmed = value.trim();
    return trimmed.isEmpty() ? null : trimmed;
  }
}
