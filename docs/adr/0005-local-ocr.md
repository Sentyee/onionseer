# ADR 0005 — Local receipt OCR, text-only upload

- **Status:** Accepted
- **Context:** receipts contain personal data and totals, and the project should not depend on an external OCR provider or store photos on the server.
- **Decision:** text recognition runs on-device with `rn-mlkit-ocr` (Google ML Kit Text Recognition v2, bundled Latin model). Only recognized text is sent to the backend for parsing; parsers are pure Java (Mercadona, Lidl, Carrefour and generic fallback). Manual review is mandatory before confirmation.
- **Consequences:** the app can capture and review drafts offline; release builds bundle ML Kit native libraries (larger APK/AAB). OCR can fail on blurry photos or unusual formats, which is why review is required. `rn-mlkit-ocr` is MIT-licensed and attributed in Settings → Licenses and README.
