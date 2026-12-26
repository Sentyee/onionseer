import { fireEvent, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';

import type { OcrResult } from 'rn-mlkit-ocr';

import { MAX_OCR_TEXT_LENGTH } from '@/src/features/receipts/domain/ocr';
import ReceiptScanScreen from '@/src/features/receipts/ui/ReceiptScanScreen';
import { renderWithProviders } from '../test-utils/render';

const HOUSEHOLD_ID = '11111111-1111-4111-8111-111111111111';

const mockBack = jest.fn();
const mockReplace = jest.fn();
const mockPush = jest.fn();
jest.mock('expo-router', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    useRouter: () => ({ back: mockBack, replace: mockReplace, push: mockPush }),
    Redirect: ({ href }: { href: string }) =>
      React.createElement(Text, { testID: 'redirect' }, href),
  };
});

const mockPermissionState: {
  permission: { granted: boolean; canAskAgain: boolean; status: string } | null;
} = {
  permission: { granted: true, canAskAgain: true, status: 'granted' },
};
const mockRequestCameraPermission = jest.fn(async () => ({
  granted: true,
  canAskAgain: true,
  status: 'granted',
}));
const mockTakePicture = jest.fn(async () => ({ uri: 'file:///camara.jpg' }));
jest.mock('expo-camera', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const MockCameraView = React.forwardRef((props: Record<string, unknown>, ref: unknown) => {
    React.useImperativeHandle(ref as never, () => ({
      takePictureAsync: () => mockTakePicture(),
    }));
    return React.createElement(View, props);
  });
  return {
    CameraView: MockCameraView,
    useCameraPermissions: () => [mockPermissionState.permission, mockRequestCameraPermission],
  };
});

let mockGalleryPermission = {
  granted: true,
  canAskAgain: true,
  status: 'granted',
};
let mockGalleryResult: {
  canceled: boolean;
  assets: { uri: string }[];
} = {
  canceled: false,
  assets: [{ uri: 'file:///ticket.png' }],
};
const mockRequestMediaLibraryPermissions = jest.fn(async () => mockGalleryPermission);
const mockLaunchImageLibrary = jest.fn(async () => mockGalleryResult);
jest.mock('expo-image-picker', () => ({
  requestMediaLibraryPermissionsAsync: () => mockRequestMediaLibraryPermissions(),
  launchImageLibraryAsync: () => mockLaunchImageLibrary(),
}));

const mockRecognizeText = jest.fn(async (_uri: string, _detector?: string): Promise<OcrResult> => ({
  text: 'CARREFOUR\r\nTOTAL 8,93',
  blocks: [],
}));
jest.mock('rn-mlkit-ocr', () => ({
  __esModule: true,
  recognizeText: (uri: string, detector?: string) => mockRecognizeText(uri, detector),
  default: {
    recognizeText: (uri: string, detector?: string) => mockRecognizeText(uri, detector),
  },
}));

const mockFileDelete = jest.fn((_uri?: string) => {});
jest.mock('expo-file-system', () => ({
  File: class MockFile {
    uri: string;
    constructor(uri: string) {
      this.uri = uri;
    }
    get exists() {
      return true;
    }
    delete() {
      mockFileDelete(this.uri);
    }
  },
}));

const mockCreateLocalDraft = jest.fn(
  (_householdId: string, _text: string) => ({ id: 'r1' }) as { id: string },
);
const mockProcessDraft = jest.fn(async (_householdId: string, _id: string) => undefined);
const mockReceiptService = {
  createLocalDraft: (householdId: string, text: string) => mockCreateLocalDraft(householdId, text),
  processDraft: (householdId: string, id: string) => mockProcessDraft(householdId, id),
};
jest.mock('@/src/services', () => ({
  getReceiptService: () => mockReceiptService,
}));

