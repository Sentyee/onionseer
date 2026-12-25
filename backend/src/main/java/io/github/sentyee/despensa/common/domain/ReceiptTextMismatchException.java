package io.github.sentyee.despensa.common.domain;

/**
 * Se intentó crear de nuevo un ticket con el mismo UUID pero con un texto OCR distinto. HTTP 409.
 */
public class ReceiptTextMismatchException extends RuntimeException {

  public ReceiptTextMismatchException() {
    super("receipt text mismatch");
  }
}
