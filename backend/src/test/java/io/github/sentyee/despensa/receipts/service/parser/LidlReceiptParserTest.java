package io.github.sentyee.despensa.receipts.service.parser;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.sentyee.despensa.inventory.domain.Unit;
import java.math.BigDecimal;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;

class LidlReceiptParserTest {

  private final LidlReceiptParser parser = new LidlReceiptParser();

  @Test
  void parsesAnonymizedLidlFixtureWithQuantityAndWeightContinuations() throws Exception {
    ParsedReceipt parsed = parser.parse(MercadonaReceiptParserTest.fixture("lidl-2026-12-22.txt"));

    assertThat(parsed.parserKey()).isEqualTo("LIDL");
    assertThat(parsed.storeName()).isEqualTo("Lidl");
    assertThat(parsed.purchasedAt()).isEqualTo(LocalDate.of(2026, 12, 22));
    assertThat(parsed.total()).isEqualByComparingTo("31.76");
    assertThat(parsed.lines()).hasSize(13);

    ParsedReceiptLine milk = parsed.lines().get(0);
    assertThat(milk.parsedName()).isEqualTo("LECHE ENTERA 1L");
    assertThat(milk.quantity()).isEqualByComparingTo("1");
    assertThat(milk.unit()).isEqualTo(Unit.UNIT);
    assertThat(milk.unitPrice()).isNull();
    assertThat(milk.totalPrice()).isEqualByComparingTo("1.15");

    ParsedReceiptLine bread = parsed.lines().get(1);
    assertThat(bread.parsedName()).isEqualTo("PAN DE MOLDE");
    assertThat(bread.quantity()).isEqualByComparingTo("2");
    assertThat(bread.unit()).isEqualTo(Unit.UNIT);
    assertThat(bread.unitPrice()).isEqualByComparingTo("1.49");
    assertThat(bread.totalPrice()).isEqualByComparingTo("2.98");

    ParsedReceiptLine chicken = parsed.lines().get(3);
    assertThat(chicken.parsedName()).isEqualTo("PECHUGA DE POLLO");
    assertThat(chicken.quantity()).isEqualByComparingTo("0.647");
    assertThat(chicken.unit()).isEqualTo(Unit.KG);
    assertThat(chicken.unitPrice()).isEqualByComparingTo("8.69");
    assertThat(chicken.totalPrice()).isEqualByComparingTo("5.62");

    assertThat(parsed.lines())
        .noneMatch(
            line ->
                line.parsedName().contains("TOTAL")
                    || line.parsedName().contains("CAMBIO")
                    || line.parsedName().contains("ENTREGA")
                    || line.parsedName().contains("IGIC"));
  }

  @Test
  void handlesPendingNameLineFollowedByWeightContinuation() {
    String text =
        """
        LIDL SUPERMERCADOS S.A.U
        22/12/2026
        CARNE PICADA
        0,500 kg x 10,00 EUR/kg
        TOTAL 5,00 EUR
        """;
    ParsedReceipt parsed = parser.parse(text);
    assertThat(parsed.lines()).hasSize(1);
    ParsedReceiptLine line = parsed.lines().get(0);
    assertThat(line.parsedName()).isEqualTo("CARNE PICADA");
    assertThat(line.quantity()).isEqualByComparingTo("0.5");
    assertThat(line.unit()).isEqualTo(Unit.KG);
    assertThat(line.unitPrice()).isEqualByComparingTo("10.00");
    assertThat(line.totalPrice()).isEqualByComparingTo("5.00");
  }

  @Test
  void computesTotalWhenContinuationHasNoPrintedTotal() {
    String text =
        """
        LIDL
        PRODUCTO
        1,49 x 2
        TOTAL 2,98
        """;
    ParsedReceipt parsed = parser.parse(text);
    assertThat(parsed.lines()).hasSize(1);
    ParsedReceiptLine line = parsed.lines().get(0);
    assertThat(line.parsedName()).isEqualTo("PRODUCTO");
    assertThat(line.quantity()).isEqualByComparingTo("2");
    assertThat(line.unitPrice()).isEqualByComparingTo("1.49");
    assertThat(line.totalPrice()).isEqualByComparingTo("2.98");
    assertThat(line.totalPrice()).isEqualByComparingTo(new BigDecimal("2.98"));
  }
}
