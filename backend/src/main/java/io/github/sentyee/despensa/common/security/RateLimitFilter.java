package io.github.sentyee.despensa.common.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.util.Locale;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import tools.jackson.databind.ObjectMapper;

/**
 * Rate limiting en memoria para {@code /auth/*} (por IP) y {@code GET /barcodes/**} (por usuario
 * autenticado, o IP si no lo hay). Se ejecuta después de {@link JwtAuthenticationFilter} para poder
 * usar el usuario del SecurityContext. Al superar el límite responde 429 con ProblemDetail, {@code
 * Retry-After} en segundos y los textos localizados es/en.
 */
@Component
public class RateLimitFilter extends OncePerRequestFilter {

  private static final String AUTH_PREFIX = "/api/v1/auth/";
  private static final String BARCODES_PREFIX = "/api/v1/barcodes/";
  private static final String RATE_LIMIT_CODE = "error.rate.limit";
  private static final Pattern PATH_TRAILING_SLASH = Pattern.compile("(?<=.)/+$");

  private final RateLimitProperties properties;
  private final MessageSource messageSource;
  private final ObjectMapper objectMapper;
  private final RateLimitStore store;

  @Autowired
  public RateLimitFilter(
      RateLimitProperties properties, MessageSource messageSource, ObjectMapper objectMapper) {
    this(
        properties,
        messageSource,
        objectMapper,
        new RateLimitStore(properties.maxKeys(), Clock.systemUTC()));
  }

  RateLimitFilter(
      RateLimitProperties properties,
      MessageSource messageSource,
      ObjectMapper objectMapper,
      RateLimitStore store) {
    this.properties = properties;
    this.messageSource = messageSource;
    this.objectMapper = objectMapper;
    this.store = store;
  }

  @Override
  protected boolean shouldNotFilter(HttpServletRequest request) {
    return !properties.enabled();
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    if ("OPTIONS".equalsIgnoreCase(request.getMethod())) {
      chain.doFilter(request, response);
      return;
    }
    Match match = resolve(request);
    if (match == null) {
      chain.doFilter(request, response);
      return;
    }

    String clientKey = clientKey(request, match.perUser());
    RateLimitStore.Decision decision =
        store.tryAcquire(match.name(), match.rule().limit(), match.rule().window(), clientKey);
    if (!decision.allowed()) {
      writeTooManyRequests(request, response, decision.retryAfterSeconds());
      return;
    }
    chain.doFilter(request, response);
  }

  private Match resolve(HttpServletRequest request) {
    String method = request.getMethod();
    String path = normalizePath(request.getRequestURI());
    if ("POST".equalsIgnoreCase(method) && path.startsWith(AUTH_PREFIX)) {
      String action = path.substring(AUTH_PREFIX.length());
      return switch (action) {
        case "login" -> new Match("login", properties.login(), false);
        case "register" -> new Match("register", properties.register(), false);
        case "password/forgot" -> new Match("password-forgot", properties.passwordForgot(), false);
        case "password/reset" -> new Match("password-reset", properties.passwordReset(), false);
        case "refresh" -> new Match("refresh", properties.refresh(), false);
        case "logout" -> new Match("logout", properties.logout(), false);
        default -> null;
      };
    }
    if ("GET".equalsIgnoreCase(method)
        && (path.startsWith(BARCODES_PREFIX) || path.equals("/api/v1/barcodes"))) {
      return new Match("barcodes", properties.barcodes(), true);
    }
    return null;
  }

  private static String normalizePath(String path) {
    if (path == null || path.isEmpty()) {
      return "/";
    }
    Matcher matcher = PATH_TRAILING_SLASH.matcher(path);
    return matcher.find() ? path.substring(0, matcher.start()) : path;
  }

  private String clientKey(HttpServletRequest request, boolean perUser) {
    if (perUser) {
      UUID userId = authenticatedUserId();
      if (userId != null) {
        return "user:" + userId;
      }
    }
    return "ip:" + clientIp(request, properties.trustForwardedFor());
  }

  private static UUID authenticatedUserId() {
    Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
    if (authentication != null && authentication.getPrincipal() instanceof AuthenticatedUser user) {
      return user.userId();
    }
    return null;
  }

  static String clientIp(HttpServletRequest request, boolean trustForwardedFor) {
    if (trustForwardedFor) {
      String forwarded = request.getHeader("X-Forwarded-For");
      if (forwarded != null && !forwarded.isBlank()) {
        String first = forwarded.split(",")[0].trim();
        if (!first.isEmpty()) {
          return first;
        }
      }
    }
    String remote = request.getRemoteAddr();
    return remote == null || remote.isBlank() ? "unknown" : remote.trim();
  }

  private void writeTooManyRequests(
      HttpServletRequest request, HttpServletResponse response, long retryAfterSeconds)
      throws IOException {
    Locale locale = request.getLocale();
    String detail = messageSource.getMessage(RATE_LIMIT_CODE, null, locale);
    ProblemDetail problem = ProblemDetail.forStatus(HttpStatus.TOO_MANY_REQUESTS);
    problem.setTitle(HttpStatus.TOO_MANY_REQUESTS.getReasonPhrase());
    problem.setDetail(detail);
    problem.setProperty("code", RATE_LIMIT_CODE);

    response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
    response.setHeader(HttpHeaders.RETRY_AFTER, Long.toString(retryAfterSeconds));
    response.setCharacterEncoding(StandardCharsets.UTF_8.name());
    response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
    objectMapper.writeValue(response.getWriter(), problem);
  }

  private record Match(String name, RateLimitProperties.Rule rule, boolean perUser) {}
}
