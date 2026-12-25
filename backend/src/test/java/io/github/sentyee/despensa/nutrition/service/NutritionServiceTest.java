package io.github.sentyee.despensa.nutrition.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import io.github.sentyee.despensa.catalog.domain.FoodGroups;
import io.github.sentyee.despensa.nutrition.config.NutritionProperties;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

class NutritionServiceTest {

  private static final Instant UPDATED_AT = Instant.parse("2026-01-01T00:00:00Z");

  @Test
  void mapsAllGroupsWithTargetsAndServingEquivalences() {
    NutritionService service = new NutritionService(validProperties());

    var targets = service.getTargets();
    assertThat(targets.version()).isEqualTo("1");
    assertThat(targets.updatedAt()).isEqualTo(UPDATED_AT);
    assertThat(targets.groups()).hasSize(FoodGroups.ALL.size());
    assertThat(targets.groups())
        .extracting("group")
        .containsExactlyInAnyOrderElementsOf(FoodGroups.ALL);
    var fruta =
        targets.groups().stream()
            .filter(group -> group.group().equals(FoodGroups.FRUTA))
            .findFirst();
    assertThat(fruta).isPresent();
    assertThat(fruta.orElseThrow().weeklyTargetRations()).isEqualByComparingTo("14");
    assertThat(fruta.orElseThrow().serving().grams()).isEqualByComparingTo("120");
    assertThat(fruta.orElseThrow().serving().milliliters()).isEqualByComparingTo("120");
    assertThat(fruta.orElseThrow().serving().units()).isEqualByComparingTo("1");
  }

  @Test
  void allowsZeroTargetAndMissingServingFamiliesButRequiresAtLeastOne() {
    List<NutritionProperties.GroupTarget> groups = validGroups();
    groups.set(
        indexOf(groups, FoodGroups.OTROS),
        new NutritionProperties.GroupTarget(
            FoodGroups.OTROS,
            BigDecimal.ZERO,
            new NutritionProperties.Serving(null, BigDecimal.valueOf(100), null)));

    NutritionService service =
        new NutritionService(new NutritionProperties("2", UPDATED_AT, groups));
    var otros =
        service.getTargets().groups().stream()
            .filter(group -> group.group().equals(FoodGroups.OTROS))
            .findFirst();
    assertThat(otros).isPresent();
    assertThat(otros.orElseThrow().weeklyTargetRations()).isEqualByComparingTo("0");
    assertThat(otros.orElseThrow().serving().grams()).isNull();
    assertThat(otros.orElseThrow().serving().units()).isNull();
  }

  @Test
  void rejectsInvalidVersionTimestampOrEmptyGroups() {
    assertThatThrownBy(
            () -> new NutritionService(new NutritionProperties(" ", UPDATED_AT, validGroups())))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("version");
    assertThatThrownBy(
            () -> new NutritionService(new NutritionProperties("1", null, validGroups())))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("updated-at");
    assertThatThrownBy(
            () -> new NutritionService(new NutritionProperties("1", UPDATED_AT, List.of())))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("groups");
    assertThatThrownBy(() -> new NutritionService(new NutritionProperties("1", UPDATED_AT, null)))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("groups");
  }

  @Test
  void rejectsUnknownDuplicateAndMissingGroups() {
    List<NutritionProperties.GroupTarget> unknown = validGroups();
    unknown.set(0, new NutritionProperties.GroupTarget("DULCES", BigDecimal.ONE, validServing()));
    assertThatThrownBy(
            () -> new NutritionService(new NutritionProperties("1", UPDATED_AT, unknown)))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("desconocido");

    List<NutritionProperties.GroupTarget> duplicate = validGroups();
    int otherIndex = 0;
    while (duplicate.get(otherIndex).group().equals(FoodGroups.FRUTA)) {
      otherIndex++;
    }
    duplicate.set(
        otherIndex,
        new NutritionProperties.GroupTarget(FoodGroups.FRUTA, BigDecimal.ONE, validServing()));
    assertThatThrownBy(
            () -> new NutritionService(new NutritionProperties("1", UPDATED_AT, duplicate)))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("duplicado");

    List<NutritionProperties.GroupTarget> missing = validGroups();
    missing.remove(indexOf(missing, FoodGroups.FRUTA));
    assertThatThrownBy(
            () -> new NutritionService(new NutritionProperties("1", UPDATED_AT, missing)))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("FRUTA");
  }

  @Test
  void rejectsNegativeTargetsAndInvalidServings() {
    List<NutritionProperties.GroupTarget> negative = validGroups();
    negative.set(
        0,
        new NutritionProperties.GroupTarget(
            FoodGroups.FRUTA, BigDecimal.valueOf(-1), validServing()));
    assertThatThrownBy(
            () -> new NutritionService(new NutritionProperties("1", UPDATED_AT, negative)))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("weekly-target-rations");

    List<NutritionProperties.GroupTarget> zeroServing = validGroups();
    zeroServing.set(
        0,
        new NutritionProperties.GroupTarget(
            FoodGroups.FRUTA,
            BigDecimal.ONE,
            new NutritionProperties.Serving(BigDecimal.ZERO, null, null)));
    assertThatThrownBy(
            () -> new NutritionService(new NutritionProperties("1", UPDATED_AT, zeroServing)))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("serving.grams");

    List<NutritionProperties.GroupTarget> emptyServing = validGroups();
    emptyServing.set(
        0,
        new NutritionProperties.GroupTarget(
            FoodGroups.FRUTA, BigDecimal.ONE, new NutritionProperties.Serving(null, null, null)));
    assertThatThrownBy(
            () -> new NutritionService(new NutritionProperties("1", UPDATED_AT, emptyServing)))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("al menos una unidad");

    List<NutritionProperties.GroupTarget> nullServing = validGroups();
    nullServing.set(0, new NutritionProperties.GroupTarget(FoodGroups.FRUTA, BigDecimal.ONE, null));
    assertThatThrownBy(
            () -> new NutritionService(new NutritionProperties("1", UPDATED_AT, nullServing)))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("serving");

    List<NutritionProperties.GroupTarget> nullEntry = validGroups();
    nullEntry.add(null);
    assertThatThrownBy(
            () -> new NutritionService(new NutritionProperties("1", UPDATED_AT, nullEntry)))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("nulas");
  }

  private static NutritionProperties validProperties() {
    return new NutritionProperties("1", UPDATED_AT, validGroups());
  }

  private static List<NutritionProperties.GroupTarget> validGroups() {
    List<NutritionProperties.GroupTarget> groups = new ArrayList<>();
    for (String group : FoodGroups.ALL) {
      groups.add(
          new NutritionProperties.GroupTarget(group, BigDecimal.valueOf(14), validServing()));
    }
    return groups;
  }

  private static NutritionProperties.Serving validServing() {
    return new NutritionProperties.Serving(
        BigDecimal.valueOf(120), BigDecimal.valueOf(120), BigDecimal.ONE);
  }

  private static int indexOf(List<NutritionProperties.GroupTarget> groups, String group) {
    for (int i = 0; i < groups.size(); i++) {
      if (groups.get(i).group().equals(group)) {
        return i;
      }
    }
    throw new IllegalArgumentException("No existe el grupo " + group);
  }
}
