package io.github.sentyee.despensa.receipts.service.parser;

/**
 * Parser determinista del texto OCR de un ticket. La selección concreta la hace {@link
 * ReceiptParserSelector} por la firma de la cabecera; el genérico siempre es el respaldo.
 */
public interface ReceiptParser {

  String key();

  boolean supports(String uppercaseText);

  ParsedReceipt parse(String rawText);
}
