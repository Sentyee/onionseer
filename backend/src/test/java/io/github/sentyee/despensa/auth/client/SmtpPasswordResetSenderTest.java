package io.github.sentyee.despensa.auth.client;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.mail.MailSendException;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;

class SmtpPasswordResetSenderTest {

  @Test
  void sendsLocalizedEmailWithFromRecipientAndResetLink() {
    JavaMailSender mailSender = mock(JavaMailSender.class);
    SmtpPasswordResetSender sender =
        new SmtpPasswordResetSender(mailSender, "no-reply@onionseer.local");
    String link = "onionseer://reset-password?token=abc123";

    sender.send("ana@example.com", link, "en");

    ArgumentCaptor<SimpleMailMessage> captor = ArgumentCaptor.forClass(SimpleMailMessage.class);
    verify(mailSender).send(captor.capture());
    SimpleMailMessage message = captor.getValue();
    assertThat(message.getFrom()).isEqualTo("no-reply@onionseer.local");
    assertThat(message.getTo()).containsExactly("ana@example.com");
    assertThat(message.getSubject()).isEqualTo("Reset your Onionseer password");
    assertThat(message.getText()).contains(link);

    sender.send("ana@example.com", link, "es");
    verify(mailSender, org.mockito.Mockito.times(2)).send(captor.capture());
    SimpleMailMessage spanish = captor.getValue();
    assertThat(spanish.getSubject()).isEqualTo("Restablece tu contraseña de Onionseer");
    assertThat(spanish.getText()).contains(link);
  }

  @Test
  void propagatesSmtpFailuresForTheServiceToHandle() {
    JavaMailSender mailSender = mock(JavaMailSender.class);
    doThrow(new MailSendException("smtp caído"))
        .when(mailSender)
        .send(any(SimpleMailMessage.class));
    SmtpPasswordResetSender sender =
        new SmtpPasswordResetSender(mailSender, "no-reply@onionseer.local");

    assertThatThrownBy(
            () -> sender.send("ana@example.com", "onionseer://reset-password?token=x", "es"))
        .isInstanceOf(MailSendException.class);
  }
}
