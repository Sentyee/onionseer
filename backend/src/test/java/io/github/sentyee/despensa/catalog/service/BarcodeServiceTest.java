package io.github.sentyee.despensa.catalog.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import io.github.sentyee.despensa.catalog.api.BarcodeResponse;
import io.github.sentyee.despensa.catalog.client.BarcodeProductProvider;
import io.github.sentyee.despensa.catalog.client.BarcodeProperties;
import io.github.sentyee.despensa.catalog.client.ExternalBarcodeProduct;
import io.github.sentyee.despensa.catalog.domain.CatalogFoodRef;
import io.github.sentyee.despensa.common.domain.BarcodeNotFoundException;
import io.github.sentyee.despensa.common.domain.BarcodeProviderUnavailableException;
import io.github.sentyee.despensa.common.domain.InvalidBarcodeException;
import java.time.Duration;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class BarcodeServiceTest {

  private static final CatalogFoodRef LECHE =
      new CatalogFoodRef(
          UUID.fromString("00000000-0000-4000-8000-000000000133"), "Leche", "Milk", "LACTEO");
  private static final CatalogFoodRef YOGUR_NATURAL =
      new CatalogFoodRef(
          UUID.fromString("00000000-0000-4000-8000-000000000139"),
          "Yogur natural",
          "Plain yogurt",
          "LACTEO");
  private static final CatalogFoodRef PASTA =
      new CatalogFoodRef(
          UUID.fromString("00000000-0000-4000-8000-000000000096"), "Pasta", "Pasta", "CEREAL");

  private CatalogService catalogService;

  @BeforeEach
  void setUp() {
    catalogService = mock(CatalogService.class);
    when(catalogService.listFoodRefs()).thenReturn(List.of(LECHE, YOGUR_NATURAL, PASTA));
  }

  private BarcodeService service(BarcodeProductProvider provider) {
    BarcodeProperties properties =
        new BarcodeProperties(
            new BarcodeProperties.Provider(
                "https://off.test",
                "Test/1.0 (test@example.com)",
                Duration.ofSeconds(1),
                Duration.ofSeconds(2)),
            new BarcodeProperties.Cache(Duration.ofHours(24), Duration.ofHours(1), 100));
    return new BarcodeService(new BarcodeCache(properties), provider, catalogService);
  }

  @Test
  void mapsCategoryAndProductNameToCatalogFoodAndLocalizesName() {
    ExternalBarcodeProduct product =
        new ExternalBarcodeProduct(
            "8412345678905",
            "Yogur natural",
            "Yogur natural Danone",
            "Danone natural yogurt",
            "Danone",
            List.of("en:dairies", "en:yogurts"),
            "g");
    BarcodeService service = service(code -> Optional.of(product));

    BarcodeResponse spanish = service.lookup(" 8412345678905 ", new Locale("es"));
    assertThat(spanish.barcode()).isEqualTo("8412345678905");
    assertThat(spanish.name()).isEqualTo("Yogur natural Danone");
    assertThat(spanish.brand()).isEqualTo("Danone");
    assertThat(spanish.defaultUnit()).isEqualTo("G");
    assertThat(spanish.foodGroup()).isEqualTo("LACTEO");
    assertThat(spanish.catalogFoodId()).isEqualTo(YOGUR_NATURAL.id());

    BarcodeResponse english = service.lookup("8412345678905", Locale.ENGLISH);
    assertThat(english.name()).isEqualTo("Danone natural yogurt");
  }

  @Test
  void fallsBackToGenericNameAndTruncatesTo120Characters() {
    String longName = "Producto " + "x".repeat(200);
    ExternalBarcodeProduct product =
        new ExternalBarcodeProduct("8412345678905", longName, null, null, null, List.of(), null);
    BarcodeService service = service(code -> Optional.of(product));

    BarcodeResponse response = service.lookup("8412345678905", new Locale("es"));
    assertThat(response.name()).hasSize(120);
    assertThat(response.defaultUnit()).isEqualTo("UNIT");
    assertThat(response.foodGroup()).isNull();
    assertThat(response.catalogFoodId()).isNull();
    assertThat(response.brand()).isNull();
  }

  @Test
  void categoryCanMapToGroupWithoutConcreteFoodAndUnknownCategoryStaysEmpty() {
    BarcodeService sauces =
        service(
            code ->
                Optional.of(
                    new ExternalBarcodeProduct(
                        "8412345678905",
                        "Salsa barbacoa",
                        "Salsa barbacoa",
                        "Barbecue sauce",
                        "Marca",
                        List.of("en:sauces"),
                        "ml")));
    BarcodeResponse sauce = sauces.lookup("8412345678905", new Locale("es"));
    assertThat(sauce.foodGroup()).isEqualTo("OTROS");
    assertThat(sauce.catalogFoodId()).isNull();
    assertThat(sauce.defaultUnit()).isEqualTo("ML");

    BarcodeService unknown =
        service(
            code ->
                Optional.of(
                    new ExternalBarcodeProduct(
                        "8412345678905",
                        "Producto raro",
                        "Producto raro",
                        "Weird product",
                        null,
                        List.of("en:unknown-tag"),
                        null)));
    BarcodeResponse weird = unknown.lookup("8412345678905", new Locale("es"));
    assertThat(weird.foodGroup()).isNull();
    assertThat(weird.catalogFoodId()).isNull();
  }

  @Test
  void infersUnitsFromOpenFoodFactsValues() {
    assertThat(unitFor("g")).isEqualTo("G");
    assertThat(unitFor("KG")).isEqualTo("KG");
    assertThat(unitFor("ml")).isEqualTo("ML");
    assertThat(unitFor("l")).isEqualTo("L");
    assertThat(unitFor("cl")).isEqualTo("UNIT");
    assertThat(unitFor(null)).isEqualTo("UNIT");
  }

  private String unitFor(String rawUnit) {
    ExternalBarcodeProduct product =
        new ExternalBarcodeProduct(
            "8412345678905", "Leche", "Leche", "Milk", null, List.of("en:milks"), rawUnit);
    BarcodeService service = service(code -> Optional.of(product));
    return service.lookup("8412345678905", new Locale("es")).defaultUnit();
  }

  @Test
  void rejectsInvalidBarcodesWithoutCallingProvider() {
    AtomicInteger calls = new AtomicInteger();
    BarcodeService service =
        service(
            code -> {
              calls.incrementAndGet();
              return Optional.empty();
            });

    for (String invalid : new String[] {null, " ", "1234567", "123456789012345", "8412abc78905"}) {
      assertThatThrownBy(() -> service.lookup(invalid, new Locale("es")))
          .isInstanceOf(InvalidBarcodeException.class);
    }
    assertThat(calls).hasValue(0);
  }

  @Test
  void notFoundAndProviderFailureAreNotCachedErrors() {
    AtomicInteger calls = new AtomicInteger();
    ExternalBarcodeProduct product =
        new ExternalBarcodeProduct(
            "8412345678905", "Leche", "Leche", "Milk", null, List.of("en:milks"), "l");
    BarcodeService failing =
        service(
            code -> {
              calls.incrementAndGet();
              throw new BarcodeProviderUnavailableException();
            });
    assertThatThrownBy(() -> failing.lookup("8412345678905", new Locale("es")))
        .isInstanceOf(BarcodeProviderUnavailableException.class);

    calls.set(0);
    BarcodeService dynamicService =
        new BarcodeService(
            new BarcodeCache(
                new BarcodeProperties(
                    new BarcodeProperties.Provider(
                        "https://off.test",
                        "Test/1.0 (test@example.com)",
                        Duration.ofSeconds(1),
                        Duration.ofSeconds(2)),
                    new BarcodeProperties.Cache(Duration.ofHours(24), Duration.ofHours(1), 100))),
            code -> {
              int call = calls.incrementAndGet();
              if (call == 1) {
                throw new BarcodeProviderUnavailableException();
              }
              return Optional.of(product);
            },
            catalogService);
    assertThatThrownBy(() -> dynamicService.lookup("8412345678905", new Locale("es")))
        .isInstanceOf(BarcodeProviderUnavailableException.class);
    assertThat(dynamicService.lookup("8412345678905", new Locale("es")).name()).isEqualTo("Leche");
    assertThat(calls).hasValue(2);

    AtomicInteger notFoundCalls = new AtomicInteger();
    BarcodeService notFound =
        service(
            code -> {
              notFoundCalls.incrementAndGet();
              return Optional.empty();
            });
    assertThatThrownBy(() -> notFound.lookup("8412345678905", new Locale("es")))
        .isInstanceOf(BarcodeNotFoundException.class);
    assertThatThrownBy(() -> notFound.lookup("8412345678905", new Locale("es")))
        .isInstanceOf(BarcodeNotFoundException.class);
    assertThat(notFoundCalls).hasValue(1);
  }
}
