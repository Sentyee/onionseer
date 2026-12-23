package io.github.sentyee.despensa.catalog.client;

import java.net.http.HttpClient;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

/** Cliente HTTP de Open Food Facts con User-Agent obligatorio y timeouts explícitos. */
@Configuration
@EnableConfigurationProperties(BarcodeProperties.class)
public class BarcodeConfiguration {

  @Bean
  RestClient openFoodFactsRestClient(BarcodeProperties properties) {
    BarcodeProperties.Provider provider = properties.provider();
    if (provider.userAgent() == null || provider.userAgent().isBlank()) {
      throw new IllegalStateException(
          "barcodes.provider.user-agent es obligatorio para consultar Open Food Facts");
    }
    HttpClient httpClient =
        HttpClient.newBuilder().connectTimeout(provider.connectTimeout()).build();
    JdkClientHttpRequestFactory requestFactory = new JdkClientHttpRequestFactory(httpClient);
    requestFactory.setReadTimeout(provider.readTimeout());
    return RestClient.builder()
        .baseUrl(provider.baseUrl())
        .requestFactory(requestFactory)
        .defaultHeader(HttpHeaders.USER_AGENT, provider.userAgent())
        .defaultHeader(HttpHeaders.ACCEPT, MediaType.APPLICATION_JSON_VALUE)
        .build();
  }
}
