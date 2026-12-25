package io.github.sentyee.despensa.receipts.service.parser;

import java.util.List;
import java.util.Locale;
import org.springframework.stereotype.Component;

/** Parser específico de Lidl (ticket con líneas de continuación de cantidad/peso). */
@Component
public class LidlReceiptParser extends AbstractReceiptParser {

  @Override
  public String key() {
    return "LIDL";
  }

  @Override
  public boolean supports(String uppercaseText) {
    return uppercaseText != null && uppercaseText.toUpperCase(Locale.ROOT).contains("LIDL");
  }

  @Override
  protected String storeName(List<String> normalizedLines) {
    return "Lidl";
  }
}
