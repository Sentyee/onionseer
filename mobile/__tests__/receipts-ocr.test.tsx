import { fireEvent, waitFor } from '@testing-library/react-native';

import type { OcrResult } from 'rn-mlkit-ocr';

import {
  classifyOcrError,
  normalizeOcrText,
  reconstructOcrText,
  summarizeOcrText,
  validateOcrText,
  MAX_OCR_TEXT_LENGTH,
} from '@/src/features/receipts/domain/ocr';
import {
  deleteTemporaryImage,
  getAvailableOcrLanguages,
  recognizeReceiptText,
} from '@/src/features/receipts/data/receiptOcr';
import ReceiptOcrTestScreen from '@/src/features/receipts/ui/ReceiptOcrTestScreen';
import { renderWithProviders } from '../test-utils/render';

const mockRecognizeText = jest.fn(async (_uri: string, _detector?: string): Promise<OcrResult> => ({
  text: '',
  blocks: [],
}));
const mockGetAvailableLanguages = jest.fn(async (): Promise<string[]> => ['latin']);
jest.mock('rn-mlkit-ocr', () => ({
  __esModule: true,
  recognizeText: (uri: string, detector?: string) => mockRecognizeText(uri, detector),
  getAvailableLanguages: () => mockGetAvailableLanguages(),
  default: {
    recognizeText: (uri: string, detector?: string) => mockRecognizeText(uri, detector),
    getAvailableLanguages: () => mockGetAvailableLanguages(),
  },
}));

let mockFileExists = true;
const mockFileDelete = jest.fn((_uri?: string) => {});
jest.mock('expo-file-system', () => ({
  File: class MockFile {
    uri: string;
    constructor(uri: string) {
      this.uri = uri;
    }
    get exists() {
      return mockFileExists;
    }
    delete() {
      mockFileDelete(this.uri);
    }
  },
}));

const mockRequestMediaLibraryPermissions = jest.fn(async () => ({ granted: true }));
const mockLaunchImageLibraryAsync = jest.fn(async () => ({
  canceled: false as const,
  assets: [{ uri: 'file:///ticket.png' }],
}));
jest.mock('expo-image-picker', () => ({
  requestMediaLibraryPermissionsAsync: () => mockRequestMediaLibraryPermissions(),
  launchImageLibraryAsync: () => mockLaunchImageLibraryAsync(),
}));

const mockBack = jest.fn();
const mockPush = jest.fn();
jest.mock('expo-router', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    useRouter: () => ({ back: mockBack, push: mockPush, replace: jest.fn() }),
    Redirect: ({ href }: { href: string }) =>
      React.createElement(Text, { testID: 'redirect' }, href),
  };
});

let mockSessionState: { activeHouseholdId: string | null } = {
  activeHouseholdId: '11111111-1111-4111-8111-111111111111',
};
jest.mock('@/src/features/auth/data/sessionStore', () => ({
  useSessionStore: (selector: (state: { activeHouseholdId: string | null }) => unknown) =>
    selector(mockSessionState),
}));

describe('dominio OCR de tickets', () => {
  it('normaliza saltos de línea y espacios exteriores sin tocar el contenido', () => {
    expect(normalizeOcrText('  MERCADONA  \r\n TOTAL 19,41 \r\n  ')).toBe(
      'MERCADONA\nTOTAL 19,41',
    );
  });

  it('valida texto vacío, válido y demasiado largo', () => {
    expect(validateOcrText(' \r\n ')).toEqual({ kind: 'empty', text: '' });
    const valid = validateOcrText('Linea 1\n\nLinea 2');
    expect(valid.kind).toBe('valid');
    if (valid.kind === 'valid') {
      expect(valid.summary).toEqual({ characterCount: 16, lineCount: 3, nonEmptyLineCount: 2 });
    }
    const tooLong = validateOcrText('x'.repeat(MAX_OCR_TEXT_LENGTH + 1));
    expect(tooLong).toMatchObject({ kind: 'too_long', length: MAX_OCR_TEXT_LENGTH + 1 });
  });

  it('resume el texto normalizado', () => {
    expect(summarizeOcrText('A\nB')).toEqual({
      characterCount: 3,
      lineCount: 2,
      nonEmptyLineCount: 2,
    });
  });

  it('clasifica errores de rn-mlkit-ocr', () => {
    expect(classifyOcrError({ code: 'ERR_MODEL_NOT_AVAILABLE' })).toBe('model_unavailable');
    expect(classifyOcrError({ code: 'ERR_IMAGE' })).toBe('invalid_image');
    expect(classifyOcrError({ code: 'ERR_OCR' })).toBe('ocr_failed');
    expect(classifyOcrError(new Error('raro'))).toBe('unknown');
  });

  it('reconstruye filas juntando columnas separadas por coordenadas', () => {
    const box = (x: number, y: number) => ({ x, y, width: 100, height: 20 });
    const result = {
      text: 'descripciones\nimportes',
      blocks: [
        {
          text: 'izquierda',
          frame: box(0, 0),
          lines: [
            {
              text: '3 S. NEVADA GARRAFA 8L',
              frame: box(0, 100),
              elements: [
                { text: '3', frame: box(0, 100) },
                { text: 'S.', frame: box(20, 101) },
                { text: 'NEVADA', frame: box(45, 100) },
                { text: 'GARRAFA', frame: box(120, 100) },
                { text: '8L', frame: box(220, 100) },
              ],
            },
            {
              text: '1 DELICIAS MAR',
              frame: box(0, 150),
              elements: [
                { text: '1', frame: box(0, 150) },
                { text: 'DELICIAS', frame: box(20, 150) },
                { text: 'MAR', frame: box(120, 150) },
              ],
            },
          ],
        },
        {
          text: 'derecha',
          frame: box(300, 0),
          lines: [
            {
              text: '0,92 2,76',
              frame: box(300, 100),
              elements: [
                { text: '0,92', frame: box(300, 100) },
                { text: '2,76', frame: box(400, 100) },
              ],
            },
            {
              text: '1,80',
              frame: box(400, 150),
              elements: [{ text: '1,80', frame: box(400, 150) }],
            },
          ],
        },
      ],
    };

    expect(reconstructOcrText(result)).toBe(
      '3 S. NEVADA GARRAFA 8L 0,92 2,76\n1 DELICIAS MAR 1,80',
    );
  });

  it('usa el texto plano como respaldo si no hay bloques con coordenadas', () => {
    expect(reconstructOcrText({ text: '  TOTAL 19,41 \r\n', blocks: [] })).toBe('TOTAL 19,41');
  });
});

