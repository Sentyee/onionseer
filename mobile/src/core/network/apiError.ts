export type ApiErrorCode =
  | 'invalid_credentials'
  | 'duplicate_email'
  | 'invalid_invitation'
  | 'already_member'
  | 'invalid_cursor'
  | 'validation'
  | 'not_found'
  | 'forbidden'
  | 'session_expired'
  | 'barcode_not_found'
  | 'barcode_provider_unavailable'
  | 'receipt_text_mismatch'
  | 'receipt_immutable'
  | 'rate_limited'
  | 'invalid_password_reset'
  | 'account_delete_conflict'
  | 'network'
  | 'timeout'
  | 'server'
  | 'unknown';

export interface FieldError {
  field: string;
  message: string;
}

export interface ProblemDetails {
  title?: unknown;
  status?: unknown;
  detail?: unknown;
  errors?: unknown;
}

export interface ApiErrorInit {
  status: number | null;
  code: ApiErrorCode;
  detail?: string | null;
  fieldErrors?: FieldError[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function parseFieldErrors(raw: unknown): FieldError[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const result: FieldError[] = [];
  for (const item of raw) {
    if (isRecord(item) && typeof item.field === 'string' && typeof item.message === 'string') {
      result.push({ field: item.field, message: item.message });
    }
  }
  return result;
}

/** Error normalizado de la capa de red, con un código traducible por la UI. */
export class ApiError extends Error {
  readonly status: number | null;
  readonly code: ApiErrorCode;
  readonly detail: string | null;
  readonly fieldErrors: FieldError[];

  constructor(init: ApiErrorInit) {
    super(init.detail ?? init.code);
    this.name = 'ApiError';
    this.status = init.status;
    this.code = init.code;
    this.detail = init.detail ?? null;
    this.fieldErrors = init.fieldErrors ?? [];
  }

  static fromProblem(
    status: number,
    body: unknown,
    hints?: Partial<Record<number, ApiErrorCode>>,
  ): ApiError {
    const problem: ProblemDetails = isRecord(body) ? body : {};
    const fieldErrors = parseFieldErrors(problem.errors);
    const detail = typeof problem.detail === 'string' ? problem.detail : null;

    let code: ApiErrorCode;
    const hint = hints?.[status];
    if (hint) {
      code = hint;
    } else if (status === 400 && fieldErrors.length > 0) {
      code = 'validation';
    } else if (status === 401) {
      code = 'session_expired';
    } else if (status === 403) {
      code = 'forbidden';
    } else if (status === 404) {
      code = 'not_found';
    } else if (status === 429) {
      code = 'rate_limited';
    } else if (status >= 500) {
      code = 'server';
    } else {
      code = 'unknown';
    }

    return new ApiError({ status, code, detail, fieldErrors });
  }
}

/** Clave i18next del mensaje legible para un error de la API. */
export function apiErrorKey(error: unknown): string {
  if (error instanceof ApiError) {
    return `errors.${error.code}`;
  }
  return 'errors.unknown';
}
