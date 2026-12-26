package io.github.sentyee.despensa.common.config;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;
import org.springframework.beans.BeansException;
import org.springframework.beans.factory.config.BeanFactoryPostProcessor;
import org.springframework.beans.factory.config.ConfigurableListableBeanFactory;
import org.springframework.context.EnvironmentAware;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.core.env.Environment;

/**
 * Validación fail-fast del perfil {@code prod}: la aplicación no arranca si faltan secretos reales
 * o se usan valores de desarrollo. Se ejecuta como {@link BeanFactoryPostProcessor} para abortar
 * antes de instanciar cualquier bean de negocio y se validan todos los problemas juntos para dar un
 * diagnóstico completo en el primer arranque.
 */
@Configuration(proxyBeanMethods = false)
@Profile("prod")
public class ProductionConfigValidator implements BeanFactoryPostProcessor, EnvironmentAware {

  static final String DEV_JWT_SECRET =
      "dev-only-cambia-este-valor-0123456789abcdef0123456789abcdef";
  private static final Set<String> DEV_DB_PASSWORDS = Set.of("onionseer", "cambia-esta-clave");
  private static final String DEV_USER_AGENT = "Onionseer/0.6 (dev@onionseer.example)";
  private static final Pattern USER_AGENT_PATTERN = Pattern.compile("^\\S+/\\S+ \\([^()]+\\)$");
  private static final Pattern EMAIL_PATTERN = Pattern.compile("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$");

  private Environment environment;

  @Override
  public void setEnvironment(Environment environment) {
    this.environment = environment;
  }

  @Override
  public void postProcessBeanFactory(ConfigurableListableBeanFactory beanFactory)
      throws BeansException {
    validateOrThrow(environment);
  }

  public static List<String> validate(Environment environment) {
    List<String> errors = new ArrayList<>();
    validateJwt(environment, errors);
    validateDatabase(environment, errors);
    validateFirebase(environment, errors);
    validateOpenFoodFacts(environment, errors);
    validatePasswordReset(environment, errors);
    return errors;
  }

  public static void validateOrThrow(Environment environment) {
    List<String> errors = validate(environment);
    if (!errors.isEmpty()) {
      throw new IllegalStateException(
          "Configuración de producción inválida:\n - " + String.join("\n - ", errors));
    }
  }

  private static void validateJwt(Environment environment, List<String> errors) {
    String secret = trimmed(environment.getProperty("security.jwt.secret"));
    if (secret.isEmpty()) {
      errors.add("JWT_SECRET es obligatorio en producción");
    } else if (DEV_JWT_SECRET.equals(secret) || secret.contains("dev-only")) {
      errors.add("JWT_SECRET no puede ser el secreto de desarrollo");
    } else if (secret.getBytes(StandardCharsets.UTF_8).length < 32) {
      errors.add("JWT_SECRET debe tener al menos 32 bytes");
    }
  }

  private static void validateDatabase(Environment environment, List<String> errors) {
    if (trimmed(environment.getProperty("spring.datasource.url")).isEmpty()) {
      errors.add("DB_URL es obligatorio en producción");
    }
    String password = trimmed(environment.getProperty("spring.datasource.password"));
    if (password.isEmpty() || DEV_DB_PASSWORDS.contains(password)) {
      errors.add("DB_PASSWORD es obligatorio y no puede ser el valor de desarrollo");
    }
  }

  private static void validateFirebase(Environment environment, List<String> errors) {
    String mode =
        trimmed(environment.getProperty("notifications.push.mode")).toLowerCase(Locale.ROOT);
    if (!"firebase".equals(mode)) {
      errors.add("NOTIFICATIONS_PUSH_MODE debe ser firebase en producción");
    }
    String credentialsPath =
        trimmed(environment.getProperty("notifications.push.credentials-path"));
    if (credentialsPath.isEmpty()) {
      credentialsPath = trimmed(environment.getProperty("GOOGLE_APPLICATION_CREDENTIALS"));
    }
    boolean hasCredentialsPath = !credentialsPath.isEmpty();
    boolean hasEnvironmentCredentials =
        !trimmed(environment.getProperty("notifications.push.project-id")).isEmpty()
            && !trimmed(environment.getProperty("notifications.push.client-email")).isEmpty()
            && !trimmed(environment.getProperty("notifications.push.private-key")).isEmpty();
    if (!hasCredentialsPath && !hasEnvironmentCredentials) {
      errors.add(
          "Faltan credenciales de Firebase en producción: define FIREBASE_CREDENTIALS_PATH o "
              + "FIREBASE_PROJECT_ID/FIREBASE_CLIENT_EMAIL/FIREBASE_PRIVATE_KEY");
    }
  }

  private static void validateOpenFoodFacts(Environment environment, List<String> errors) {
    String userAgent = trimmed(environment.getProperty("barcodes.provider.user-agent"));
    if (userAgent.isEmpty()) {
      errors.add("OPENFOODFACTS_USER_AGENT es obligatorio en producción");
    } else if (DEV_USER_AGENT.equals(userAgent)
        || userAgent.contains("@onionseer.example")
        || !USER_AGENT_PATTERN.matcher(userAgent).matches()) {
      errors.add(
          "OPENFOODFACTS_USER_AGENT debe tener formato App/Version (contacto) y no el valor de "
              + "desarrollo");
    }
  }

  private static void validatePasswordReset(Environment environment, List<String> errors) {
    String mode = trimmed(environment.getProperty("password-reset.mode")).toLowerCase(Locale.ROOT);
    if (!"smtp".equals(mode)) {
      errors.add("PASSWORD_RESET_MODE debe ser smtp en producción");
    }
    if (trimmed(environment.getProperty("spring.mail.host")).isEmpty()) {
      errors.add("SPRING_MAIL_HOST es obligatorio en producción");
    }
    String from = trimmed(environment.getProperty("password-reset.from"));
    String normalizedFrom = from.toLowerCase(Locale.ROOT);
    if (from.isEmpty()
        || !EMAIL_PATTERN.matcher(from).matches()
        || normalizedFrom.endsWith(".example")
        || normalizedFrom.contains("@example.")) {
      errors.add("PASSWORD_RESET_FROM es obligatorio y debe ser una dirección real");
    }
  }

  private static String trimmed(String value) {
    return value == null ? "" : value.trim();
  }
}
