export type FieldErrorKeys<K extends string> = Partial<Record<K, string>>;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateEmail(email: string): string | null {
  const trimmed = email.trim();
  if (trimmed.length === 0) {
    return 'validation.emailRequired';
  }
  if (trimmed.length > 255 || !EMAIL_PATTERN.test(trimmed)) {
    return 'validation.emailInvalid';
  }
  return null;
}

export function validatePassword(password: string): string | null {
  if (password.length === 0) {
    return 'validation.passwordRequired';
  }
  if (password.length < 8 || password.length > 72) {
    return 'validation.passwordLength';
  }
  return null;
}

export function validateDisplayName(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed.length === 0) {
    return 'validation.displayNameRequired';
  }
  if (trimmed.length > 100) {
    return 'validation.displayNameLength';
  }
  return null;
}

export interface LoginFormValues {
  email: string;
  password: string;
}

export function validateLoginForm(values: LoginFormValues): FieldErrorKeys<keyof LoginFormValues> {
  const errors: FieldErrorKeys<keyof LoginFormValues> = {};
  const email = validateEmail(values.email);
  if (email) {
    errors.email = email;
  }
  if (values.password.length === 0) {
    errors.password = 'validation.passwordRequired';
  }
  return errors;
}

export interface RegisterFormValues {
  displayName: string;
  email: string;
  password: string;
}

export function validateRegisterForm(
  values: RegisterFormValues,
): FieldErrorKeys<keyof RegisterFormValues> {
  const errors: FieldErrorKeys<keyof RegisterFormValues> = {};
  const displayName = validateDisplayName(values.displayName);
  if (displayName) {
    errors.displayName = displayName;
  }
  const email = validateEmail(values.email);
  if (email) {
    errors.email = email;
  }
  const password = validatePassword(values.password);
  if (password) {
    errors.password = password;
  }
  return errors;
}

export interface ForgotPasswordFormValues {
  email: string;
}

export function validateForgotPasswordForm(
  values: ForgotPasswordFormValues,
): FieldErrorKeys<keyof ForgotPasswordFormValues> {
  const errors: FieldErrorKeys<keyof ForgotPasswordFormValues> = {};
  const email = validateEmail(values.email);
  if (email) {
    errors.email = email;
  }
  return errors;
}

export interface ResetPasswordFormValues {
  password: string;
  confirmPassword: string;
}

export function validateResetPasswordForm(
  values: ResetPasswordFormValues,
): FieldErrorKeys<keyof ResetPasswordFormValues> {
  const errors: FieldErrorKeys<keyof ResetPasswordFormValues> = {};
  const password = validatePassword(values.password);
  if (password) {
    errors.password = password;
  }
  if (values.confirmPassword.length === 0) {
    errors.confirmPassword = 'validation.confirmPasswordRequired';
  } else if (values.confirmPassword !== values.password) {
    errors.confirmPassword = 'validation.passwordMismatch';
  }
  return errors;
}

export function hasErrors(errors: Record<string, string | undefined>): boolean {
  return Object.values(errors).some((value) => value !== undefined);
}
