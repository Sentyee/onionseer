package io.github.sentyee.despensa.catalog.client;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import io.github.sentyee.despensa.common.domain.BarcodeProviderUnavailableException;
import java.util.List;
import java.util.Optional;
import org.springframework.http.MediaType;
import org.springframework.http.converter.HttpMessageConversionException;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/**
 * Cliente de la API v3 de Open Food Facts. Solo se piden los campos necesarios y se traducen a
 * {@link ExternalBarcodeProduct}. Un 404 o un producto sin nombre devuelven vacío; cualquier fallo
 * de red, timeout, 429 o 5xx se traduce en {@link BarcodeProviderUnavailableException}.
 */
@Component
public class OpenFoodFactsBarcodeProvider implements BarcodeProductProvider {

  private static final String FIELDS =
      "product_name,product_name_es,product_name_en,brands,categories_tags,product_quantity_unit";

  private final RestClient client;

  public OpenFoodFactsBarcodeProvider(RestClient openFoodFactsRestClient) {
    this.client = openFoodFactsRestClient;
  }

  @Override
  public Optional<ExternalBarcodeProduct> findByBarcode(String barcode) {
    try {
      return client
          .get()
          .uri(
              uriBuilder ->
                  uriBuilder
                      .path("/api/v3/product/{barcode}.json")
                      .queryParam("fields", FIELDS)
                      .build(barcode))
          .accept(MediaType.APPLICATION_JSON)
          .exchange(
              (request, response) -> {
                int status = response.getStatusCode().value();
                if (status == 404) {
                  return Optional.empty();
                }
                if (status != 200) {
                  throw new BarcodeProviderUnavailableException();
                }
                OffProductEnvelope envelope = response.bodyTo(OffProductEnvelope.class);
                if (envelope == null || envelope.product() == null) {
                  return Optional.empty();
                }
                OffProduct product = envelope.product();
                if (!hasName(product)) {
                  return Optional.empty();
                }
                return Optional.of(
                    new ExternalBarcodeProduct(
                        barcode,
                        trimToNull(product.productName()),
                        trimToNull(product.productNameEs()),
                        trimToNull(product.productNameEn()),
                        trimToNull(product.brands()),
                        product.categoriesTags() == null
                            ? List.of()
                            : product.categoriesTags().stream()
                                .filter(tag -> tag != null && !tag.isBlank())
                                .toList(),
                        trimToNull(product.productQuantityUnit())));
              });
    } catch (BarcodeProviderUnavailableException ex) {
      throw ex;
    } catch (RestClientException | HttpMessageConversionException ex) {
      throw new BarcodeProviderUnavailableException(ex);
    }
  }

  private static boolean hasName(OffProduct product) {
    return trimToNull(product.productNameEs()) != null
        || trimToNull(product.productNameEn()) != null
        || trimToNull(product.productName()) != null;
  }

  private static String trimToNull(String value) {
    if (value == null) {
      return null;
    }
    String trimmed = value.trim();
    return trimmed.isEmpty() ? null : trimmed;
  }

  @JsonIgnoreProperties(ignoreUnknown = true)
  private record OffProductEnvelope(OffProduct product) {}

  @JsonIgnoreProperties(ignoreUnknown = true)
  private record OffProduct(
      @JsonProperty("product_name") String productName,
      @JsonProperty("product_name_es") String productNameEs,
      @JsonProperty("product_name_en") String productNameEn,
      String brands,
      @JsonProperty("categories_tags") List<String> categoriesTags,
      @JsonProperty("product_quantity_unit") String productQuantityUnit) {}
}
