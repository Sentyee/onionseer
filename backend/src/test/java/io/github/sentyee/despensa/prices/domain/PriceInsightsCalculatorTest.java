package io.github.sentyee.despensa.prices.domain;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class PriceInsightsCalculatorTest {

  private static final UUID PRODUCT_ID = id(1);
  private static final UUID STORE_1 = id(11);
  private static final UUID STORE_2 = id(12);
  private static final UUID STORE_3 = id(13);
  private static final UUID LINE_1 = id(21);
  private static final UUID LINE_2 = id(22);
  private static final UUID LINE_3 = id(23);
  private static final UUID LINE_4 = id(24);
  private static final UUID LINE_5 = id(25);
  private static final UUID LINE_6 = id(26);
  private static final UUID LINE_7 = id(27);
  private static final UUID OTHER_PRODUCT = id(2);
  private static final UUID THIRD_PRODUCT = id(3);

  @Test
  void historyFiltersOrdersAndScalesObservations() {
    PriceProductData product = new PriceProductData("Leche entera", "LACTEO");
    List<PriceInsightObservation> observations =
        List.of(
            observation(
                LINE_2,
                PRODUCT_ID,
                STORE_2,
                "2025-10-03",
                "1.10",
                "1.10",
                "1.1000",
                PriceBaseUnit.L),
            observation(
                LINE_1,
                PRODUCT_ID,
                STORE_1,
                "2025-10-02",
                "1.20",
                "1.80",
                "1.2000",
                PriceBaseUnit.L),
            observation(
                LINE_3,
                PRODUCT_ID,
                STORE_1,
                "2025-10-02",
                "1.25",
                "1.25",
                "1.2500",
                PriceBaseUnit.L),
            observation(
                LINE_4,
                PRODUCT_ID,
                STORE_1,
                "2025-09-30",
                "0.90",
                "0.90",
                "0.9000",
                PriceBaseUnit.L));

    PriceHistoryResult result =
        PriceInsightsCalculator.history(
            PRODUCT_ID,
            product,
            observations,
            LocalDate.of(2025, 10, 1),
            LocalDate.of(2025, 10, 31),
            Map.of(STORE_1, "Mercadona", STORE_2, "Lidl"));

    assertThat(result.productName()).isEqualTo("Leche entera");
    assertThat(result.foodGroup()).isEqualTo("LACTEO");
    assertThat(result.from()).isEqualTo(LocalDate.of(2025, 10, 1));
    assertThat(result.to()).isEqualTo(LocalDate.of(2025, 10, 31));
    assertThat(result.observations())
        .extracting(PriceHistoryResult.Observation::receiptLineId)
        .containsExactly(LINE_2, LINE_1, LINE_3);
    assertThat(result.observations().get(0).storeName()).isEqualTo("Lidl");
    assertThat(result.observations().get(0).normalizedPrice()).isEqualByComparingTo("1.1000");
    assertThat(result.observations().get(0).normalizedPrice().scale()).isEqualTo(4);
    assertThat(result.observations().get(0).unitPrice()).isEqualByComparingTo("1.10");
    assertThat(result.observations().get(0).unitPrice().scale()).isEqualTo(2);

    PriceHistoryResult unclassified =
        PriceInsightsCalculator.history(
            PRODUCT_ID, new PriceProductData("Misterio", null), List.of(), null, null, Map.of());
    assertThat(unclassified.foodGroup()).isEqualTo(PriceGroups.SIN_CLASIFICAR);
    assertThat(unclassified.from()).isNull();
    assertThat(unclassified.to()).isNull();
    assertThat(unclassified.observations()).isEmpty();
  }

  @Test
  void comparisonGroupsByBaseUnitComputesLatestAverageAndCheapest() {
    PriceProductData product = new PriceProductData("Leche entera", "LACTEO");
    List<PriceInsightObservation> observations =
        List.of(
            observation(
                LINE_1,
                PRODUCT_ID,
                STORE_1,
                "2025-10-01",
                "1.20",
                "1.20",
                "1.2000",
                PriceBaseUnit.L),
            observation(
                LINE_2,
                PRODUCT_ID,
                STORE_1,
                "2025-10-03",
                "1.30",
                "1.30",
                "1.3000",
                PriceBaseUnit.L),
            observation(
                LINE_3,
                PRODUCT_ID,
                STORE_2,
                "2025-10-02",
                "1.20",
                "1.20",
                "1.2000",
                PriceBaseUnit.L),
            observation(
                LINE_4,
                PRODUCT_ID,
                STORE_2,
                "2025-10-04",
                "1.10",
                "1.10",
                "1.1000",
                PriceBaseUnit.L),
            observation(
                LINE_5,
                PRODUCT_ID,
                STORE_2,
                "2025-10-04",
                "0.90",
                "0.90",
                "0.9000",
                PriceBaseUnit.L),
            observation(
                LINE_6,
                PRODUCT_ID,
                STORE_3,
                "2025-10-05",
                "1.10",
                "1.10",
                "1.1000",
                PriceBaseUnit.L),
            observation(
                LINE_7,
                PRODUCT_ID,
                STORE_3,
                "2025-10-06",
                "1.00",
                "1.00",
                "1.0000",
                PriceBaseUnit.UNIT));

    PriceComparisonResult result =
        PriceInsightsCalculator.comparison(
            PRODUCT_ID,
            product,
            observations,
            null,
            null,
            Map.of(STORE_1, "Mercadona", STORE_2, "Lidl", STORE_3, "Carrefour"));

    assertThat(result.groups()).hasSize(2);
    assertThat(result.groups().get(0).baseUnit()).isEqualTo(PriceBaseUnit.L);
    PriceComparisonResult.BaseUnitGroup litres = result.groups().get(0);
    assertThat(litres.cheapestNormalizedPrice()).isEqualByComparingTo("1.1000");
    assertThat(litres.stores())
        .extracting(PriceComparisonResult.StorePrice::storeName)
        .containsExactly("Lidl", "Carrefour", "Mercadona");

    PriceComparisonResult.StorePrice lidl = litres.stores().get(0);
    // En empate de fecha en la misma tienda gana el receiptLineId menor (LINE_4 < LINE_5).
    assertThat(lidl.latestNormalizedPrice()).isEqualByComparingTo("1.1000");
    assertThat(lidl.latestObservedOn()).isEqualTo(LocalDate.of(2025, 10, 4));
    assertThat(lidl.averageNormalizedPrice()).isEqualByComparingTo("1.0667");
    assertThat(lidl.averageNormalizedPrice().scale()).isEqualTo(4);
    assertThat(lidl.observationCount()).isEqualTo(3);
    assertThat(lidl.cheapest()).isTrue();

    PriceComparisonResult.StorePrice carrefour = litres.stores().get(1);
    assertThat(carrefour.latestNormalizedPrice()).isEqualByComparingTo("1.1000");
    assertThat(carrefour.cheapest()).isTrue();

    PriceComparisonResult.StorePrice mercadona = litres.stores().get(2);
    assertThat(mercadona.latestNormalizedPrice()).isEqualByComparingTo("1.3000");
    assertThat(mercadona.averageNormalizedPrice()).isEqualByComparingTo("1.2500");
    assertThat(mercadona.cheapest()).isFalse();

    assertThat(result.groups().get(1).baseUnit()).isEqualTo(PriceBaseUnit.UNIT);
    assertThat(result.groups().get(1).cheapestNormalizedPrice()).isEqualByComparingTo("1.0000");
  }

  @Test
  void comparisonWithEmptyObservationsHasNoGroups() {
    PriceComparisonResult result =
        PriceInsightsCalculator.comparison(
            PRODUCT_ID, new PriceProductData("Leche", "LACTEO"), List.of(), null, null, Map.of());

    assertThat(result.groups()).isEmpty();
  }

  @Test
  void spendingSumsConfirmedLineTotalsByStoreAndGroup() {
    YearMonth month = YearMonth.of(2025, 10);
    Map<UUID, PriceProductData> products =
        Map.of(
            PRODUCT_ID, new PriceProductData("Leche", "LACTEO"),
            THIRD_PRODUCT, new PriceProductData("Pan", "CEREAL"));
    Map<UUID, String> storeNames = Map.of(STORE_1, "Mercadona", STORE_2, "Lidl");
    List<PriceInsightObservation> observations =
        List.of(
            observation(
                LINE_1,
                PRODUCT_ID,
                STORE_1,
                "2025-10-02",
                "1.25",
                "2.50",
                "5.0000",
                PriceBaseUnit.KG),
            observation(
                LINE_2,
                OTHER_PRODUCT,
                STORE_2,
                "2025-10-03",
                "4.50",
                "4.50",
                "4.5000",
                PriceBaseUnit.UNIT),
            observation(
                LINE_3,
                PRODUCT_ID,
                STORE_1,
                "2025-10-20",
                "1.00",
                "1.00",
                "1.0000",
                PriceBaseUnit.KG),
            observation(
                LINE_4,
                PRODUCT_ID,
                STORE_1,
                "2025-09-30",
                "9.99",
                "9.99",
                "9.9900",
                PriceBaseUnit.KG),
            observation(
                LINE_5,
                THIRD_PRODUCT,
                STORE_2,
                "2025-10-31",
                "1.50",
                "3.00",
                "3.0000",
                PriceBaseUnit.KG));

    MonthlySpendingResult result =
        PriceInsightsCalculator.spending(month, observations, products, storeNames);

    assertThat(result.month()).isEqualTo(month);
    assertThat(result.from()).isEqualTo(LocalDate.of(2025, 10, 1));
    assertThat(result.to()).isEqualTo(LocalDate.of(2025, 10, 31));
    assertThat(result.total()).isEqualByComparingTo("11.00");
    assertThat(result.total().scale()).isEqualTo(2);
    assertThat(result.lineCount()).isEqualTo(4);

    assertThat(result.byStore())
        .extracting(MonthlySpendingResult.StoreTotal::storeName)
        .containsExactly("Lidl", "Mercadona");
    assertThat(result.byStore().get(0).total()).isEqualByComparingTo("7.50");
    assertThat(result.byStore().get(1).total()).isEqualByComparingTo("3.50");

    assertThat(result.byGroup())
        .extracting(MonthlySpendingResult.GroupTotal::group)
        .containsExactly("CEREAL", "LACTEO", PriceGroups.SIN_CLASIFICAR);
    assertThat(result.byGroup().get(0).total()).isEqualByComparingTo("3.00");
    assertThat(result.byGroup().get(1).total()).isEqualByComparingTo("3.50");
    assertThat(result.byGroup().get(2).total()).isEqualByComparingTo("4.50");
  }

  @Test
  void spendingWithNoLinesReturnsZeroTotalsAndEmptyLists() {
    MonthlySpendingResult result =
        PriceInsightsCalculator.spending(YearMonth.of(2025, 10), List.of(), Map.of(), Map.of());

    assertThat(result.total()).isEqualByComparingTo("0.00");
    assertThat(result.total().scale()).isEqualTo(2);
    assertThat(result.lineCount()).isZero();
    assertThat(result.byStore()).isEmpty();
    assertThat(result.byGroup()).isEmpty();
  }

  private static PriceInsightObservation observation(
      UUID lineId,
      UUID productId,
      UUID storeId,
      String observedOn,
      String unitPrice,
      String totalPrice,
      String normalizedPrice,
      PriceBaseUnit baseUnit) {
    return new PriceInsightObservation(
        lineId,
        productId,
        storeId,
        LocalDate.parse(observedOn),
        new BigDecimal(unitPrice),
        new BigDecimal(totalPrice),
        new BigDecimal(normalizedPrice),
        baseUnit);
  }

  private static UUID id(int suffix) {
    return UUID.fromString(String.format("00000000-0000-4000-8000-%012d", suffix));
  }
}
