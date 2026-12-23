package io.github.sentyee.despensa.catalog.domain;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;

class OffCategoryMapperTest {

  @Test
  void mapsCommonOpenFoodFactsCategoriesToFoodGroupAndConcreteFood() {
    assertThat(OffCategoryMapper.match(List.of("en:dairies", "en:yogurts")))
        .get()
        .satisfies(
            match -> {
              assertThat(match.foodGroup()).isEqualTo("LACTEO");
              assertThat(match.catalogFoodName()).isNull();
            });

    assertThat(OffCategoryMapper.match(List.of("en:plain-yogurts")))
        .get()
        .satisfies(
            match -> {
              assertThat(match.foodGroup()).isEqualTo("LACTEO");
              assertThat(match.catalogFoodName()).isEqualTo("Yogur natural");
            });

    assertThat(OffCategoryMapper.match(List.of("en:milks")))
        .get()
        .satisfies(
            match -> {
              assertThat(match.foodGroup()).isEqualTo("LACTEO");
              assertThat(match.catalogFoodName()).isEqualTo("Leche");
            });

    assertThat(OffCategoryMapper.match(List.of("en:semi-skimmed-milks")))
        .get()
        .satisfies(
            match -> {
              assertThat(match.foodGroup()).isEqualTo("LACTEO");
              assertThat(match.catalogFoodName()).isEqualTo("Leche semidesnatada");
            });

    assertThat(OffCategoryMapper.match(List.of("en:pastas")))
        .get()
        .satisfies(
            match -> {
              assertThat(match.foodGroup()).isEqualTo("CEREAL");
              assertThat(match.catalogFoodName()).isEqualTo("Pasta");
            });

    assertThat(OffCategoryMapper.match(List.of("en:canned-tunas")))
        .get()
        .satisfies(
            match -> {
              assertThat(match.foodGroup()).isEqualTo("PROTEINA");
              assertThat(match.catalogFoodName()).isEqualTo("Atún en lata");
            });

    assertThat(OffCategoryMapper.match(List.of("en:olive-oils")))
        .get()
        .satisfies(
            match -> {
              assertThat(match.foodGroup()).isEqualTo("GRASA");
              assertThat(match.catalogFoodName()).isEqualTo("Aceite de oliva");
            });
  }

  @Test
  void plantBasedMilksAreNotDairyEvenIfGenericMilkTagIsPresent() {
    assertThat(OffCategoryMapper.match(List.of("en:plant-based-milks", "en:milks")))
        .get()
        .satisfies(
            match -> {
              assertThat(match.foodGroup()).isEqualTo("OTROS");
              assertThat(match.catalogFoodName()).isNull();
            });

    assertThat(OffCategoryMapper.match(List.of("en:oat-milks")))
        .get()
        .satisfies(
            match -> {
              assertThat(match.foodGroup()).isEqualTo("OTROS");
              assertThat(match.catalogFoodName()).isEqualTo("Bebida vegetal de avena");
            });
  }

  @Test
  void returnsEmptyWhenNoRuleMatchesOrTagsAreMissing() {
    assertThat(OffCategoryMapper.match(null)).isEmpty();
    assertThat(OffCategoryMapper.match(List.of())).isEmpty();
    assertThat(OffCategoryMapper.match(List.of("en:unknown-tag", "fr:autre-inconnu"))).isEmpty();
    assertThat(OffCategoryMapper.match(java.util.Arrays.asList(null, "  "))).isEmpty();
  }

  @Test
  void matchesHyphenatedCategoriesWithoutConfusingPrefixes() {
    assertThat(OffCategoryMapper.match(List.of("en:flavoured-yogurts")))
        .get()
        .extracting(OffCategoryMapper.Match::foodGroup)
        .isEqualTo("LACTEO");
    assertThat(OffCategoryMapper.match(List.of("en:peanut-butters")))
        .get()
        .satisfies(
            match -> {
              assertThat(match.foodGroup()).isEqualTo("GRASA");
              assertThat(match.catalogFoodName()).isEqualTo("Crema de cacahuete");
            });
  }
}
