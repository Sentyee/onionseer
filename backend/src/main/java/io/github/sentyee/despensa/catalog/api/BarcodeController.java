package io.github.sentyee.despensa.catalog.api;

import io.github.sentyee.despensa.catalog.service.BarcodeService;
import java.util.Locale;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Consulta de un código de barras en Open Food Facts (requiere sesión, no depende del hogar). */
@RestController
@RequestMapping("/api/v1/barcodes")
public class BarcodeController {

  private final BarcodeService barcodeService;

  public BarcodeController(BarcodeService barcodeService) {
    this.barcodeService = barcodeService;
  }

  @GetMapping("/{code}")
  public BarcodeResponse lookup(@PathVariable String code, Locale locale) {
    return barcodeService.lookup(code, locale);
  }
}
