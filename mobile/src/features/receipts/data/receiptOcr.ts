import { File } from 'expo-file-system';
import { getAvailableLanguages, recognizeText } from 'rn-mlkit-ocr';

import { RECEIPT_OCR_LANGUAGE, reconstructOcrText } from '@/src/features/receipts/domain/ocr';

/**
 * Ejecuta el OCR local sobre una imagen del ticket y devuelve solo el texto.
 * La imagen nunca se sube a la red: rn-mlkit-ocr procesa el archivo en el móvil.
 * El texto se reconstruye por filas usando las coordenadas de los bloques para
 * no separar nombres e importes cuando el OCR detecta columnas.
 */
export async function recognizeReceiptText(imageUri: string): Promise<string> {
  const result = await recognizeText(imageUri, RECEIPT_OCR_LANGUAGE);
  return reconstructOcrText(result);
}

/** Idiomas/modelos compilados en el build (diagnóstico de la puerta 7a). */
export async function getAvailableOcrLanguages(): Promise<string[]> {
  const languages = await getAvailableLanguages();
  return [...languages];
}

/**
 * Borra la imagen temporal después de leerla. Es best-effort: un fallo de
 * limpieza no debe romper el flujo de OCR.
 */
export function deleteTemporaryImage(imageUri: string): void {
  try {
    const file = new File(imageUri);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // La imagen queda en la caché del sistema; se limpia cuando el sistema lo decida.
  }
}
