import { fireEvent, waitFor } from '@testing-library/react-native';

import { ApiError } from '@/src/core/network/apiError';
import type { Household } from '@/src/features/household/domain/household';
import HomeScreen from '@/src/features/household/ui/HomeScreen';
import HouseholdsScreen from '@/src/features/household/ui/HouseholdsScreen';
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

const BEACH_HOUSE: Household = {
  ...HOUSEHOLD,
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Playa',
  role: 'MEMBER',
};

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockBack = jest.fn();

jest.mock('expo-router', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    useRouter: () => ({ push: mockPush, replace: mockReplace, back: mockBack }),
    Redirect: ({ href }: { href: string }) =>
      React.createElement(Text, { testID: 'redirect' }, href),
  };
});

const mockHouseholdApi = {
  listAll: jest.fn(),
  create: jest.fn(),
  join: jest.fn(),
};
const mockDatabase = {};

jest.mock('@/src/services', () => ({
  getHouseholdApi: () => mockHouseholdApi,
  getAppDatabase: () => mockDatabase,
}));

const mockListCachedHouseholds = jest.fn();
const mockReplaceHouseholdsCache = jest.fn();
const mockUpsertHousehold = jest.fn();

jest.mock('@/src/features/household/data/householdRepository', () => ({
  listCachedHouseholds: () => mockListCachedHouseholds(),
  replaceHouseholdsCache: (...args: unknown[]) => mockReplaceHouseholdsCache(...args),
  upsertHousehold: (...args: unknown[]) => mockUpsertHousehold(...args),
}));

const mockUseIsOnline = jest.fn();

jest.mock('@/src/core/network/useIsOnline', () => ({
  useIsOnline: () => mockUseIsOnline(),
}));

const mockSelectHousehold = jest.fn();
const mockSyncActiveHousehold = jest.fn();
const mockLogout = jest.fn();
let mockSessionState: Record<string, unknown> = {};

jest.mock('@/src/features/auth/data/sessionStore', () => ({
  useSessionStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector(mockSessionState),
}));

describe('HouseholdsScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSessionState = {
      activeHouseholdId: null,
      selectHousehold: mockSelectHousehold,
      syncActiveHousehold: mockSyncActiveHousehold,
      logout: mockLogout,
    };
    mockUseIsOnline.mockReturnValue(true);
    mockListCachedHouseholds.mockReturnValue([HOUSEHOLD]);
    mockHouseholdApi.listAll.mockResolvedValue([HOUSEHOLD]);
    mockSelectHousehold.mockReturnValue(true);
    mockLogout.mockResolvedValue(undefined);
  });

  it('muestra la caché, permite seleccionar un hogar y avisa si no hay red', async () => {
    mockUseIsOnline.mockReturnValue(false);
    const { getByText, getByTestId, queryByTestId } = await renderWithProviders(
      <HouseholdsScreen />,
    );

    expect(getByText('Casa')).toBeTruthy();
    expect(getByTestId('offline-notice')).toBeTruthy();
    expect(queryByTestId('refresh-error')).toBeNull();
    expect(mockHouseholdApi.listAll).not.toHaveBeenCalled();

    await fireEvent.press(getByTestId(`household-${HOUSEHOLD.id}`));

    expect(mockSelectHousehold).toHaveBeenCalledWith(HOUSEHOLD.id);
    expect(mockReplace).toHaveBeenCalledWith('/');
  });

  it('con red refresca la caché desde GET /households al entrar', async () => {
    mockListCachedHouseholds.mockReturnValue([]);
    mockHouseholdApi.listAll.mockResolvedValue([HOUSEHOLD, BEACH_HOUSE]);
    const { getByText } = await renderWithProviders(<HouseholdsScreen />);

    expect(getByText('Aún no tienes hogares')).toBeTruthy();
    await waitFor(() => {
      expect(mockHouseholdApi.listAll).toHaveBeenCalled();
      expect(mockReplaceHouseholdsCache).toHaveBeenCalledWith(mockDatabase, [
        HOUSEHOLD,
        BEACH_HOUSE,
      ]);
    });
  });

  it('valida el nombre del hogar antes de llamar a la API', async () => {
    const { getByTestId, getByText } = await renderWithProviders(<HouseholdsScreen />);

    await fireEvent.press(getByTestId('create-household-submit'));

    expect(getByText('Escribe un nombre para el hogar.')).toBeTruthy();
    expect(mockHouseholdApi.create).not.toHaveBeenCalled();
  });

  it('crea un hogar, lo cachea, lo selecciona y vuelve al inicio', async () => {
    mockHouseholdApi.create.mockResolvedValue(BEACH_HOUSE);
    const { getByTestId } = await renderWithProviders(<HouseholdsScreen />);

    await fireEvent.changeText(getByTestId('create-household-name'), '  Playa  ');
    await fireEvent.press(getByTestId('create-household-submit'));

    await waitFor(() => {
      expect(mockHouseholdApi.create).toHaveBeenCalledWith('Playa');
      expect(mockUpsertHousehold).toHaveBeenCalledWith(mockDatabase, BEACH_HOUSE);
      expect(mockSelectHousehold).toHaveBeenCalledWith(BEACH_HOUSE.id);
      expect(mockReplace).toHaveBeenCalledWith('/');
    });
  });

  it('traduce el error al unirse con un código inválido', async () => {
    mockHouseholdApi.join.mockRejectedValueOnce(
      new ApiError({ status: 400, code: 'invalid_invitation' }),
    );
    const { getByTestId, findByText } = await renderWithProviders(<HouseholdsScreen />);

    await fireEvent.changeText(getByTestId('join-household-code'), 'MALO');
    await fireEvent.press(getByTestId('join-household-submit'));

    expect(await findByText('El código de invitación no es válido o ha caducado.')).toBeTruthy();
    expect(mockHouseholdApi.join).toHaveBeenCalledWith('MALO');
  });

  it('permite cerrar sesión desde el selector', async () => {
    const { getByTestId } = await renderWithProviders(<HouseholdsScreen />);

    await fireEvent.press(getByTestId('households-logout'));

    await waitFor(() => expect(mockLogout).toHaveBeenCalled());
  });
});

describe('HomeScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSessionState = {
      activeHouseholdId: HOUSEHOLD.id,
      selectHousehold: mockSelectHousehold,
      syncActiveHousehold: mockSyncActiveHousehold,
      logout: mockLogout,
    };
    mockListCachedHouseholds.mockReturnValue([HOUSEHOLD, BEACH_HOUSE]);
    mockLogout.mockResolvedValue(undefined);
  });

  it('muestra el hogar activo y permite cambiar de hogar o cerrar sesión', async () => {
    const { getByTestId, getByText } = await renderWithProviders(<HomeScreen />);

    expect(getByTestId('home-household-name').props.children).toBe('Casa');

    await fireEvent.press(getByText('Cambiar de hogar'));
    expect(mockPush).toHaveBeenCalledWith('/households');

    await fireEvent.press(getByTestId('home-logout'));
    await waitFor(() => expect(mockLogout).toHaveBeenCalled());
  });

  it('redirige al selector si no hay hogar activo', async () => {
    mockSessionState = { ...mockSessionState, activeHouseholdId: null };
    const { getByText } = await renderWithProviders(<HomeScreen />);

    expect(getByText('/households')).toBeTruthy();
  });
});
