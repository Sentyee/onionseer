package io.github.sentyee.despensa.receipts.api;

import jakarta.validation.Valid;
import java.util.UUID;

/** Producto de una línea confirmada: uno existente del hogar o uno nuevo con UUID de cliente. */
public record ReceiptProductRequest(UUID productId, @Valid ReceiptNewProductRequest newProduct) {}
