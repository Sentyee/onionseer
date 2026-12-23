package io.github.sentyee.despensa.catalog.client;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import io.github.sentyee.despensa.common.domain.BarcodeProviderUnavailableException;
import java.io.IOException;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

class OpenFoodFactsBarcodeProviderTest {

  private static final String USER_AGENT = "OnionseerTest/1.0 (test@example.com)";

  private MockRestServiceServer server;
  private OpenFoodFactsBarcodeProvider provider;

  @BeforeEach
  void setUp() {
    RestClient.Builder builder = RestClient.builder().baseUrl("https://off.test");
    server = MockRestServiceServer.bindTo(builder).build();
    RestClient client = builder.defaultHeader(HttpHeaders.USER_AGENT, USER_AGENT).build();
    provider = new OpenFoodFactsBarcodeProvider(client);
  }

  @Test
  void parsesOpenFoodFactsV3ProductAndSendsUserAgent() {
    String body =
        """
        {
          "code": "3017620422003",
          "status": "success",
          "product": {
            "product_name": "Nutella",
            "product_name_es": "Nutella",
            "product_name_en": "Nutella",
            "brands": "Ferrero, Nutella",
            "categories_tags": ["en:breakfasts", "en:sweet-spreads"],
            "product_quantity_unit": "g"
          }
        }
        """;
    server
        .expect(requestTo(containsString("/api/v3/product/3017620422003.json")))
        .andExpect(header(HttpHeaders.USER_AGENT, USER_AGENT))
        .andRespond(withSuccess(body, MediaType.APPLICATION_JSON));

    Optional<ExternalBarcodeProduct> result = provider.findByBarcode("3017620422003");

    server.verify();
    assertThat(result)
        .get()
        .satisfies(
            product -> {
              assertThat(product.barcode()).isEqualTo("3017620422003");
              assertThat(product.productName()).isEqualTo("Nutella");
              assertThat(product.productNameEs()).isEqualTo("Nutella");
              assertThat(product.productNameEn()).isEqualTo("Nutella");
              assertThat(product.brands()).isEqualTo("Ferrero, Nutella");
              assertThat(product.categoriesTags())
                  .containsExactly("en:breakfasts", "en:sweet-spreads");
              assertThat(product.productQuantityUnit()).isEqualTo("g");
            });
  }

  @Test
  void treatsNotFoundAndProductsWithoutNameAsEmpty() {
    server
        .expect(requestTo(containsString("/api/v3/product/0000000000000.json")))
        .andRespond(withStatus(HttpStatus.NOT_FOUND));
    server
        .expect(requestTo(containsString("/api/v3/product/3017620422003.json")))
        .andRespond(
            withSuccess(
                "{\"status\":\"success\",\"product\":{\"brands\":\"Marca\"}}",
                MediaType.APPLICATION_JSON));
    server
        .expect(requestTo(containsString("/api/v3/product/3017620422003.json")))
        .andRespond(
            withSuccess("{\"status\":\"failure\",\"product\":null}", MediaType.APPLICATION_JSON));

    assertThat(provider.findByBarcode("0000000000000")).isEmpty();
    assertThat(provider.findByBarcode("3017620422003")).isEmpty();
    assertThat(provider.findByBarcode("3017620422003")).isEmpty();
    server.verify();
  }

  @Test
  void mapsRateLimitAndServerErrorsToProviderUnavailable() {
    server
        .expect(requestTo(containsString("/api/v3/product/8412345678905.json")))
        .andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS));
    server
        .expect(requestTo(containsString("/api/v3/product/8412345678906.json")))
        .andRespond(withStatus(HttpStatus.SERVICE_UNAVAILABLE));

    assertThatThrownBy(() -> provider.findByBarcode("8412345678905"))
        .isInstanceOf(BarcodeProviderUnavailableException.class);
    assertThatThrownBy(() -> provider.findByBarcode("8412345678906"))
        .isInstanceOf(BarcodeProviderUnavailableException.class);
    server.verify();
  }

  @Test
  void mapsNetworkFailureToProviderUnavailable() {
    server
        .expect(requestTo(containsString("/api/v3/product/8412345678905.json")))
        .andRespond(
            request -> {
              throw new IOException("timeout simulado");
            });
    assertThatThrownBy(() -> provider.findByBarcode("8412345678905"))
        .isInstanceOf(BarcodeProviderUnavailableException.class);
    server.verify();
  }
}
