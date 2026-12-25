package io.github.sentyee.despensa.receipts.domain;

/** Estado del ticket en el servidor: borrador editable o confirmado inmutable. */
public enum ReceiptStatus {
  PENDING_REVIEW,
  CONFIRMED
}
