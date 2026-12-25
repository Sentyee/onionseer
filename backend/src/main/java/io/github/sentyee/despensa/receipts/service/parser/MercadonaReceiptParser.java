package io.github.sentyee.despensa.receipts.service.parser;

import java.util.List;
import java.util.Locale;
import org.springframework.stereotype.Component;

/** Parser específico de Mercadona (factura simplificada). */
@Component
public class MercadonaReceiptParser extends AbstractReceiptParser {

  @Override
  public String key() {
    return "MERCADONA";
  }

  @Override
  public boolean supports(String uppercaseText) {
    return uppercaseText != null && uppercaseText.toUpperCase(Locale.ROOT).contains("MERCADONA");
  }

  @Override
  protected String storeName(List<String> normalizedLines) {
    return "Mercadona";
  }
}
