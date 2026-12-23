export interface NotificationPreferences {
  daysBeforeDefault: number;
  dailySummary: boolean;
  summaryTime: string;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  daysBeforeDefault: 3,
  dailySummary: false,
  summaryTime: '09:00',
};

export const MIN_DAYS_BEFORE = 1;
export const MAX_DAYS_BEFORE = 30;
export const SUMMARY_TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export interface NotificationPreferencesFormValues {
  daysBeforeDefault: string;
  dailySummary: boolean;
  summaryTime: string;
}

export interface NotificationPreferencesFormErrors {
  daysBeforeDefault?: string;
  summaryTime?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** Valida la respuesta de la API (o un valor guardado) y normaliza la hora. */
export function parseNotificationPreferences(value: unknown): NotificationPreferences {
  if (!isRecord(value)) {
    throw new Error('Respuesta de preferencias de notificación inválida');
  }
  const { daysBeforeDefault, dailySummary, summaryTime } = value;
  if (
    typeof daysBeforeDefault !== 'number' ||
    !Number.isInteger(daysBeforeDefault) ||
    daysBeforeDefault < MIN_DAYS_BEFORE ||
    daysBeforeDefault > MAX_DAYS_BEFORE ||
    typeof dailySummary !== 'boolean' ||
    typeof summaryTime !== 'string' ||
    !SUMMARY_TIME_PATTERN.test(summaryTime)
  ) {
    throw new Error('Respuesta de preferencias de notificación inválida');
  }
  return { daysBeforeDefault, dailySummary, summaryTime };
}

export function notificationPreferencesToForm(
  preferences: NotificationPreferences,
): NotificationPreferencesFormValues {
  return {
    daysBeforeDefault: String(preferences.daysBeforeDefault),
    dailySummary: preferences.dailySummary,
    summaryTime: preferences.summaryTime,
  };
}

/** Valida el formulario; devuelve claves i18next de error o los valores listos para el PUT. */
export function validateNotificationPreferencesForm(values: NotificationPreferencesFormValues): {
  errors: NotificationPreferencesFormErrors;
  value: NotificationPreferences | null;
} {
  const errors: NotificationPreferencesFormErrors = {};
  const daysText = values.daysBeforeDefault.trim();
  const days = /^\d+$/.test(daysText) ? Number(daysText) : Number.NaN;
  if (!Number.isInteger(days) || days < MIN_DAYS_BEFORE || days > MAX_DAYS_BEFORE) {
    errors.daysBeforeDefault = 'notifications.preferences.validation.daysInvalid';
  }
  const time = values.summaryTime.trim();
  if (!SUMMARY_TIME_PATTERN.test(time)) {
    errors.summaryTime = 'notifications.preferences.validation.timeInvalid';
  }
  if (errors.daysBeforeDefault || errors.summaryTime) {
    return { errors, value: null };
  }
  return {
    errors,
    value: {
      daysBeforeDefault: days,
      dailySummary: values.dailySummary,
      summaryTime: time,
    },
  };
}