let mockSessionState: { activeHouseholdId: string | null } = {
  activeHouseholdId: HOUSEHOLD_ID,
};
jest.mock('@/src/features/auth/data/sessionStore', () => ({
  useSessionStore: (selector: (state: { activeHouseholdId: string | null }) => unknown) =>
    selector(mockSessionState),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockSessionState = { activeHouseholdId: HOUSEHOLD_ID };
  mockPermissionState.permission = { granted: true, canAskAgain: true, status: 'granted' };
  mockRequestCameraPermission.mockResolvedValue({
    granted: true,
    canAskAgain: true,
    status: 'granted',
  });
  mockTakePicture.mockResolvedValue({ uri: 'file:///camara.jpg' });
  mockGalleryPermission = { granted: true, canAskAgain: true, status: 'granted' };
  mockRequestMediaLibraryPermissions.mockImplementation(async () => mockGalleryPermission);
  mockGalleryResult = { canceled: false, assets: [{ uri: 'file:///ticket.png' }] };
  mockLaunchImageLibrary.mockImplementation(async () => mockGalleryResult);
  mockRecognizeText.mockResolvedValue({ text: 'CARREFOUR\r\nTOTAL 8,93', blocks: [] });
  mockCreateLocalDraft.mockImplementation((_householdId: string, _text: string) => ({
    id: 'r1',
  }));
  mockProcessDraft.mockResolvedValue(undefined);
});

describe('ReceiptScanScreen: captura, OCR local y borrador', () => {
  it('reconoce una foto de galería, guarda el borrador, borra la imagen y navega a revisión', async () => {
    const { getByTestId, getByText } = await renderWithProviders(<ReceiptScanScreen />);
    expect(
      getByText(
        'La foto se procesa localmente y se borra al terminar. Solo el texto reconocido viaja a tu servidor.',
      ),
    ).toBeTruthy();

    await fireEvent.press(getByTestId('receipt-scan-pick-gallery'));

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/receipts/r1'));
    expect(mockRecognizeText).toHaveBeenCalledWith('file:///ticket.png', 'latin');
    expect(mockCreateLocalDraft).toHaveBeenCalledWith(HOUSEHOLD_ID, 'CARREFOUR\nTOTAL 8,93');
    expect(mockProcessDraft).toHaveBeenCalledWith(HOUSEHOLD_ID, 'r1');
    expect(mockFileDelete).toHaveBeenCalledWith('file:///ticket.png');
  });

  it('avisa del permiso de galería denegado permanentemente y abre ajustes', async () => {
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    mockGalleryPermission = { granted: false, canAskAgain: false, status: 'denied' };
    const { getByTestId, queryByTestId } = await renderWithProviders(<ReceiptScanScreen />);

    await fireEvent.press(getByTestId('receipt-scan-pick-gallery'));

    await waitFor(() => expect(getByTestId('receipt-scan-gallery-denied')).toBeTruthy());
    expect(queryByTestId('receipt-scan-gallery-permission')).toBeNull();
    expect(mockLaunchImageLibrary).not.toHaveBeenCalled();
    expect(mockRecognizeText).not.toHaveBeenCalled();

    await fireEvent.press(getByTestId('receipt-scan-gallery-open-settings'));
    expect(openSettings).toHaveBeenCalledTimes(1);
    openSettings.mockRestore();
  });

  it('muestra estado vacío si el OCR no reconoce texto y borra igualmente la imagen', async () => {
    mockRecognizeText.mockResolvedValue({ text: '  \r\n ', blocks: [] });
    const { getByTestId } = await renderWithProviders(<ReceiptScanScreen />);

    await fireEvent.press(getByTestId('receipt-scan-pick-gallery'));

    await waitFor(() => expect(getByTestId('receipt-scan-empty')).toBeTruthy());
    expect(mockCreateLocalDraft).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockFileDelete).toHaveBeenCalledWith('file:///ticket.png');
  });

  it('muestra error de modelo OCR ausente y borra la imagen temporal', async () => {
    mockRecognizeText.mockRejectedValue(
      Object.assign(new Error('sin modelo'), { code: 'ERR_MODEL_NOT_AVAILABLE' }),
    );
    const { getByTestId } = await renderWithProviders(<ReceiptScanScreen />);

    await fireEvent.press(getByTestId('receipt-scan-pick-gallery'));

    await waitFor(() => expect(getByTestId('receipt-scan-error')).toBeTruthy());
    expect(getByTestId('receipt-scan-error')).toBeTruthy();
    expect(mockFileDelete).toHaveBeenCalledWith('file:///ticket.png');
  });

  it('rechaza texto demasiado largo sin crear borrador', async () => {
    mockRecognizeText.mockResolvedValue({
      text: 'x'.repeat(MAX_OCR_TEXT_LENGTH + 1),
      blocks: [],
    });
    const { getByTestId } = await renderWithProviders(<ReceiptScanScreen />);

    await fireEvent.press(getByTestId('receipt-scan-pick-gallery'));

    await waitFor(() => expect(getByTestId('receipt-scan-too-long')).toBeTruthy());
    expect(mockCreateLocalDraft).not.toHaveBeenCalled();
    expect(mockFileDelete).toHaveBeenCalledWith('file:///ticket.png');
  });
});

describe('ReceiptScanScreen: cámara y permisos', () => {
  it('cuando la cámara está denegada permanentemente muestra ajustes', async () => {
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    mockPermissionState.permission = { granted: false, canAskAgain: false, status: 'denied' };
    const { getByTestId, queryByTestId } = await renderWithProviders(<ReceiptScanScreen />);

    await fireEvent.press(getByTestId('receipt-scan-take-photo'));

    await waitFor(() => expect(getByTestId('receipt-scan-camera-denied')).toBeTruthy());
    expect(queryByTestId('receipt-scan-camera')).toBeNull();
    await fireEvent.press(getByTestId('receipt-scan-camera-open-settings'));
    expect(openSettings).toHaveBeenCalledTimes(1);
    openSettings.mockRestore();
  });

  it('pide permiso de cámara si se puede volver a preguntar', async () => {
    mockPermissionState.permission = { granted: false, canAskAgain: true, status: 'denied' };
    mockRequestCameraPermission.mockResolvedValue({
      granted: false,
      canAskAgain: true,
      status: 'denied',
    });
    const { getByTestId } = await renderWithProviders(<ReceiptScanScreen />);

    await fireEvent.press(getByTestId('receipt-scan-take-photo'));

    await waitFor(() => expect(getByTestId('receipt-scan-camera-permission')).toBeTruthy());
    expect(mockRequestCameraPermission).toHaveBeenCalledTimes(1);
    await fireEvent.press(getByTestId('receipt-scan-camera-grant'));
    expect(mockRequestCameraPermission).toHaveBeenCalledTimes(2);
  });

  it('captura con CameraView, ejecuta OCR, borra la foto y navega a revisión', async () => {
    const { getByTestId, queryByTestId } = await renderWithProviders(<ReceiptScanScreen />);

    await fireEvent.press(getByTestId('receipt-scan-take-photo'));
    expect(getByTestId('receipt-scan-camera')).toBeTruthy();

    await fireEvent.press(getByTestId('receipt-scan-capture'));

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/receipts/r1'));
    expect(mockTakePicture).toHaveBeenCalledTimes(1);
    expect(mockRecognizeText).toHaveBeenCalledWith('file:///camara.jpg', 'latin');
    expect(mockCreateLocalDraft).toHaveBeenCalledWith(HOUSEHOLD_ID, 'CARREFOUR\nTOTAL 8,93');
    expect(mockFileDelete).toHaveBeenCalledWith('file:///camara.jpg');
    expect(queryByTestId('receipt-scan-camera')).toBeNull();
  });
});
