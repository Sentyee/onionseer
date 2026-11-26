package io.github.sentyee.despensa.common.security;

import java.util.UUID;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;

/** Acceso al usuario autenticado. Los endpoints con JWT siempre lo tienen; si no, hay un bug. */
@Component
public class CurrentUser {

  public UUID id() {
    Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
    if (authentication != null && authentication.getPrincipal() instanceof AuthenticatedUser user) {
      return user.userId();
    }
    throw new IllegalStateException("No hay usuario autenticado en el SecurityContext");
  }
}
