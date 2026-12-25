package io.github.sentyee.despensa.prices.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import io.github.sentyee.despensa.inventory.domain.Unit;
import java.math.BigDecimal;
import org.junit.jupiter.api.Test;

class PriceNormalizerTest {

  @Test
  void normalizesUnitLinesAsUnit() {
    PriceNormalization result =
        PriceNormalizer.normalize(new BigDecimal("3"), Unit.UNIT, new BigDecimal("2.76"));

    assertThat(result.baseUnit()).isEqualTo(PriceBaseUnit.UNIT);
    assertThat(result.normalizedPrice()).isEqualByComparingTo("0.9200");
    assertThat(result.normalizedPrice().scale()).isEqualTo(4);
  }

  @Test
  void normalizesKilogramsAndGramsToKilogram() {
    PriceNormalization kg =
        PriceNormalizer.normalize(new BigDecimal("0.647"), Unit.KG, new BigDecimal("5.62"));
    assertThat(kg.baseUnit()).isEqualTo(PriceBaseUnit.KG);
    assertThat(kg.normalizedPrice()).isEqualByComparingTo("8.6862");

    PriceNormalization grams =
        PriceNormalizer.normalize(new BigDecimal("500"), Unit.G, new BigDecimal("2.50"));
    assertThat(grams.baseUnit()).isEqualTo(PriceBaseUnit.KG);
    assertThat(grams.normalizedPrice()).isEqualByComparingTo("5.0000");
  }

  @Test
  void normalizesLitresAndMillilitresToLitre() {
    PriceNormalization litres =
        PriceNormalizer.normalize(new BigDecimal("1.5"), Unit.L, new BigDecimal("1.80"));
    assertThat(litres.baseUnit()).isEqualTo(PriceBaseUnit.L);
    assertThat(litres.normalizedPrice()).isEqualByComparingTo("1.2000");

    PriceNormalization millilitres =
        PriceNormalizer.normalize(new BigDecimal("750"), Unit.ML, new BigDecimal("1.50"));
    assertThat(millilitres.baseUnit()).isEqualTo(PriceBaseUnit.L);
    assertThat(millilitres.normalizedPrice()).isEqualByComparingTo("2.0000");
  }

  @Test
  void roundsHalfUpToFourDecimals() {
    PriceNormalization result =
        PriceNormalizer.normalize(new BigDecimal("6"), Unit.UNIT, new BigDecimal("1.00"));
    assertThat(result.normalizedPrice()).isEqualByComparingTo("0.1667");

    PriceNormalization halfUp =
        PriceNormalizer.normalize(new BigDecimal("8"), Unit.UNIT, new BigDecimal("0.0004"));
    assertThat(halfUp.normalizedPrice()).isEqualByComparingTo("0.0001");
  }

  @Test
  void rejectsInvalidInputs() {
    assertThatThrownBy(() -> PriceNormalizer.normalize(BigDecimal.ZERO, Unit.UNIT, BigDecimal.ONE))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(
            () -> PriceNormalizer.normalize(BigDecimal.ONE, Unit.KG, new BigDecimal("-1")))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> PriceNormalizer.normalize(BigDecimal.ONE, null, BigDecimal.ONE))
        .isInstanceOf(IllegalArgumentException.class);
  }
}
