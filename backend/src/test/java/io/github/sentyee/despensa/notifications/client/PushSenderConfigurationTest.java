package io.github.sentyee.despensa.notifications.client;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

class PushSenderConfigurationTest {

  private final PushSenderConfiguration configuration = new PushSenderConfiguration();
  private final ObjectMapper objectMapper = new ObjectMapper();

  private PushSender choose(String mode, MockEnvironment environment) {
    return configuration.pushSender(mode, "", "", "", "", environment, objectMapper);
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
                    new MockEnvironment(),
                    objectMapper))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("No se pudieron cargar las credenciales de Firebase");
  }
}
