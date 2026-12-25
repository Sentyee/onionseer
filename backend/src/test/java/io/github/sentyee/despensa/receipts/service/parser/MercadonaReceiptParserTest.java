package io.github.sentyee.despensa.receipts.service.parser;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.sentyee.despensa.inventory.domain.Unit;
import java.io.IOException;
import java.io.InputStream;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;

class MercadonaReceiptParserTest {

  private final MercadonaReceiptParser parser = new MercadonaReceiptParser();

  @Test
  void parsesAnonymizedMercadonaFixtureWithOptionalUnitPriceAndSkipsZeroLines() throws Exception {
    ParsedReceipt parsed = parser.parse(fixture("mercadona-2025-10-07.txt"));

    assertThat(parsed.parserKey()).isEqualTo("MERCADONA");
    assertThat(parsed.storeName()).isEqualTo("Mercadona");
    assertThat(parsed.purchasedAt()).isEqualTo(LocalDate.of(2025, 10, 7));
    assertThat(parsed.total()).isEqualByComparingTo("19.41");
    assertThat(parsed.lines()).hasSize(5);

    assertLine(parsed.lines().get(0), "S. NEVADA GARRAFA 8L", "3", Unit.UNIT, "0.92", "2.76");
    assertLine(parsed.lines().get(1), "DELICIAS MAR", "1", Unit.UNIT, null, "1.80");
    assertLine(parsed.lines().get(2), "HUEVOS FRESCOS", "24", Unit.UNIT, null, "5.75");
    assertLine(parsed.lines().get(3), "PATATA 5 KG", "1", Unit.UNIT, null, "6.15");
    assertLine(parsed.lines().get(4), "CEBOLLA 2 KG", "1", Unit.UNIT, null, "2.95");
    assertThat(parsed.lines()).noneMatch(line -> line.parsedName().contains("PARKING"));
  }

  @Test
  void skipsZeroQuantityOrZeroTotalLines() {
    String text =
        """
        MERCADONA, S.A.
        07/10/2025
        0 PRODUCTO CERO 1,00
        1 PARKING 0,00
        1 PRODUCTO VALIDO 2,00
        TOTAL 2,00
        """;
    ParsedReceipt parsed = parser.parse(text);
    assertThat(parsed.lines()).hasSize(1);
    assertThat(parsed.lines().get(0).parsedName()).isEqualTo("PRODUCTO VALIDO");
  }

  @Test
  void acceptsOptionalTaxCodeLetterAfterEachAmount() {
    String text =
        """
        MERCADONA, S.A.
        07/10/2025
        2 PRODUCTO GRANDE 1,25 A 2,50 A
        TOTAL 2,50 A
        """;
    ParsedReceipt parsed = parser.parse(text);
    assertThat(parsed.total()).isEqualByComparingTo("2.50");
    assertThat(parsed.lines()).hasSize(1);
    assertThat(parsed.lines().get(0).parsedName()).isEqualTo("PRODUCTO GRANDE");
    assertThat(parsed.lines().get(0).quantity()).isEqualByComparingTo("2");
    assertThat(parsed.lines().get(0).unitPrice()).isEqualByComparingTo("1.25");
    assertThat(parsed.lines().get(0).totalPrice()).isEqualByComparingTo("2.50");
  }

  @Test
  void signatureDetectionIsCaseInsensitiveAndRequiresMercadona() {
    assertThat(parser.supports("MERCADONA, S.A.\nFACTURA")).isTrue();
    assertThat(parser.supports("mercadona")).isTrue();
    assertThat(parser.supports("LIDL SUPERMERCADOS")).isFalse();
  }

  private void assertLine(
      ParsedReceiptLine line,
      String name,
      String quantity,
      Unit unit,
      String unitPrice,
      String totalPrice) {
    assertThat(line.parsedName()).isEqualTo(name);
    assertThat(line.quantity()).isEqualByComparingTo(new BigDecimal(quantity));
    assertThat(line.unit()).isEqualTo(unit);
    if (unitPrice == null) {
      assertThat(line.unitPrice()).isNull();
    } else {
      assertThat(line.unitPrice()).isEqualByComparingTo(new BigDecimal(unitPrice));
    }
    assertThat(line.totalPrice()).isEqualByComparingTo(new BigDecimal(totalPrice));
  }

  static String fixture(String name) throws IOException {
    try (InputStream in =
        MercadonaReceiptParserTest.class.getResourceAsStream("/receipts/" + name)) {
      if (in == null) {
        throw new IOException("Missing fixture: " + name);
      }
      return new String(in.readAllBytes(), StandardCharsets.UTF_8);
    }
  }
}
