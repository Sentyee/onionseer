package io.github.sentyee.despensa.common.security;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.web.SecurityFilterChain;

/**
 * Configuración provisional de la Fase 0: deja Swagger y el health check accesibles para poder
 * verificar el esqueleto. La Fase 1 la sustituye por JWT con roles.
 */
@Configuration
@EnableWebSecurity
public class DevelopmentSecurityConfig {

  @Bean
  SecurityFilterChain developmentFilterChain(HttpSecurity http) throws Exception {
    return http.csrf(csrf -> csrf.disable())
        .authorizeHttpRequests(requests -> requests.anyRequest().permitAll())
        .build();
  }
}
