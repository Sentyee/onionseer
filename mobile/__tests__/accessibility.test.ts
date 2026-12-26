declare const __dirname: string;

interface Dirent {
  name: string;
  isDirectory(): boolean;
}

interface FsModule {
  readdirSync(directory: string, options: { withFileTypes: true }): Dirent[];
  readFileSync(file: string, encoding: 'utf8'): string;
}

interface PathModule {
  join(...parts: string[]): string;
  relative(from: string, to: string): string;
}

declare const require: (id: string) => unknown;

const fs = require('fs') as FsModule;
const path = require('path') as PathModule;
const MOBILE_ROOT = path.join(__dirname, '..');

function listFiles(directory: string, extension: string): string[] {
  const entries = fs.readdirSync(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...listFiles(fullPath, extension));
    } else if (entry.name.endsWith(extension)) {
      files.push(fullPath);
    }
  }
  return files;
}

function relative(file: string): string {
  return path.relative(MOBILE_ROOT, file).replace(/\\/g, '/');
}

const SCREEN_FILES = [
  ...listFiles(path.join(MOBILE_ROOT, 'src', 'features'), '.tsx'),
  ...listFiles(path.join(MOBILE_ROOT, 'app'), '.tsx'),
];

/** Fondos negros intencionales de los visores de cámara (válidos en claro y oscuro). */
const ALLOWED_LITERAL_COLOR_FILES = new Set([
  'src/features/scanner/ui/ScannerScreen.tsx',
  'src/features/receipts/ui/ReceiptScanScreen.tsx',
]);

describe('auditoría de accesibilidad y tema', () => {
  it('no desactiva el escalado de fuente ni trunca textos con numberOfLines', () => {
    const offenders: string[] = [];
    for (const file of SCREEN_FILES) {
      const source = fs.readFileSync(file, 'utf8');
      if (
        /allowFontScaling\s*=\s*\{\s*false\s*\}/.test(source) ||
        /\bnumberOfLines\s*=/.test(source)
      ) {
        offenders.push(relative(file));
      }
    }
    expect(offenders).toEqual([]);
  });

  it('no deja colores literales en pantallas que rompan el modo oscuro', () => {
    const offenders: string[] = [];
    for (const file of SCREEN_FILES) {
      const key = relative(file);
      if (ALLOWED_LITERAL_COLOR_FILES.has(key)) {
        continue;
      }
      const source = fs.readFileSync(file, 'utf8');
      if (/#[0-9A-Fa-f]{3,8}\b|\brgba?\(/.test(source)) {
        offenders.push(key);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('los visores de cámara solo usan negro literal como fondo del visor', () => {
    for (const key of ALLOWED_LITERAL_COLOR_FILES) {
      const source = fs.readFileSync(path.join(MOBILE_ROOT, key), 'utf8');
      const literalColors = source.match(/#[0-9A-Fa-f]{3,8}\b|\brgba?\([^)]*\)/g) ?? [];
      expect(literalColors).toEqual(['#000000']);
    }
  });

  it('todos los botones de icono declaran etiqueta accesible', () => {
    const offenders: string[] = [];
    for (const file of SCREEN_FILES) {
      const source = fs.readFileSync(file, 'utf8');
      const pattern = /<(?:App)?IconButton\b/g;
      let match: RegExpExecArray | null;
      while ((match = pattern.exec(source)) !== null) {
        const end = source.indexOf('/>', match.index);
        const tag = end >= 0 ? source.slice(match.index, end + 2) : '';
        if (!/accessibilityLabel\s*=/.test(tag)) {
          offenders.push(relative(file));
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
