package io.github.sentyee.despensa.catalog.client;

/**
 * Producto externo normalizado tal y como lo devuelve un proveedor de códigos de barras. El resto
 * del código solo conoce esta interfaz y este tipo, nunca la implementación concreta.
 */
public record ExternalBarcodeProduct(
    String barcode,
    String productName,
    String productNameEs,
    String productNameEn,
    String brands,
    java.util.List<String> categoriesTags,
    String productQuantityUnit) {}
