package io.github.sentyee.despensa.notifications.client;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.charset.StandardCharsets;
import java.security.KeyPairGenerator;
import java.security.NoSuchAlgorithmException;
import java.util.Base64;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

class PushSenderConfigurationTest {

  private final PushSenderConfiguration configuration = new PushSenderConfiguration();

  private PushSender choose(String mode, MockEnvironment environment) {
    return configuration.pushSender(mode, "", "", "", "", environment);
  }

  private static String testPrivateKeyPem() throws NoSuchAlgorithmException {
    KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
    generator.initialize(2048);
    byte[] pkcs8 = generator.generateKeyPair().getPrivate().getEncoded();
    String base64 =
        Base64.getMimeEncoder(64, "\n".getBytes(StandardCharsets.US_ASCII)).encodeToString(pkcs8);
    return "-----BEGIN PRIVATE KEY-----\n" + base64 + "\n-----END PRIVATE KEY-----\n";
  }

  @Test
  void autoWithoutCredentialsUsesNoopOutsideProduction() {
    assertThat(choose("auto", new MockEnvironment())).isInstanceOf(NoopPushSender.class);
    assertThat(choose("noop", new MockEnvironment())).isInstanceOf(NoopPushSender.class);
  }

  @Test
  void productionOrFirebaseModeFailsClearlyWithoutCredentials() {
    MockEnvironment prod = new MockEnvironment();
    prod.setActiveProfiles("prod");

    assertThatThrownBy(() -> choose("auto", prod))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("FIREBASE_CREDENTIALS_PATH");

    assertThatThrownBy(() -> choose("firebase", new MockEnvironment()))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("FIREBASE_PROJECT_ID");

    assertThatThrownBy(() -> choose("otro", new MockEnvironment()))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("auto, firebase o noop");
  }

  @Test
  void credentialsPathThatCannotBeReadFailsWithClearError() {
    assertThatThrownBy(
            () ->
                configuration.pushSender(
                    "firebase",
                    "C:/no-existe/service-account.json",
                    "",
                    "",
                    "",
                    new MockEnvironment()))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("No se pudieron cargar las credenciales de Firebase");
  }

  @Test
  void threeEnvironmentVariablesBuildFirebaseSender() throws NoSuchAlgorithmException {
    String privateKey = testPrivateKeyPem().replace("\n", "\\n");
    PushSender sender =
        configuration.pushSender(
            "firebase",
            "",
            "onionseer-test",
            "firebase@onionseer-test.iam.gserviceaccount.com",
            privateKey,
            new MockEnvironment());

    assertThat(sender).isInstanceOf(FirebasePushSender.class);
  }

  @Test
  void invalidPrivateKeyFailsWithClearError() {
    assertThatThrownBy(
            () ->
                configuration.pushSender(
                    "firebase",
                    "",
                    "onionseer-test",
                    "firebase@onionseer-test.iam.gserviceaccount.com",
                    "esto-no-es-una-clave-pkcs8",
                    new MockEnvironment()))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("No se pudieron cargar las credenciales de Firebase");
  }
}
