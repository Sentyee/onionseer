package io.github.sentyee.despensa.auth.client;

/** Sender sin efectos, usado en tests y cuando no hay envío configurado. */
public class NoopPasswordResetSender implements PasswordResetSender {

  @Override
  public void send(String email, String resetLink, String locale) {
    // Intencionadamente vacío.
  }
}
