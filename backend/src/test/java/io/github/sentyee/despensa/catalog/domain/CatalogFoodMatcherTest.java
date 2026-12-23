package io.github.sentyee.despensa.catalog.domain;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class CatalogFoodMatcherTest {

  private static final CatalogFoodRef LECHE =
      new CatalogFoodRef(
          UUID.fromString("00000000-0000-4000-8000-000000000133"), "Leche", "Milk", "LACTEO");
  private static final CatalogFoodRef LECHE_ENTERA =
      new CatalogFoodRef(
          UUID.fromString("00000000-0000-4000-8000-000000000136"),
          "Leche entera",
          "Whole milk",
          "LACTEO");
  private static final CatalogFoodRef YOGUR_NATURAL =
      new CatalogFoodRef(
          UUID.fromString("00000000-0000-4000-8000-000000000139"),
          "Yogur natural",
          "Plain yogurt",
          "LACTEO");
  private static final CatalogFoodRef PASTA =
      new CatalogFoodRef(
          UUID.fromString("00000000-0000-4000-8000-000000000096"), "Pasta", "Pasta", "CEREAL");
  private static final CatalogFoodRef BEBIDA_AVENA =
      new CatalogFoodRef(
          UUID.fromString("00000000-0000-4000-8000-000000000199"),
          "Bebida vegetal de avena",
          "Oat drink",
          "OTROS");

  private static final List<CatalogFoodRef> FOODS =
      List.of(LECHE, LECHE_ENTERA, YOGUR_NATURAL, PASTA, BEBIDA_AVENA);

  @Test
  void matchesProductNameByContainedFoodTokensAndPrefersMostSpecific() {
    assertThat(CatalogFoodMatcher.matchByName(FOODS, "Yogur natural Danone", "LACTEO"))
        .contains(YOGUR_NATURAL);
    assertThat(CatalogFoodMatcher.matchByName(FOODS, "Leche entera Pascual", "LACTEO"))
        .contains(LECHE_ENTERA);
    assertThat(CatalogFoodMatcher.matchByName(FOODS, "Pasta Gallo espagueti", "CEREAL"))
        .contains(PASTA);
    assertThat(CatalogFoodMatcher.matchByName(FOODS, "Yogur griego Danone", "LACTEO")).isEmpty();
  }

  @Test
  void respectsRequiredGroupAndNormalizesAccents() {
    assertThat(CatalogFoodMatcher.matchByName(FOODS, "Leche de avena", "OTROS")).isEmpty();
    assertThat(CatalogFoodMatcher.matchByName(FOODS, "Bebida vegetal de avena", "LACTEO"))
        .isEmpty();
    assertThat(CatalogFoodMatcher.matchByName(FOODS, "Yogur natural", null))
        .contains(YOGUR_NATURAL);
    assertThat(CatalogFoodMatcher.matchByName(FOODS, "Bebida vegetal de avena", null))
        .contains(BEBIDA_AVENA);
  }

  @Test
  void returnsEmptyOnTieOrBlankInput() {
    CatalogFoodRef duplicateA =
        new CatalogFoodRef(
            UUID.fromString("00000000-0000-4000-8000-000000000901"), "Leche", "Milk", "LACTEO");
    CatalogFoodRef duplicateB =
        new CatalogFoodRef(
            UUID.fromString("00000000-0000-4000-8000-000000000902"), "Leche", "Milk", "LACTEO");
    assertThat(CatalogFoodMatcher.matchByName(List.of(duplicateA, duplicateB), "Leche", null))
        .isEmpty();
    assertThat(CatalogFoodMatcher.matchByName(FOODS, "  ", null)).isEmpty();
    assertThat(CatalogFoodMatcher.matchByName(List.of(), "Leche", null)).isEmpty();
  }

  @Test
  void findsExactFoodNameForCategoryDefault() {
    assertThat(CatalogFoodMatcher.findByExactName(FOODS, "Yogur natural", "LACTEO"))
        .contains(YOGUR_NATURAL);
    assertThat(CatalogFoodMatcher.findByExactName(FOODS, "plain yogurt", null))
        .contains(YOGUR_NATURAL);
    assertThat(CatalogFoodMatcher.findByExactName(FOODS, "Leche", "CEREAL")).isEmpty();
    assertThat(CatalogFoodMatcher.findByExactName(FOODS, null, null)).isEmpty();
  }
}
