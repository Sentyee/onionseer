import {
  hasErrors,
  validateDisplayName,
  validateEmail,
  validateLoginForm,
  validatePassword,
  validateRegisterForm,
} from '@/src/features/auth/domain/validation';
import {
  validateHouseholdName,
  validateJoinCode,
} from '@/src/features/household/domain/validation';

describe('validaciones de formularios', () => {
  it('valida el email', () => {
    expect(validateEmail('')).toBe('validation.emailRequired');
    expect(validateEmail('   ')).toBe('validation.emailRequired');
    expect(validateEmail('no-es-email')).toBe('validation.emailInvalid');
    expect(validateEmail('a@b')).toBe('validation.emailInvalid');
    expect(validateEmail('ana@example.com')).toBeNull();
    expect(validateEmail(`a@b.co`)).toBeNull();
  });

  it('valida la contraseña entre 8 y 72 caracteres', () => {
    expect(validatePassword('')).toBe('validation.passwordRequired');
    expect(validatePassword('1234567')).toBe('validation.passwordLength');
    expect(validatePassword('a'.repeat(73))).toBe('validation.passwordLength');
    expect(validatePassword('12345678')).toBeNull();
    expect(validatePassword('a'.repeat(72))).toBeNull();
  });

  it('valida el nombre visible', () => {
    expect(validateDisplayName('  ')).toBe('validation.displayNameRequired');
    expect(validateDisplayName('x'.repeat(101))).toBe('validation.displayNameLength');
    expect(validateDisplayName('Ana')).toBeNull();
  });

  it('valida el formulario de login', () => {
    const empty = validateLoginForm({ email: '', password: '' });
    expect(empty.email).toBe('validation.emailRequired');
    expect(empty.password).toBe('validation.passwordRequired');
    expect(hasErrors(empty)).toBe(true);

    const onlyPasswordMissing = validateLoginForm({
      email: 'ana@example.com',
      password: '',
    });
    expect(onlyPasswordMissing.email).toBeUndefined();
    expect(onlyPasswordMissing.password).toBe('validation.passwordRequired');

    expect(hasErrors(validateLoginForm({ email: 'ana@example.com', password: 'secreta' }))).toBe(
      false,
    );
  });

  it('valida el formulario de registro completo', () => {
    const errors = validateRegisterForm({
      displayName: '',
      email: 'mal',
      password: 'corta',
    });
    expect(errors).toEqual({
      displayName: 'validation.displayNameRequired',
      email: 'validation.emailInvalid',
      password: 'validation.passwordLength',
    });
    expect(
      hasErrors(
        validateRegisterForm({
          displayName: 'Ana',
          email: 'ana@example.com',
          password: 'contraseña',
        }),
      ),
    ).toBe(false);
  });

  it('valida nombre de hogar y código de invitación', () => {
    expect(validateHouseholdName(' ')).toBe('validation.householdNameRequired');
    expect(validateHouseholdName('x'.repeat(101))).toBe('validation.householdNameLength');
    expect(validateHouseholdName('Casa')).toBeNull();

    expect(validateJoinCode('')).toBe('validation.joinCodeRequired');
    expect(validateJoinCode(' ')).toBe('validation.joinCodeRequired');
    expect(validateJoinCode('x'.repeat(33))).toBe('validation.joinCodeLength');
    expect(validateJoinCode('ABC123')).toBeNull();
  });
});
