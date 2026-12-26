import { fireEvent, waitFor } from '@testing-library/react-native';

import { ApiError } from '@/src/core/network/apiError';
import LoginScreen from '@/src/features/auth/ui/LoginScreen';
import RegisterScreen from '@/src/features/auth/ui/RegisterScreen';
import { renderWithProviders } from '../test-utils/render';

const mockPush = jest.fn();
const mockBack = jest.fn();

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: mockBack, replace: jest.fn() }),
}));

const mockLogin = jest.fn();
const mockRegister = jest.fn();
const mockSessionState = { login: mockLogin, register: mockRegister };

jest.mock('@/src/features/auth/data/sessionStore', () => ({
  useSessionStore: (selector: (state: typeof mockSessionState) => unknown) =>
    selector(mockSessionState),
}));

describe('LoginScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('muestra el título y navega al registro', async () => {
    const { getByText, getByTestId } = await renderWithProviders(<LoginScreen />);

    expect(getByText('Inicia sesión')).toBeTruthy();
    await fireEvent.press(getByText('Crear una cuenta'));
    expect(mockPush).toHaveBeenCalledWith('/register');
    expect(getByTestId('login-submit')).toBeTruthy();
  });

  it('navega a recuperar contraseña desde el enlace del login', async () => {
    const { getByTestId, getByText } = await renderWithProviders(<LoginScreen />);

    expect(getByText('¿Has olvidado tu contraseña?')).toBeTruthy();
    await fireEvent.press(getByTestId('login-forgot'));
    expect(mockPush).toHaveBeenCalledWith('/forgot-password');
  });

  it('valida los campos obligatorios sin llamar al servicio', async () => {
    const { getByTestId, getByText } = await renderWithProviders(<LoginScreen />);

    await fireEvent.press(getByTestId('login-submit'));

    expect(getByText('Escribe tu correo electrónico.')).toBeTruthy();
    expect(getByText('Escribe una contraseña.')).toBeTruthy();
    expect(mockLogin).not.toHaveBeenCalled();
  });

  it('envía las credenciales al store de sesión', async () => {
    mockLogin.mockResolvedValueOnce(undefined);
    const { getByTestId } = await renderWithProviders(<LoginScreen />);

    await fireEvent.changeText(getByTestId('login-email'), 'ana@example.com');
    await fireEvent.changeText(getByTestId('login-password'), 'secreta123');
    await fireEvent.press(getByTestId('login-submit'));

    await waitFor(() => {
      expect(mockLogin).toHaveBeenCalledWith('ana@example.com', 'secreta123');
    });
  });

  it('traduce el error de credenciales del backend', async () => {
    mockLogin.mockRejectedValueOnce(new ApiError({ status: 401, code: 'invalid_credentials' }));
    const { getByTestId, findByText } = await renderWithProviders(<LoginScreen />);

    await fireEvent.changeText(getByTestId('login-email'), 'ana@example.com');
    await fireEvent.changeText(getByTestId('login-password'), 'incorrecta');
    await fireEvent.press(getByTestId('login-submit'));

    expect(await findByText('El correo o la contraseña no son correctos.')).toBeTruthy();
  });
});

describe('RegisterScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('valida los campos obligatorios', async () => {
    const { getByTestId, getByText } = await renderWithProviders(<RegisterScreen />);

    await fireEvent.press(getByTestId('register-submit'));

    expect(getByText('Escribe tu nombre.')).toBeTruthy();
    expect(getByText('Escribe tu correo electrónico.')).toBeTruthy();
    expect(getByText('Escribe una contraseña.')).toBeTruthy();
    expect(mockRegister).not.toHaveBeenCalled();
  });

  it('registra con los datos del formulario y muestra errores traducidos', async () => {
    mockRegister.mockRejectedValueOnce(new ApiError({ status: 409, code: 'duplicate_email' }));
    const { getByTestId, findByText } = await renderWithProviders(<RegisterScreen />);

    await fireEvent.changeText(getByTestId('register-name'), 'Ana');
    await fireEvent.changeText(getByTestId('register-email'), 'ana@example.com');
    await fireEvent.changeText(getByTestId('register-password'), 'secreta123');
    await fireEvent.press(getByTestId('register-submit'));

    await waitFor(() => {
      expect(mockRegister).toHaveBeenCalledWith({
        displayName: 'Ana',
        email: 'ana@example.com',
        password: 'secreta123',
      });
    });
    expect(await findByText('Ya existe una cuenta con ese correo.')).toBeTruthy();
  });

  it('vuelve al login con el botón de retroceso', async () => {
    const { getByText } = await renderWithProviders(<RegisterScreen />);
    await fireEvent.press(getByText('Inicia sesión'));
    expect(mockBack).toHaveBeenCalled();
  });
});
