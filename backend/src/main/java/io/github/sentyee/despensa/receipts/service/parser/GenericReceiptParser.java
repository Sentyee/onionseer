package io.github.sentyee.despensa.receipts.service.parser;

import java.util.List;
import org.springframework.stereotype.Component;

/**
 * Parser genérico de respaldo (Carrefour, Spar u otras cadenas sin parser propio todavía). Detecta
 * tienda si la cabecera es conocida, fecha, total y líneas con importe positivo; la revisión
 * obligatoria permite corregir lo que falte.
 */
@Component
public class GenericReceiptParser extends AbstractReceiptParser {

  @Override
  public String key() {
    return "GENERIC";
  }

  @Override
  public boolean supports(String uppercaseText) {
    return false;
  }

  @Override
  protected String storeName(List<String> normalizedLines) {
    return ReceiptTextSupport.detectStoreName(normalizedLines);
  }
}
