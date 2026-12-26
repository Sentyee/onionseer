import { fireEvent, waitFor } from '@testing-library/react-native';

import type { Household } from '@/src/features/household/domain/household';
import LicensesScreen from '@/src/features/settings/ui/LicensesScreen';
import SettingsScreen from '@/src/features/settings/ui/SettingsScreen';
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

const mockPush = jest.fn();
const mockBack = jest.fn();

jest.mock('expo-router', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    useRouter: () => ({ push: mockPush, replace: jest.fn(), back: mockBack }),
    Redirect: ({ href }: { href: string }) =>
      React.createElement(Text, { testID: 'redirect' }, href),
  };
});

const mockListCachedHouseholds = jest.fn();
jest.mock('@/src/features/household/data/householdRepository', () => ({
  listCachedHouseholds: () => mockListCachedHouseholds(),
}));

const mockLogout = jest.fn();
let mockSessionState: Record<string, unknown> = {};
jest.mock('@/src/features/auth/data/sessionStore', () => ({
  useSessionStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector(mockSessionState),
}));

const mockUseIsOnline = jest.fn();
jest.mock('@/src/core/network/useIsOnline', () => ({
  useIsOnline: () => mockUseIsOnline(),
}));

jest.mock('@/src/services', () => ({
  getAppDatabase: () => ({}),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockUseIsOnline.mockReturnValue(true);
  mockListCachedHouseholds.mockReturnValue([HOUSEHOLD]);
  mockSessionState = {
    activeHouseholdId: HOUSEHOLD.id,
    logout: mockLogout,
  };
  mockLogout.mockResolvedValue(undefined);
});

describe('SettingsScreen', () => {
  it('muestra hogar, accesos y navegación inferior activa en Ajustes', async () => {
    const { getAllByText, getByText, getByTestId } = await renderWithProviders(<SettingsScreen />);

    expect(getAllByText('Ajustes').length).toBeGreaterThanOrEqual(2);
    expect(getAllByText('Casa').length).toBeGreaterThanOrEqual(1);
    expect(getByText('Administrador')).toBeTruthy();
    expect(getByTestId('app-bottom-nav')).toBeTruthy();
    expect(getByTestId('nav-settings').props.accessibilityState).toEqual({
      selected: true,
      disabled: false,
    });
    expect(getByTestId('nav-inventory').props.accessibilityState.selected).toBe(false);
  });

  it('navega a cambiar hogar, productos, notificaciones y licencias', async () => {
    const { getByTestId } = await renderWithProviders(<SettingsScreen />);

    await fireEvent.press(getByTestId('settings-change-household'));
    expect(mockPush).toHaveBeenCalledWith('/households');

    await fireEvent.press(getByTestId('settings-products'));
    expect(mockPush).toHaveBeenCalledWith('/products');

    await fireEvent.press(getByTestId('settings-notifications'));
    expect(mockPush).toHaveBeenCalledWith('/notifications');

    await fireEvent.press(getByTestId('settings-receipts'));
    expect(mockPush).toHaveBeenCalledWith('/receipts');

    await fireEvent.press(getByTestId('settings-prices'));
    expect(mockPush).toHaveBeenCalledWith('/prices');

    await fireEvent.press(getByTestId('settings-licenses'));
    expect(mockPush).toHaveBeenCalledWith('/licenses');

    await fireEvent.press(getByTestId('nav-inventory'));
    expect(mockPush).toHaveBeenCalledWith('/');

    await fireEvent.press(getByTestId('nav-shopping'));
    expect(mockPush).toHaveBeenCalledWith('/shopping');

    await fireEvent.press(getByTestId('nav-nutrition'));
    expect(mockPush).toHaveBeenCalledWith('/nutrition');
  });

  it('cierra sesión y muestra aviso offline sin bloquear', async () => {
    mockUseIsOnline.mockReturnValue(false);
    const { getByTestId } = await renderWithProviders(<SettingsScreen />);

    expect(getByTestId('settings-offline-notice')).toBeTruthy();
    await fireEvent.press(getByTestId('settings-logout'));
    await waitFor(() => expect(mockLogout).toHaveBeenCalled());
  });

  it('redirige a hogares si no hay hogar activo', async () => {
    mockSessionState = { activeHouseholdId: null, logout: mockLogout };
    const { getByTestId } = await renderWithProviders(<SettingsScreen />);
    expect(getByTestId('redirect').props.children).toBe('/households');
  });
});

describe('LicensesScreen', () => {
  it('atribuye Figtree y Open Food Facts y permite volver', async () => {
    const { getByText, getByTestId } = await renderWithProviders(<LicensesScreen />);

    expect(getByText('Licencias y atribuciones')).toBeTruthy();
    expect(getByText('Figtree')).toBeTruthy();
    expect(getByText(/SIL Open Font License 1\.1/)).toBeTruthy();
    expect(getByText('Open Food Facts')).toBeTruthy();
    expect(getByText(/Open Database License \(ODbL\)/)).toBeTruthy();
    expect(getByTestId('licenses-figtree')).toBeTruthy();
    expect(getByTestId('licenses-open-food-facts')).toBeTruthy();
    expect(getByTestId('licenses-rn-mlkit-ocr')).toBeTruthy();

    await fireEvent.press(getByTestId('licenses-back'));
    expect(mockBack).toHaveBeenCalled();
  });
});
