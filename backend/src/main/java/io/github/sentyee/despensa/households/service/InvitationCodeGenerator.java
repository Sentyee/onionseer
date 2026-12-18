package io.github.sentyee.despensa.households.service;

import java.security.SecureRandom;
import org.springframework.stereotype.Component;

/**
 * Genera códigos de invitación aleatorios con SecureRandom. El alfabeto tiene 32 caracteres sin
 * letras o dígitos ambiguos (sin I, O, 0, 1) y cada código tiene 10 posiciones: 32^10 ≈ 50 bits de
 * entropía, inviable de adivinar por fuerza bruta.
 */
@Component
public class InvitationCodeGenerator {

  private static final char[] ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789".toCharArray();
  private static final int CODE_LENGTH = 10;

  private final SecureRandom random = new SecureRandom();

  public String generate() {
    StringBuilder code = new StringBuilder(CODE_LENGTH);
    for (int i = 0; i < CODE_LENGTH; i++) {
      code.append(ALPHABET[random.nextInt(ALPHABET.length)]);
    }
    return code.toString();
  }
}
