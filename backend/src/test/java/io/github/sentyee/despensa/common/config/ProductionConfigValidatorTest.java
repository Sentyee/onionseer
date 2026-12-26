package io.github.sentyee.despensa.common.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

class ProductionConfigValidatorTest {

  private static final String STRONG_JWT_SECRET =
      "prod-test-jwt-secret-0123456789abcdef0123456789abcdef";
  private static final String TEST_PRIVATE_KEY =
      "-----BEGIN PRIVATE KEY-----\\ntest\\n-----END PRIVATE KEY-----";

  private MockEnvironment validEnvironment() {
    MockEnvironment environment = new MockEnvironment();
    environment.setProperty("security.jwt.secret", STRONG_JWT_SECRET);
    environment.setProperty("spring.datasource.url", "jdbc:postgresql://db:5432/onionseer");
    environment.setProperty("spring.datasource.password", "strong-db-password");
    environment.setProperty("notifications.push.mode", "firebase");
    environment.setProperty("notifications.push.project-id", "onionseer-prod");
    environment.setProperty("notifications.push.client-email", "firebase@onionseer.app");
    environment.setProperty("notifications.push.private-key", TEST_PRIVATE_KEY);
    environment.setProperty(
        "barcodes.provider.user-agent", "Onionseer/1.0 (contact@onionseer.app)");
    environment.setProperty("password-reset.mode", "smtp");
    environment.setProperty("spring.mail.host", "smtp.onionseer.app");
    environment.setProperty("password-reset.from", "no-reply@onionseer.app");
    return environment;
  }

  @Test
  void acceptsCompleteProductionConfiguration() {
    List<String> errors = ProductionConfigValidator.validate(validEnvironment());
    assertThat(errors).isEmpty();
    assertThatCode(() -> ProductionConfigValidator.validateOrThrow(validEnvironment()))
        .doesNotThrowAnyException();
  }

  @Test
  void rejectsMissingDevelopmentOrShortJwtSecret() {
    MockEnvironment missing = validEnvironment();
    missing.setProperty("security.jwt.secret", " ");
    assertThat(ProductionConfigValidator.validate(missing))
        .anyMatch(error -> error.contains("JWT_SECRET es obligatorio"));

    MockEnvironment development = validEnvironment();
    development.setProperty("security.jwt.secret", ProductionConfigValidator.DEV_JWT_SECRET);
    assertThat(ProductionConfigValidator.validate(development))
        .anyMatch(error -> error.contains("JWT_SECRET no puede ser el secreto de desarrollo"));

    MockEnvironment shortSecret = validEnvironment();
    shortSecret.setProperty("security.jwt.secret", "too-short-secret");
    assertThat(ProductionConfigValidator.validate(shortSecret))
        .anyMatch(error -> error.contains("JWT_SECRET debe tener al menos 32 bytes"));
  }

  @Test
  void rejectsMissingDatabaseConfigurationAndDevelopmentPassword() {
    MockEnvironment missingUrl = validEnvironment();
    missingUrl.setProperty("spring.datasource.url", "");
    assertThat(ProductionConfigValidator.validate(missingUrl))
        .anyMatch(error -> error.contains("DB_URL es obligatorio"));

    MockEnvironment missingPassword = validEnvironment();
    missingPassword.setProperty("spring.datasource.password", "");
    assertThat(ProductionConfigValidator.validate(missingPassword))
        .anyMatch(error -> error.contains("DB_PASSWORD es obligatorio"));

    MockEnvironment developmentPassword = validEnvironment();
    developmentPassword.setProperty("spring.datasource.password", "onionseer");
    assertThat(ProductionConfigValidator.validate(developmentPassword))
        .anyMatch(error -> error.contains("DB_PASSWORD es obligatorio"));

    MockEnvironment examplePassword = validEnvironment();
    examplePassword.setProperty("spring.datasource.password", "cambia-esta-clave");
    assertThat(ProductionConfigValidator.validate(examplePassword))
        .anyMatch(error -> error.contains("DB_PASSWORD es obligatorio"));
  }

