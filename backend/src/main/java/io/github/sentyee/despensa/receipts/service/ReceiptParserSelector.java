package io.github.sentyee.despensa.receipts.service;

import io.github.sentyee.despensa.receipts.service.parser.ParsedReceipt;
import io.github.sentyee.despensa.receipts.service.parser.ReceiptParser;
import java.util.List;
import java.util.Locale;
import org.springframework.stereotype.Component;

/**
 * Elige el parser por la firma del texto OCR (cabecera de cadena) y usa el genérico como respaldo.
 */
@Component
public class ReceiptParserSelector {

  private final List<ReceiptParser> specificParsers;
  private final ReceiptParser fallback;

  public ReceiptParserSelector(List<ReceiptParser> parsers) {
    this.specificParsers =
        parsers.stream().filter(parser -> !"GENERIC".equals(parser.key())).toList();
    this.fallback =
        parsers.stream()
            .filter(parser -> "GENERIC".equals(parser.key()))
            .findFirst()
            .orElseThrow(
                () -> new IllegalStateException("GenericReceiptParser is required as fallback"));
  }

  public ParsedReceipt parse(String rawText) {
    String uppercase = rawText == null ? "" : rawText.toUpperCase(Locale.ROOT);
    ReceiptParser parser =
        specificParsers.stream()
            .filter(candidate -> candidate.supports(uppercase))
            .findFirst()
            .orElse(fallback);
    return parser.parse(rawText);
  }

  public String parserKey(String rawText) {
    return parse(rawText).parserKey();
  }
}
