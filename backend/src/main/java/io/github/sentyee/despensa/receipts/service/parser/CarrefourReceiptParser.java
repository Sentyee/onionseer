package io.github.sentyee.despensa.receipts.service.parser;

import java.util.List;
import java.util.Locale;
import org.springframework.stereotype.Component;

/**
 * Parser específico de Carrefour (ticket con importe en la misma línea del producto y
 * continuaciones de cantidad como {@code 2 x ( 0,32 ) 0,64}).
 */
@Component
public class CarrefourReceiptParser extends AbstractReceiptParser {

  @Override
  public String key() {
    return "CARREFOUR";
  }

  @Override
  public boolean supports(String uppercaseText) {
    return uppercaseText != null && uppercaseText.toUpperCase(Locale.ROOT).contains("CARREFOUR");
  }

  @Override
  protected String storeName(List<String> normalizedLines) {
    return "Carrefour";
  }
}
