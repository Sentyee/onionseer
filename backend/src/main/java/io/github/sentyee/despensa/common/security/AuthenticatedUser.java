package io.github.sentyee.despensa.common.security;

import java.security.Principal;
import java.util.UUID;

/** Principal que se guarda en el SecurityContext. Los roles del hogar se comprueban después. */
public record AuthenticatedUser(UUID userId, String locale) implements Principal {

  @Override
  public String getName() {
    return userId.toString();
  }
}
