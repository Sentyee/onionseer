import { fireEvent, waitFor } from '@testing-library/react-native';

import { ApiError } from '@/src/core/network/apiError';
import type { Household } from '@/src/features/household/domain/household';
import NotificationPreferencesScreen from '@/src/features/notifications/ui/NotificationPreferencesScreen';
import { renderWithProviders } from '../test-utils/render';

const HOUSEHOLD: Household = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Casa',
  currency: 'EUR',
  timezone: 'Europe/Madrid',
  role: 'ADMIN',
  createdAt: '2026-01-01T10:00:00Z',
  updatedAt: '2026-01-01T10:00:00Z',
};

const mockBack = jest.fn();
const mockPush = jest.fn();

jest.mock('expo-router', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    useRouter: () => ({ push: mockPush, replace: jest.fn(), back: mockBack }),
    Redirect: ({ href }: { href: string }) =>
      React.createElement(Text, { testID: 'redirect' }, href),
  };
});

const mockGet = jest.fn();
const mockSave = jest.fn();

jest.mock('@/src/services', () => ({
  getAppDatabase: () => ({}),
  getNotificationPreferencesApi: () => ({ get: mockGet, save: mockSave }),
}));

const mockListCachedHouseholds = jest.fn();

jest.mock('@/src/features/household/data/householdRepository', () => ({
  listCachedHouseholds: () => mockListCachedHouseholds(),
}));

let mockSessionState: Record<string, unknown> = {};

jest.mock('@/src/features/auth/data/sessionStore', () => ({
  useSessionStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector(mockSessionState),
}));

const mockUseIsOnline = jest.fn();

jest.mock('@/src/core/network/useIsOnline', () => ({
  useIsOnline: () => mockUseIsOnline(),
}));

const DEFAULT_PREFS = { daysBeforeDefault: 3, dailySummary: false, summaryTime: '09:00' };

beforeEach(() => {
  jest.clearAllMocks();
  mockUseIsOnline.mockReturnValue(true);
  mockListCachedHouseholds.mockReturnValue([HOUSEHOLD]);
  mockSessionState = { activeHouseholdId: HOUSEHOLD.id };
  mockGet.mockResolvedValue(DEFAULT_PREFS);
  mockSave.mockImplementation(async (_householdId: string, preferences: unknown) => preferences);
});

describe('NotificationPreferencesScreen', () => {
  it('carga las preferencias, valida y guarda los cambios', async () => {
    const screen = await renderWithProviders(<NotificationPreferencesScreen />);

    await waitFor(() => expect(mockGet).toHaveBeenCalledWith(HOUSEHOLD.id));
    const days = await screen.findByTestId('notifications-days');
    expect(days.props.value).toBe('3');
    expect(screen.getByTestId('notifications-time').props.value).toBe('09:00');
    expect(screen.getByText('Ajustes para Casa')).toBeTruthy();

    await fireEvent.changeText(days, '7');
    await fireEvent.changeText(screen.getByTestId('notifications-time'), '08:15');
    await fireEvent(screen.getByTestId('notifications-summary'), 'valueChange', true);
    await fireEvent.press(screen.getByTestId('notifications-save'));

    await waitFor(() =>
      expect(mockSave).toHaveBeenCalledWith(HOUSEHOLD.id, {
        daysBeforeDefault: 7,
        dailySummary: true,
        summaryTime: '08:15',
      }),
    );
    expect(await screen.findByTestId('notifications-saved')).toBeTruthy();
  });

  it('muestra errores de validación y no llama a la API si los datos no son válidos', async () => {
    const screen = await renderWithProviders(<NotificationPreferencesScreen />);
    await screen.findByTestId('notifications-days');

    await fireEvent.changeText(screen.getByTestId('notifications-days'), '0');
    await fireEvent.changeText(screen.getByTestId('notifications-time'), '25:00');
    await fireEvent.press(screen.getByTestId('notifications-save'));

    expect(await screen.findByTestId('notifications-days-error')).toBeTruthy();
    expect(screen.getByTestId('notifications-time-error')).toBeTruthy();
    expect(screen.getByText('Indica un número entero entre 1 y 30.')).toBeTruthy();
    expect(screen.getByText('Usa una hora válida en formato HH:mm (00:00 a 23:59).')).toBeTruthy();
    expect(mockSave).not.toHaveBeenCalled();
  });

  it('sin conexión informa y no intenta cargar ni guardar', async () => {
    mockUseIsOnline.mockReturnValue(false);
    const screen = await renderWithProviders(<NotificationPreferencesScreen />);

    expect(await screen.findByTestId('notifications-offline')).toBeTruthy();
    expect(await screen.findByTestId('notifications-load-error')).toBeTruthy();
    expect(mockGet).not.toHaveBeenCalled();
    expect(screen.queryByTestId('notifications-save')).toBeNull();
  });

  it('muestra el error de carga y permite reintentar', async () => {
    mockGet.mockRejectedValueOnce(new ApiError({ status: null, code: 'network' }));
    const screen = await renderWithProviders(<NotificationPreferencesScreen />);

    expect(await screen.findByText('No hay conexión con el servidor.')).toBeTruthy();
    mockGet.mockResolvedValueOnce({ ...DEFAULT_PREFS, daysBeforeDefault: 10 });
    await fireEvent.press(screen.getByTestId('notifications-retry'));

    const days = await screen.findByTestId('notifications-days');
    expect(days.props.value).toBe('10');
    expect(mockGet).toHaveBeenCalledTimes(2);
  });

  it('muestra el error al guardar y conserva el formulario', async () => {
    mockSave.mockRejectedValueOnce(new ApiError({ status: 400, code: 'validation' }));
    const screen = await renderWithProviders(<NotificationPreferencesScreen />);
    await screen.findByTestId('notifications-days');

    await fireEvent.press(screen.getByTestId('notifications-save'));

    expect(await screen.findByTestId('notifications-save-error')).toBeTruthy();
    expect(screen.getByText('Revisa los campos del formulario.')).toBeTruthy();
    expect(screen.queryByTestId('notifications-saved')).toBeNull();
    expect(screen.getByTestId('notifications-days')).toBeTruthy();
  });

  it('vuelve a hogares si no hay hogar activo cacheado', async () => {
    mockSessionState = { activeHouseholdId: null };
    const screen = await renderWithProviders(<NotificationPreferencesScreen />);
    expect(await screen.findByTestId('redirect')).toBeTruthy();
    expect(screen.getByText('/households')).toBeTruthy();
  });
});
