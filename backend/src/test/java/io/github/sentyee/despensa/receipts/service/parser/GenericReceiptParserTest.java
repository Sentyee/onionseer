package io.github.sentyee.despensa.receipts.service.parser;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.sentyee.despensa.inventory.domain.Unit;
import io.github.sentyee.despensa.receipts.service.ReceiptParserSelector;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;

class GenericReceiptParserTest {

  private final GenericReceiptParser generic = new GenericReceiptParser();

  @Test
  void parsesGenericCarrefourFixtureSkippingTaxesPaymentsAndNegativeDiscounts() throws Exception {
    ParsedReceipt parsed =
        generic.parse(MercadonaReceiptParserTest.fixture("generic-carrefour-2024-10-05.txt"));

    assertThat(parsed.parserKey()).isEqualTo("GENERIC");
    assertThat(parsed.storeName()).isEqualTo("Carrefour");
    assertThat(parsed.purchasedAt()).isEqualTo(LocalDate.of(2024, 10, 5));
    assertThat(parsed.total()).isEqualByComparingTo("34.57");
    assertThat(parsed.lines()).hasSize(2);
    assertThat(parsed.lines().get(0).parsedName()).isEqualTo("LECHE ENTERA 6 X 1 L");
    assertThat(parsed.lines().get(0).quantity()).isEqualByComparingTo("1");
    assertThat(parsed.lines().get(0).unit()).isEqualTo(Unit.UNIT);
    assertThat(parsed.lines().get(0).totalPrice()).isEqualByComparingTo("6.60");
    assertThat(parsed.lines().get(1).parsedName()).isEqualTo("PAN DE MOLDE");
    assertThat(parsed.lines().get(1).totalPrice()).isEqualByComparingTo("1.80");
  }

  @Test
  void selectorChoosesChainParserAndFallsBackToGeneric() throws Exception {
    ReceiptParserSelector selector =
        new ReceiptParserSelector(
            List.of(
                new MercadonaReceiptParser(), new LidlReceiptParser(), new GenericReceiptParser()));

    assertThat(
            selector
                .parse(MercadonaReceiptParserTest.fixture("mercadona-2025-10-07.txt"))
                .parserKey())
        .isEqualTo("MERCADONA");
    assertThat(
            selector.parse(MercadonaReceiptParserTest.fixture("lidl-2026-12-22.txt")).parserKey())
        .isEqualTo("LIDL");
    ParsedReceipt spar =
        selector.parse(
            """
            SPAR
            01/02/2025
            PAN 1,20
            TOTAL 1,20
            """);
    assertThat(spar.parserKey()).isEqualTo("GENERIC");
    assertThat(spar.storeName()).isEqualTo("Spar");
    assertThat(spar.lines()).hasSize(1);
  }
}
