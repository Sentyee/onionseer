package io.github.sentyee.despensa.receipts.service.parser;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.sentyee.despensa.inventory.domain.Unit;
import io.github.sentyee.despensa.receipts.service.ReceiptParserSelector;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;

class CarrefourReceiptParserTest {

  private final CarrefourReceiptParser parser = new CarrefourReceiptParser();

  @Test
  void parsesCarrefourFixtureWithQuantityContinuationAndSkipsClubFooter() throws Exception {
    ParsedReceipt parsed =
        parser.parse(MercadonaReceiptParserTest.fixture("carrefour-2026-12-02.txt"));

    assertThat(parsed.parserKey()).isEqualTo("CARREFOUR");
    assertThat(parsed.storeName()).isEqualTo("Carrefour");
    assertThat(parsed.purchasedAt()).isEqualTo(LocalDate.of(2026, 12, 2));
    assertThat(parsed.total()).isEqualByComparingTo("8.93");
    assertThat(parsed.lines()).hasSize(2);

    assertThat(parsed.lines().get(0).parsedName()).isEqualTo("SALMON AHUMADO 200 G");
    assertThat(parsed.lines().get(0).quantity()).isEqualByComparingTo("1");
    assertThat(parsed.lines().get(0).unit()).isEqualTo(Unit.UNIT);
    assertThat(parsed.lines().get(0).unitPrice()).isNull();
    assertThat(parsed.lines().get(0).totalPrice()).isEqualByComparingTo("6.89");

    assertThat(parsed.lines().get(1).parsedName()).isEqualTo("PANECILLO GRAN RESER");
    assertThat(parsed.lines().get(1).quantity()).isEqualByComparingTo("2");
    assertThat(parsed.lines().get(1).unit()).isEqualTo(Unit.UNIT);
    assertThat(parsed.lines().get(1).unitPrice()).isEqualByComparingTo("0.32");
    assertThat(parsed.lines().get(1).totalPrice()).isEqualByComparingTo("0.64");
    assertThat(parsed.lines()).noneMatch(line -> line.parsedName().contains("JABON"));
  }

  @Test
  void skipsNonFoodProductsButKeepsSimilarFoodNames() {
    ParsedReceipt parsed =
        parser.parse(
            """
            CARREFOUR
            02/12/2026
            JABON MANOS MIEL 1,40
            JAMON SERRANO 2,50
            DETERGENTE ROPA 3,00
            PAPEL HIGIENICO 2,00
            PAN DE MOLDE 1,20
            TOTAL 10,10
            """);

    assertThat(parsed.parserKey()).isEqualTo("CARREFOUR");
    assertThat(parsed.total()).isEqualByComparingTo("10.10");
    assertThat(parsed.lines())
        .extracting(ParsedReceiptLine::parsedName)
        .containsExactly("JAMON SERRANO", "PAN DE MOLDE");
  }

  @Test
  void selectorChoosesCarrefourParser() throws Exception {
    ReceiptParserSelector selector =
        new ReceiptParserSelector(
            List.of(
                new CarrefourReceiptParser(),
                new MercadonaReceiptParser(),
                new LidlReceiptParser(),
                new GenericReceiptParser()));

    ParsedReceipt parsed =
        selector.parse(MercadonaReceiptParserTest.fixture("carrefour-2026-12-02.txt"));

    assertThat(parsed.parserKey()).isEqualTo("CARREFOUR");
    assertThat(parsed.storeName()).isEqualTo("Carrefour");
  }
}
