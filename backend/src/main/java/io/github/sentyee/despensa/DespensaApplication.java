package io.github.sentyee.despensa;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.security.servlet.UserDetailsServiceAutoConfiguration;

@SpringBootApplication(exclude = UserDetailsServiceAutoConfiguration.class)
public class DespensaApplication {

  public static void main(String[] args) {
    SpringApplication.run(DespensaApplication.class, args);
  }
}
