package io.github.sentyee.despensa.catalog.api;

import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import io.github.sentyee.despensa.catalog.client.BarcodeProductProvider;
import io.github.sentyee.despensa.catalog.client.ExternalBarcodeProduct;
import io.github.sentyee.despensa.common.domain.BarcodeProviderUnavailableException;
import io.github.sentyee.despensa.support.IntegrationTestSupport;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

class BarcodeIntegrationTest extends IntegrationTestSupport {

  private static final String LECHE_ENTERA_ID = "00000000-0000-4000-8000-000000000136";

  @MockitoBean private BarcodeProductProvider provider;

  @Test
  void requiresSession() throws Exception {
    mockMvc.perform(get("/api/v1/barcodes/3017620422003")).andExpect(status().isUnauthorized());
  }

  @Test
  void returnsLocalizedNameCategoryAndUnitAndCachesTheProviderCall() throws Exception {
    UserSession ana = registerUser();
    String code = "8410000000101";
    when(provider.findByBarcode(code))
        .thenReturn(
            Optional.of(
                new ExternalBarcodeProduct(
                    code,
                    "Leche entera",
                    "Leche entera Pascual",
                    "Pascual whole milk",
                    "Pascual",
                    List.of("en:dairies", "en:milks"),
                    "l")));

    mockMvc
        .perform(
            get("/api/v1/barcodes/" + code)
                .header("Authorization", bearer(ana.accessToken()))
                .header("Accept-Language", "es"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.barcode").value(code))
        .andExpect(jsonPath("$.name").value("Leche entera Pascual"))
        .andExpect(jsonPath("$.brand").value("Pascual"))
        .andExpect(jsonPath("$.defaultUnit").value("L"))
        .andExpect(jsonPath("$.foodGroup").value("LACTEO"))
        .andExpect(jsonPath("$.catalogFoodId").value(LECHE_ENTERA_ID));

    mockMvc
        .perform(
            get("/api/v1/barcodes/" + code)
                .header("Authorization", bearer(ana.accessToken()))
                .header("Accept-Language", "en"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.name").value("Pascual whole milk"))
        .andExpect(jsonPath("$.foodGroup").value("LACTEO"))
        .andExpect(jsonPath("$.catalogFoodId").value(LECHE_ENTERA_ID));

    verify(provider, times(1)).findByBarcode(code);
  }

  @Test
  void notFoundReturns404WithOwnMessageAndCachesNegativeResult() throws Exception {
    UserSession ana = registerUser();
    String code = "8410000000102";
    when(provider.findByBarcode(code)).thenReturn(Optional.empty());

    mockMvc
        .perform(
            get("/api/v1/barcodes/" + code)
                .header("Authorization", bearer(ana.accessToken()))
                .header("Accept-Language", "es"))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.detail").value("El producto no se encontró en Open Food Facts"));

    mockMvc
        .perform(
            get("/api/v1/barcodes/" + code)
                .header("Authorization", bearer(ana.accessToken()))
                .header("Accept-Language", "en"))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.detail").value("The product was not found in Open Food Facts"));

    verify(provider, times(1)).findByBarcode(code);
  }

  @Test
  void providerFailureReturns503AndIsNotCached() throws Exception {
    UserSession ana = registerUser();
    String code = "8410000000103";
    when(provider.findByBarcode(code)).thenThrow(new BarcodeProviderUnavailableException());

    mockMvc
        .perform(
            get("/api/v1/barcodes/" + code)
                .header("Authorization", bearer(ana.accessToken()))
                .header("Accept-Language", "es"))
        .andExpect(status().isServiceUnavailable())
        .andExpect(jsonPath("$.detail").isNotEmpty());

    reset(provider);
    when(provider.findByBarcode(code))
        .thenReturn(
            Optional.of(
                new ExternalBarcodeProduct(
                    code, "Arroz", "Arroz", "Rice", null, List.of("en:rices"), "kg")));

    mockMvc
        .perform(
            get("/api/v1/barcodes/" + code)
                .header("Authorization", bearer(ana.accessToken()))
                .header("Accept-Language", "es"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.name").value("Arroz"))
        .andExpect(jsonPath("$.foodGroup").value("CEREAL"))
        .andExpect(jsonPath("$.catalogFoodId").value("00000000-0000-4000-8000-000000000093"));

    // Tras resetear el mock, una segunda llamada debe volver a consultar al proveedor (no se
    // cacheó el error).
    verify(provider, times(1)).findByBarcode(code);
  }

  @Test
  void invalidBarcodeReturns400WithoutCallingProvider() throws Exception {
    UserSession ana = registerUser();
    mockMvc
        .perform(
            get("/api/v1/barcodes/12345")
                .header("Authorization", bearer(ana.accessToken()))
                .header("Accept-Language", "es"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.detail").value("El código de barras no es válido"));

    mockMvc
        .perform(
            get("/api/v1/barcodes/abc12345")
                .header("Authorization", bearer(ana.accessToken()))
                .header("Accept-Language", "en"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.detail").value("The barcode is not valid"));

    verify(provider, times(0)).findByBarcode(org.mockito.ArgumentMatchers.anyString());
  }

  @Test
  void unknownCategoryReturnsNullCategoryFields() throws Exception {
    UserSession ana = registerUser();
    String code = "8410000000104";
    when(provider.findByBarcode(code))
        .thenReturn(
            Optional.of(
                new ExternalBarcodeProduct(
                    code,
                    "Producto raro",
                    "Producto raro",
                    "Weird product",
                    null,
                    List.of("en:unknown-tag"),
                    null)));

    mockMvc
        .perform(get("/api/v1/barcodes/" + code).header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.foodGroup").doesNotExist())
        .andExpect(jsonPath("$.catalogFoodId").doesNotExist())
        .andExpect(jsonPath("$.defaultUnit").value("UNIT"));
  }
}
