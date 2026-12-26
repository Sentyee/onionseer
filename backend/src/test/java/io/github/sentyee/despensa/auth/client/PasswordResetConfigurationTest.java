package io.github.sentyee.despensa.auth.client;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.support.StaticListableBeanFactory;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mock.env.MockEnvironment;

class PasswordResetConfigurationTest {

  private final PasswordResetConfiguration configuration = new PasswordResetConfiguration();

  private static ObjectProvider<JavaMailSender> provider(JavaMailSender sender) {
    StaticListableBeanFactory beanFactory = new StaticListableBeanFactory();
    if (sender != null) {
      beanFactory.addBean("mailSender", sender);
    }
    return beanFactory.getBeanProvider(JavaMailSender.class);
  }

  @Test
  void noopModeReturnsNoopSender() {
    PasswordResetSender sender =
        configuration.passwordResetSender(
            new PasswordResetProperties("noop", "", 30), provider(null), new MockEnvironment());
    assertThat(sender).isInstanceOf(NoopPasswordResetSender.class);
  }

  @Test
  void autoWithoutMailUsesLoggingOutsideProductionOnly() {
    PasswordResetSender sender =
        configuration.passwordResetSender(
            new PasswordResetProperties("auto", "", 30), provider(null), new MockEnvironment());
    assertThat(sender).isInstanceOf(LoggingPasswordResetSender.class);

    MockEnvironment prod = new MockEnvironment();
    prod.setActiveProfiles("prod");
    assertThatThrownBy(
            () ->
                configuration.passwordResetSender(
                    new PasswordResetProperties("auto", "", 30), provider(null), prod))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("SMTP");
  }

  @Test
  void logModeIsRejectedInProduction() {
    MockEnvironment prod = new MockEnvironment();
    prod.setActiveProfiles("prod");
    assertThatThrownBy(
            () ->
                configuration.passwordResetSender(
                    new PasswordResetProperties("log", "no-reply@onionseer.app", 30),
                    provider(null),
                    prod))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("log");
  }

  @Test
  void smtpModeRequiresMailSenderAndFrom() {
    JavaMailSender mailSender = mock(JavaMailSender.class);
    PasswordResetSender sender =
        configuration.passwordResetSender(
            new PasswordResetProperties("smtp", "no-reply@onionseer.app", 30),
            provider(mailSender),
            new MockEnvironment());
    assertThat(sender).isInstanceOf(SmtpPasswordResetSender.class);

    assertThatThrownBy(
            () ->
                configuration.passwordResetSender(
                    new PasswordResetProperties("smtp", "", 30),
                    provider(mailSender),
                    new MockEnvironment()))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("SPRING_MAIL_HOST");

    assertThatThrownBy(
            () ->
                configuration.passwordResetSender(
                    new PasswordResetProperties("smtp", "no-reply@onionseer.app", 30),
                    provider(null),
                    new MockEnvironment()))
        .isInstanceOf(IllegalStateException.class);
  }

  @Test
  void autoUsesSmtpWhenMailAndFromAreConfigured() {
    JavaMailSender mailSender = mock(JavaMailSender.class);
    PasswordResetSender sender =
        configuration.passwordResetSender(
            new PasswordResetProperties("auto", "no-reply@onionseer.local", 30),
            provider(mailSender),
            new MockEnvironment());
    assertThat(sender).isInstanceOf(SmtpPasswordResetSender.class);
  }

  @Test
  void unknownModeFailsClearly() {
    assertThatThrownBy(
            () ->
                configuration.passwordResetSender(
                    new PasswordResetProperties("otro", "", 30),
                    provider(null),
                    new MockEnvironment()))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("auto, smtp, log o noop");
  }
}
