package io.github.sentyee.despensa.auth.client;

import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;

/** Envío real por SMTP del enlace de recuperación de contraseña. */
public class SmtpPasswordResetSender implements PasswordResetSender {

  private final JavaMailSender mailSender;
  private final String from;

  public SmtpPasswordResetSender(JavaMailSender mailSender, String from) {
    this.mailSender = mailSender;
    this.from = from;
  }

  @Override
  public void send(String email, String resetLink, String locale) {
    boolean english = "en".equalsIgnoreCase(locale);
    SimpleMailMessage message = new SimpleMailMessage();
    message.setFrom(from);
    message.setTo(email);
    message.setSubject(
        english ? "Reset your Onionseer password" : "Restablece tu contraseña de Onionseer");
    message.setText(
        english
            ? "Hi,\n\nWe received a request to reset the password for your Onionseer account. "
                + "Open this link to choose a new one:\n\n"
                + resetLink
                + "\n\nIf you did not request this, you can ignore this email."
            : "Hola:\n\nHas solicitado restablecer la contraseña de tu cuenta de Onionseer. "
                + "Abre este enlace para elegir una nueva:\n\n"
                + resetLink
                + "\n\nSi no lo has solicitado, puedes ignorar este correo.");
    mailSender.send(message);
  }
}