  @Test
  void rejectsNonFirebaseModeAndMissingFirebaseCredentials() {
    MockEnvironment noop = validEnvironment();
    noop.setProperty("notifications.push.mode", "noop");
    assertThat(ProductionConfigValidator.validate(noop))
        .anyMatch(error -> error.contains("NOTIFICATIONS_PUSH_MODE debe ser firebase"));

    MockEnvironment missingAll = validEnvironment();
    missingAll.setProperty("notifications.push.project-id", "");
    missingAll.setProperty("notifications.push.client-email", "");
    missingAll.setProperty("notifications.push.private-key", "");
    missingAll.setProperty("GOOGLE_APPLICATION_CREDENTIALS", "");
    assertThat(ProductionConfigValidator.validate(missingAll))
        .anyMatch(error -> error.contains("Faltan credenciales de Firebase"));

    MockEnvironment credentialsPathOnly = validEnvironment();
    credentialsPathOnly.setProperty("notifications.push.project-id", "");
    credentialsPathOnly.setProperty("notifications.push.client-email", "");
    credentialsPathOnly.setProperty("notifications.push.private-key", "");
    credentialsPathOnly.setProperty(
        "notifications.push.credentials-path", "/run/secrets/firebase.json");
    assertThat(ProductionConfigValidator.validate(credentialsPathOnly)).isEmpty();
  }

  @Test
  void rejectsMissingOrDevelopmentOpenFoodFactsUserAgent() {
    MockEnvironment missing = validEnvironment();
    missing.setProperty("barcodes.provider.user-agent", "");
    assertThat(ProductionConfigValidator.validate(missing))
        .anyMatch(error -> error.contains("OPENFOODFACTS_USER_AGENT es obligatorio"));

    MockEnvironment development = validEnvironment();
    development.setProperty(
        "barcodes.provider.user-agent", "Onionseer/0.6 (dev@onionseer.example)");
    assertThat(ProductionConfigValidator.validate(development))
        .anyMatch(error -> error.contains("OPENFOODFACTS_USER_AGENT debe tener formato"));

    MockEnvironment badFormat = validEnvironment();
    badFormat.setProperty("barcodes.provider.user-agent", "Onionseer");
    assertThat(ProductionConfigValidator.validate(badFormat))
        .anyMatch(error -> error.contains("OPENFOODFACTS_USER_AGENT debe tener formato"));
  }

  @Test
  void rejectsMissingSmtpOrPasswordResetConfiguration() {
    MockEnvironment logMode = validEnvironment();
    logMode.setProperty("password-reset.mode", "log");
    assertThat(ProductionConfigValidator.validate(logMode))
        .anyMatch(error -> error.contains("PASSWORD_RESET_MODE debe ser smtp"));

    MockEnvironment missingHost = validEnvironment();
    missingHost.setProperty("spring.mail.host", "");
    assertThat(ProductionConfigValidator.validate(missingHost))
        .anyMatch(error -> error.contains("SPRING_MAIL_HOST es obligatorio"));

    MockEnvironment missingFrom = validEnvironment();
    missingFrom.setProperty("password-reset.from", "");
    assertThat(ProductionConfigValidator.validate(missingFrom))
        .anyMatch(error -> error.contains("PASSWORD_RESET_FROM es obligatorio"));

    MockEnvironment exampleFrom = validEnvironment();
    exampleFrom.setProperty("password-reset.from", "no-reply@onionseer.example");
    assertThat(ProductionConfigValidator.validate(exampleFrom))
        .anyMatch(error -> error.contains("PASSWORD_RESET_FROM es obligatorio"));
  }

  @Test
  void constructorFailsWithAllViolations() {
    MockEnvironment environment = new MockEnvironment();
    assertThatThrownBy(() -> ProductionConfigValidator.validateOrThrow(environment))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("Configuración de producción inválida")
        .hasMessageContaining("JWT_SECRET")
        .hasMessageContaining("DB_PASSWORD")
        .hasMessageContaining("FIREBASE")
        .hasMessageContaining("OPENFOODFACTS_USER_AGENT")
        .hasMessageContaining("SPRING_MAIL_HOST");
  }
}
