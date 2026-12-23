package io.github.sentyee.despensa.catalog.client;

import java.util.Optional;

/**
 * Puerto propio para consultar un producto por código de barras. Devuelve vacío si el proveedor no
 * conoce el código o no tiene un nombre utilizable; lanza {@link
 * io.github.sentyee.despensa.common.domain.BarcodeProviderUnavailableException} si el servicio
 * externo falla.
 */
public interface BarcodeProductProvider {

  Optional<ExternalBarcodeProduct> findByBarcode(String barcode);
}
