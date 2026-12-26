package io.github.sentyee.despensa.auth.client;

import java.util.Locale;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.mail.javamail.JavaMailSender;

/**
 * Selecciona el {@link PasswordResetSender} según {@code password-reset.mode}: {@code auto} usa
 * SMTP si hay {@link JavaMailSender} y remitente, y si no el sender de log solo fuera de {@code
 * prod}; {@code smtp} exige SMTP y remitente; {@code log} se rechaza en {@code prod}; {@code noop}
 * no envía nada y es el valor usado en tests.
 */
@Configuration
@EnableConfigurationProperties(PasswordResetProperties.class)
public class PasswordResetConfiguration {

  @Bean
  public PasswordResetSender passwordResetSender(
      PasswordResetProperties properties,
      ObjectProvider<JavaMailSender> mailSenderProvider,
      Environment environment) {
    String mode =
        properties.mode() == null ? "auto" : properties.mode().trim().toLowerCase(Locale.ROOT);
    String from = properties.from() == null ? "" : properties.from().trim();
    boolean prodProfile = environment.acceptsProfiles(Profiles.of("prod"));

    return switch (mode) {
      case "noop" -> new NoopPasswordResetSender();
      case "log" -> {
        if (prodProfile) {
          throw new IllegalStateException(
              "password-reset.mode=log no está permitido en producción");
        }
        yield new LoggingPasswordResetSender();
      }
      case "smtp" -> smtpSender(mailSenderProvider, from);
      case "auto" -> {
        JavaMailSender mailSender = mailSenderProvider.getIfAvailable();
        if (mailSender != null && !from.isEmpty()) {
          yield new SmtpPasswordResetSender(mailSender, from);
        }
        if (prodProfile) {
          throw new IllegalStateException(
              "password-reset.mode=auto en producción exige SMTP configurado");
        }
        yield new LoggingPasswordResetSender();
      }
      default ->
          throw new IllegalStateException(
              "password-reset.mode debe ser auto, smtp, log o noop (valor: "
                  + properties.mode()
                  + ")");
    };
  }

  private static PasswordResetSender smtpSender(
      ObjectProvider<JavaMailSender> mailSenderProvider, String from) {
    JavaMailSender mailSender = mailSenderProvider.getIfAvailable();
    if (mailSender == null || from.isEmpty()) {
      throw new IllegalStateException(
          "password-reset.mode=smtp requiere SPRING_MAIL_HOST y PASSWORD_RESET_FROM");
    }
    return new SmtpPasswordResetSender(mailSender, from);
  }
}
