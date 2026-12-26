import { fireEvent, waitFor } from '@testing-library/react-native';

import { ApiError } from '@/src/core/network/apiError';
import ForgotPasswordScreen from '@/src/features/auth/ui/ForgotPasswordScreen';
import ResetPasswordScreen from '@/src/features/auth/ui/ResetPasswordScreen';
import { renderWithProviders } from '../test-utils/render';

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockBack = jest.fn();
let mockCanGoBack = true;
let mockParams: { token?: string | string[] } = {};

jest.mock('expo-router', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
    back: mockBack,
    canGoBack: () => mockCanGoBack,
  }),
  useLocalSearchParams: () => mockParams,
}));

const mockExpireSession = jest.fn();
jest.mock('@/src/features/auth/data/sessionStore', () => ({
  useSessionStore: (selector: (state: { expireSession: jest.Mock }) => unknown) =>
    selector({ expireSession: mockExpireSession }),
}));

const mockForgotPassword = jest.fn();
const mockResetPassword = jest.fn();
jest.mock('@/src/services', () => ({
  getAuthApi: () => ({
    forgotPassword: mockForgotPassword,
    resetPassword: mockResetPassword,
  }),
}));

const mockUseIsOnline = jest.fn();
jest.mock('@/src/core/network/useIsOnline', () => ({
  useIsOnline: () => mockUseIsOnline(),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockCanGoBack = true;
  mockParams = {};
  mockUseIsOnline.mockReturnValue(true);
  mockForgotPassword.mockResolvedValue(undefined);
  mockResetPassword.mockResolvedValue(undefined);
  mockExpireSession.mockResolvedValue(undefined);
});

describe('ForgotPasswordScreen', () => {
  it('valida el correo en el cliente sin llamar a la API', async () => {
    const { getByTestId, getByText } = await renderWithProviders(<ForgotPasswordScreen />);

    await fireEvent.press(getByTestId('forgot-password-submit'));
    expect(getByText('Escribe tu correo electrónico.')).toBeTruthy();
    expect(mockForgotPassword).not.toHaveBeenCalled();

    await fireEvent.changeText(getByTestId('forgot-password-email'), 'correo-malo');
    await fireEvent.press(getByTestId('forgot-password-submit'));
    expect(getByText('El correo electrónico no tiene un formato válido.')).toBeTruthy();
    expect(mockForgotPassword).not.toHaveBeenCalled();
  });

  it('envía el correo recortado y muestra la confirmación genérica', async () => {
    const { getByTestId, findByText, getByText, queryByTestId } = await renderWithProviders(
      <ForgotPasswordScreen />,
    );

    await fireEvent.changeText(getByTestId('forgot-password-email'), '  ana@example.com  ');
    await fireEvent.press(getByTestId('forgot-password-submit'));

    await waitFor(() => expect(mockForgotPassword).toHaveBeenCalledWith('ana@example.com'));
    expect(await findByText('Revisa tu correo')).toBeTruthy();
    expect(getByText(/Si existe una cuenta con ese correo, recibirás un enlace/)).toBeTruthy();
    expect(queryByTestId('forgot-password-email')).toBeNull();
    expect(getByTestId('forgot-password-sent')).toBeTruthy();

    await fireEvent.press(getByTestId('forgot-password-back-to-login'));
    expect(mockReplace).toHaveBeenCalledWith('/login');
  });

  it('traduce el 429 y el error sin red', async () => {
    mockForgotPassword.mockRejectedValueOnce(new ApiError({ status: 429, code: 'rate_limited' }));
    const { getByTestId, findByText } = await renderWithProviders(<ForgotPasswordScreen />);
    await fireEvent.changeText(getByTestId('forgot-password-email'), 'ana@example.com');
    await fireEvent.press(getByTestId('forgot-password-submit'));
    expect(
      await findByText('Demasiados intentos. Espera un momento y vuelve a intentarlo.'),
    ).toBeTruthy();
    expect(getByTestId('forgot-password-error').props.accessibilityLiveRegion).toBe('polite');

    mockForgotPassword.mockRejectedValueOnce(new ApiError({ status: null, code: 'network' }));
    await fireEvent.press(getByTestId('forgot-password-submit'));
    expect(await findByText('No hay conexión con el servidor.')).toBeTruthy();
  });

  it('muestra aviso offline y vuelve atrás con o sin historial', async () => {
    mockUseIsOnline.mockReturnValue(false);
    const { getByTestId } = await renderWithProviders(<ForgotPasswordScreen />);
    expect(getByTestId('forgot-password-offline')).toBeTruthy();

    await fireEvent.press(getByTestId('forgot-password-back'));
    expect(mockBack).toHaveBeenCalled();

    mockCanGoBack = false;
    await fireEvent.press(getByTestId('forgot-password-back'));
    expect(mockReplace).toHaveBeenCalledWith('/login');
  });
});

describe('ResetPasswordScreen', () => {
  it('sin token muestra enlace inválido y permite solicitar otro o volver al login', async () => {
    const { getByText, getByTestId, queryByTestId } = await renderWithProviders(
      <ResetPasswordScreen />,
    );

    expect(getByText('Enlace no válido')).toBeTruthy();
    expect(getByText(/Falta el código del enlace o no es válido/)).toBeTruthy();
    expect(getByTestId('reset-password-invalid-link')).toBeTruthy();
    expect(queryByTestId('reset-password-submit')).toBeNull();

    await fireEvent.press(getByTestId('reset-password-request-new'));
    expect(mockReplace).toHaveBeenCalledWith('/forgot-password');

    await fireEvent.press(getByTestId('reset-password-go-to-login'));
    expect(mockReplace).toHaveBeenCalledWith('/login');
    expect(mockResetPassword).not.toHaveBeenCalled();
  });

  it('valida contraseña y confirmación antes de llamar a la API', async () => {
    mockParams = { token: 'tok-1' };
    const { getByTestId, getByText } = await renderWithProviders(<ResetPasswordScreen />);

    await fireEvent.press(getByTestId('reset-password-submit'));
    expect(getByText('Escribe una contraseña.')).toBeTruthy();
    expect(getByText('Repite la contraseña.')).toBeTruthy();
    expect(mockResetPassword).not.toHaveBeenCalled();

    await fireEvent.changeText(getByTestId('reset-password-password'), 'secreta123');
    await fireEvent.changeText(getByTestId('reset-password-confirm'), 'otra12345');
    await fireEvent.press(getByTestId('reset-password-submit'));
    expect(getByText('Las contraseñas no coinciden.')).toBeTruthy();
    expect(mockResetPassword).not.toHaveBeenCalled();

    await fireEvent.changeText(getByTestId('reset-password-password'), 'corta');
    await fireEvent.changeText(getByTestId('reset-password-confirm'), 'corta');
    await fireEvent.press(getByTestId('reset-password-submit'));
    expect(getByText('La contraseña debe tener entre 8 y 72 caracteres.')).toBeTruthy();
    expect(mockResetPassword).not.toHaveBeenCalled();
  });

  it('toma el token del parámetro de ruta, restablece, limpia sesión y vuelve a login', async () => {
    mockParams = { token: '  tok-1  ' };
    const { getByTestId, findByText } = await renderWithProviders(<ResetPasswordScreen />);

    await fireEvent.changeText(getByTestId('reset-password-password'), 'nueva1234');
    await fireEvent.changeText(getByTestId('reset-password-confirm'), 'nueva1234');
    await fireEvent.press(getByTestId('reset-password-submit'));

    await waitFor(() => expect(mockResetPassword).toHaveBeenCalledWith('tok-1', 'nueva1234'));
    expect(mockExpireSession).toHaveBeenCalledTimes(1);
    expect(await findByText('Contraseña actualizada')).toBeTruthy();
    expect(getByTestId('reset-password-success')).toBeTruthy();

    await fireEvent.press(getByTestId('reset-password-go-to-login'));
    expect(mockReplace).toHaveBeenCalledWith('/login');
  });

  it('un token rechazado muestra el error traducido y permite pedir otro enlace', async () => {
    mockParams = { token: 'tok-caducado' };
    mockResetPassword.mockRejectedValueOnce(
      new ApiError({ status: 400, code: 'invalid_password_reset' }),
    );
    const { getByTestId, findByText } = await renderWithProviders(<ResetPasswordScreen />);

    await fireEvent.changeText(getByTestId('reset-password-password'), 'nueva1234');
    await fireEvent.changeText(getByTestId('reset-password-confirm'), 'nueva1234');
    await fireEvent.press(getByTestId('reset-password-submit'));

    expect(
      await findByText(
        'El enlace para restablecer la contraseña no es válido, ha caducado o ya se utilizó.',
      ),
    ).toBeTruthy();
    expect(mockExpireSession).not.toHaveBeenCalled();
    expect(getByTestId('reset-password-error').props.accessibilityRole).toBe('alert');

    await fireEvent.press(getByTestId('reset-password-request-new'));
    expect(mockReplace).toHaveBeenCalledWith('/forgot-password');
  });

  it('traduce 429 y error de red, y muestra aviso offline', async () => {
    mockParams = { token: 'tok-1' };
    mockUseIsOnline.mockReturnValue(false);
    mockResetPassword
      .mockRejectedValueOnce(new ApiError({ status: 429, code: 'rate_limited' }))
      .mockRejectedValueOnce(new ApiError({ status: null, code: 'network' }));
    const { getByTestId, findByText } = await renderWithProviders(<ResetPasswordScreen />);

    expect(getByTestId('reset-password-offline')).toBeTruthy();
    await fireEvent.changeText(getByTestId('reset-password-password'), 'nueva1234');
    await fireEvent.changeText(getByTestId('reset-password-confirm'), 'nueva1234');
    await fireEvent.press(getByTestId('reset-password-submit'));

    expect(
      await findByText('Demasiados intentos. Espera un momento y vuelve a intentarlo.'),
    ).toBeTruthy();
    await fireEvent.press(getByTestId('reset-password-submit'));
    expect(await findByText('No hay conexión con el servidor.')).toBeTruthy();
  });

  it('también acepta el token cuando llega como lista de parámetros', async () => {
    mockParams = { token: ['tok-lista', 'otro'] };
    const { getByTestId } = await renderWithProviders(<ResetPasswordScreen />);

    await fireEvent.changeText(getByTestId('reset-password-password'), 'nueva1234');
    await fireEvent.changeText(getByTestId('reset-password-confirm'), 'nueva1234');
    await fireEvent.press(getByTestId('reset-password-submit'));

    await waitFor(() => expect(mockResetPassword).toHaveBeenCalledWith('tok-lista', 'nueva1234'));
  });
});
