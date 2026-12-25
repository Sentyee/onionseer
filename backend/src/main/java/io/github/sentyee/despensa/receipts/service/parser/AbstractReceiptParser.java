package io.github.sentyee.despensa.receipts.service.parser;

import java.util.ArrayList;
import java.util.List;

/** Base común de los parsers: normaliza líneas, detecta fecha/total y extrae productos. */
abstract class AbstractReceiptParser implements ReceiptParser {

  @Override
  public ParsedReceipt parse(String rawText) {
    List<String> normalizedLines = ReceiptTextSupport.normalizeLines(rawText);
    List<ParsedReceiptLine> parsedLines = new ArrayList<>();
    for (int i = 0; i < normalizedLines.size(); i++) {
      String line = normalizedLines.get(i);
      if (ReceiptTextSupport.isIgnoredMetadata(line)) {
        continue;
      }
      ReceiptTextSupport.Continuation continuation = ReceiptTextSupport.parseContinuationLine(line);
      if (continuation != null) {
        if (!parsedLines.isEmpty()) {
          ParsedReceiptLine previous = parsedLines.get(parsedLines.size() - 1);
          ParsedReceiptLine updated = ReceiptTextSupport.applyContinuation(previous, continuation);
          if (updated != null) {
            parsedLines.set(parsedLines.size() - 1, updated);
          }
        }
        continue;
      }
      ReceiptTextSupport.TrailingAmounts trailing = ReceiptTextSupport.extractTrailingAmounts(line);
      if (trailing.amounts().isEmpty()) {
        // Algunos tickets imprimen solo el nombre del producto y la cantidad/precio en la
        // línea siguiente (p. ej. peso). Si la siguiente es una continuación, se combinan.
        if (!trailing.hasNegative() && i + 1 < normalizedLines.size()) {
          ReceiptTextSupport.Continuation next =
              ReceiptTextSupport.parseContinuationLine(normalizedLines.get(i + 1));
          if (next != null) {
            ParsedReceiptLine built = ReceiptTextSupport.buildLineFromPendingName(line, next);
            if (built != null) {
              parsedLines.add(built);
            }
            i++;
          }
        }
        continue;
      }
      if (trailing.hasNegative()) {
        continue;
      }
      ParsedReceiptLine product = ReceiptTextSupport.parseProductLine(line, trailing);
      if (product != null) {
        parsedLines.add(product);
      }
    }
    return new ParsedReceipt(
        key(),
        storeName(normalizedLines),
        ReceiptTextSupport.findDate(normalizedLines),
        ReceiptTextSupport.findTotal(normalizedLines),
        List.copyOf(parsedLines));
  }

  protected abstract String storeName(List<String> normalizedLines);
}