describe('adaptador OCR local', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRecognizeText.mockResolvedValue({ text: '  MERCADONA \r\n TOTAL 19,41 ', blocks: [] });
    mockGetAvailableLanguages.mockResolvedValue(['latin']);
    mockFileExists = true;
  });

  it('reconoce texto con el modelo latín y lo normaliza', async () => {
    await expect(recognizeReceiptText('file:///ticket.png')).resolves.toBe(
      'MERCADONA\nTOTAL 19,41',
    );
    expect(mockRecognizeText).toHaveBeenCalledWith('file:///ticket.png', 'latin');
  });

  it('consulta los modelos disponibles', async () => {
    await expect(getAvailableOcrLanguages()).resolves.toEqual(['latin']);
  });

  it('borra la imagen temporal si existe y no falla si no existe', () => {
    deleteTemporaryImage('file:///ticket.png');
    expect(mockFileDelete).toHaveBeenCalledWith('file:///ticket.png');
    mockFileDelete.mockClear();
    mockFileExists = false;
    deleteTemporaryImage('file:///missing.png');
    expect(mockFileDelete).not.toHaveBeenCalled();
  });
});

describe('Pantalla de prueba OCR 7a', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockFileExists = true;
    mockSessionState = { activeHouseholdId: '11111111-1111-4111-8111-111111111111' };
    mockRequestMediaLibraryPermissions.mockResolvedValue({ granted: true });
    mockLaunchImageLibraryAsync.mockResolvedValue({
      canceled: false as const,
      assets: [{ uri: 'file:///ticket.png' }],
    });
    mockRecognizeText.mockResolvedValue({
      text: 'MERCADONA\r\nTOTAL 19,41\r\n',
      blocks: [],
    });
    mockGetAvailableLanguages.mockResolvedValue(['latin']);
  });

  it('elige una foto, ejecuta el OCR, muestra el texto y borra la imagen', async () => {
    const { getByTestId, getByText, queryByTestId } = await renderWithProviders(
      <ReceiptOcrTestScreen />,
    );

    await waitFor(() => expect(getByTestId('receipt-ocr-languages')).toBeTruthy());
    expect(getByText('Modelos disponibles: latin')).toBeTruthy();
    expect(queryByTestId('receipt-ocr-result')).toBeNull();

    await fireEvent.press(getByTestId('receipt-ocr-pick'));

    await waitFor(() => expect(getByTestId('receipt-ocr-result')).toBeTruthy());
    expect(mockRecognizeText).toHaveBeenCalledWith('file:///ticket.png', 'latin');
    expect(getByTestId('receipt-ocr-text').props.children).toBe('MERCADONA\nTOTAL 19,41');
    expect(mockFileDelete).toHaveBeenCalledWith('file:///ticket.png');
  });

  it('muestra error si el modelo latín no está en el build', async () => {
    mockRecognizeText.mockRejectedValue(
      Object.assign(new Error('modelo ausente'), { code: 'ERR_MODEL_NOT_AVAILABLE' }),
    );
    const { getByTestId, getByText } = await renderWithProviders(<ReceiptOcrTestScreen />);

    await fireEvent.press(getByTestId('receipt-ocr-pick'));

    await waitFor(() => expect(getByTestId('receipt-ocr-error')).toBeTruthy());
    expect(getByText('El modelo de OCR en latín no está disponible en este build.')).toBeTruthy();
    expect(mockFileDelete).toHaveBeenCalledWith('file:///ticket.png');
  });

  it('avisa si no hay permiso de galería', async () => {
    mockRequestMediaLibraryPermissions.mockResolvedValue({ granted: false });
    const { getByTestId, queryByTestId } = await renderWithProviders(<ReceiptOcrTestScreen />);

    await fireEvent.press(getByTestId('receipt-ocr-pick'));

    expect(getByTestId('receipt-ocr-permission')).toBeTruthy();
    expect(queryByTestId('receipt-ocr-result')).toBeNull();
    expect(mockLaunchImageLibraryAsync).not.toHaveBeenCalled();
  });
});
