package io.github.sentyee.despensa.common.security;

import io.github.sentyee.despensa.users.repository.UserRepository;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/** Lee el Bearer token de cada petición y deja el usuario autenticado en el SecurityContext. */
@Component
public class JwtAuthenticationFilter extends OncePerRequestFilter {

  private static final String BEARER_PREFIX = "Bearer ";

  private final TokenService tokenService;
  private final UserRepository userRepository;

  public JwtAuthenticationFilter(TokenService tokenService, UserRepository userRepository) {
    this.tokenService = tokenService;
    this.userRepository = userRepository;
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    String header = request.getHeader("Authorization");
    if (header == null || !header.startsWith(BEARER_PREFIX)) {
      chain.doFilter(request, response);
      return;
    }

    try {
      AccessTokenClaims claims =
          tokenService.parseAccessToken(header.substring(BEARER_PREFIX.length()));
      // El JWT es stateless (~15 min), pero si la cuenta se ha borrado no queremos aceptar
      // tokens ya emitidos: una consulta por PK invalida la sesión de inmediato (401).
      if (!userRepository.existsById(claims.userId())) {
        SecurityContextHolder.clearContext();
        response.sendError(HttpServletResponse.SC_UNAUTHORIZED, "Token inválido o caducado");
        return;
      }
      var authentication =
          new UsernamePasswordAuthenticationToken(
              new AuthenticatedUser(claims.userId(), claims.locale()), null, List.of());
      authentication.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));
      SecurityContextHolder.getContext().setAuthentication(authentication);
    } catch (RuntimeException e) {
      SecurityContextHolder.clearContext();
      response.sendError(HttpServletResponse.SC_UNAUTHORIZED, "Token inválido o caducado");
      return;
    }

    chain.doFilter(request, response);
  }
}
