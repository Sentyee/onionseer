/** Límite acordado con el backend para el texto OCR de un ticket. */
export const MAX_OCR_TEXT_LENGTH = 20000;

export const RECEIPT_OCR_LANGUAGE = 'latin' as const;

export interface OcrTextSummary {
  characterCount: number;
  lineCount: number;
  nonEmptyLineCount: number;
}

export type OcrTextValidation =
  | { kind: 'valid'; text: string; summary: OcrTextSummary }
  | { kind: 'empty'; text: string }
  | { kind: 'too_long'; text: string; length: number };

export type OcrErrorReason = 'model_unavailable' | 'invalid_image' | 'ocr_failed' | 'unknown';

/**
 * Normaliza el texto devuelto por el OCR antes de mostrarlo o enviarlo:
 * saltos de línea uniformes, sin espacios al final de cada línea y sin
 * espacios exteriores. No corrige caracteres ni inventa contenido.
 */
export function normalizeOcrText(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .join('\n')
    .trim();
}

export function summarizeOcrText(text: string): OcrTextSummary {
  const lines = text.length === 0 ? [] : text.split('\n');
  return {
    characterCount: text.length,
    lineCount: lines.length,
    nonEmptyLineCount: lines.filter((line) => line.trim().length > 0).length,
  };
}

/** Valida el texto OCR con las mismas reglas básicas que usará el backend. */
export function validateOcrText(raw: string): OcrTextValidation {
  const text = normalizeOcrText(raw);
  if (text.length === 0) {
    return { kind: 'empty', text };
  }
  if (text.length > MAX_OCR_TEXT_LENGTH) {
    return { kind: 'too_long', text, length: text.length };
  }
  return { kind: 'valid', text, summary: summarizeOcrText(text) };
}

export interface OcrBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface OcrElementLike {
  text: string;
  frame: OcrBox;
}

export interface OcrLineLike {
  text: string;
  frame: OcrBox;
  elements: readonly OcrElementLike[];
}

export interface OcrBlockLike {
  text: string;
  frame: OcrBox;
  lines: readonly OcrLineLike[];
}

export interface OcrResultLike {
  text: string;
  blocks: readonly OcrBlockLike[];
}

interface OcrToken {
  text: string;
  frame: OcrBox;
}

interface OcrRow {
  tokens: OcrToken[];
  top: number;
  bottom: number;
  centerY: number;
}

function isValidBox(frame: OcrBox): boolean {
  return (
    Number.isFinite(frame.x) &&
    Number.isFinite(frame.y) &&
    Number.isFinite(frame.width) &&
    Number.isFinite(frame.height) &&
    frame.width > 0 &&
    frame.height > 0
  );
}

function collectTokens(result: OcrResultLike): OcrToken[] {
  const tokens: OcrToken[] = [];
  for (const block of result.blocks) {
    for (const line of block.lines) {
      const elements = line.elements.filter(
        (element) => element.text.trim().length > 0 && isValidBox(element.frame),
      );
      if (elements.length > 0) {
        for (const element of elements) {
          tokens.push({ text: element.text.trim(), frame: element.frame });
        }
      } else if (line.text.trim().length > 0 && isValidBox(line.frame)) {
        tokens.push({ text: line.text.trim(), frame: line.frame });
      }
    }
  }
  return tokens;
}

function rowForToken(rows: OcrRow[], token: OcrToken): OcrRow | null {
  const top = token.frame.y;
  const bottom = token.frame.y + token.frame.height;
  const height = token.frame.height;
  for (const row of rows) {
    const overlap = Math.min(bottom, row.bottom) - Math.max(top, row.top);
    const minHeight = Math.min(height, row.bottom - row.top);
    if (minHeight > 0 && overlap >= minHeight * 0.45) {
      return row;
    }
  }
  return null;
}

/**
 * Reconstruye líneas legibles a partir de los bloques con coordenadas del OCR.
 *
 * ML Kit puede devolver columnas separadas (descripción, precio unitario,
 * importe) como bloques distintos. Si se usa solo `result.text`, los nombres
 * quedan en una zona y los importes en otra. Agrupamos palabras por fila
 * según su solapamiento vertical y las ordenamos de izquierda a derecha.
 */
export function reconstructOcrText(result: OcrResultLike): string {
  const tokens = collectTokens(result);
  if (tokens.length === 0) {
    return normalizeOcrText(result.text);
  }
  const rows: OcrRow[] = [];
  for (const token of tokens) {
    const top = token.frame.y;
    const bottom = token.frame.y + token.frame.height;
    const centerY = token.frame.y + token.frame.height / 2;
    const row = rowForToken(rows, token);
    if (row) {
      row.tokens.push(token);
      row.top = Math.min(row.top, top);
      row.bottom = Math.max(row.bottom, bottom);
      row.centerY = (row.top + row.bottom) / 2;
    } else {
      rows.push({ tokens: [token], top, bottom, centerY });
    }
  }
  rows.sort((a, b) => a.centerY - b.centerY);
  const text = rows
    .map((row) =>
      row.tokens
        .slice()
        .sort((a, b) => a.frame.x - b.frame.x)
        .map((token) => token.text)
        .join(' '),
    )
    .join('\n');
  return normalizeOcrText(text);
}

/** Traduce los códigos de error de rn-mlkit-ocr a motivos estables de la app. */
export function classifyOcrError(error: unknown): OcrErrorReason {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? (error as { code?: unknown }).code
      : undefined;
  if (code === 'ERR_MODEL_NOT_AVAILABLE') {
    return 'model_unavailable';
  }
  if (code === 'ERR_IMAGE') {
    return 'invalid_image';
  }
  if (code === 'ERR_OCR') {
    return 'ocr_failed';
  }
  return 'unknown';
}
