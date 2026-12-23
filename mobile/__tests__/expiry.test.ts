import type { FoodCatalogEntry, ShelfLifeRule } from '@/src/features/catalog/domain/catalog';
import {
  addDaysToIsoDate,
  calculateExpiry,
  daysBetweenIsoDates,
  describeExpiry,
  findShelfLifeRule,
  isValidIsoCalendarDate,
  localDateOfInstant,
  type ExpiryInput,
} from '@/src/features/inventory/domain/expiry/expiry';
import type { ExpiryCatalogLookup } from '@/src/features/inventory/domain/types';

const T1 = '2026-01-01T00:00:00.000Z';

const CALABAZA: FoodCatalogEntry = {
  id: 'food-calabaza',
  nameEs: 'Calabaza',
  nameEn: 'Pumpkin',
  foodGroup: 'VERDURA',
  defaultUnit: 'KG',
  createdAt: T1,
  updatedAt: T1,
};
const LECHE: FoodCatalogEntry = {
  id: 'food-leche',
  nameEs: 'Leche',
  nameEn: 'Milk',
  foodGroup: 'LACTEO',
  defaultUnit: 'L',
  createdAt: T1,
  updatedAt: T1,
};
const PLATO: FoodCatalogEntry = {
  id: 'food-plato',
  nameEs: 'Plato preparado',
  nameEn: 'Prepared dish',
  foodGroup: 'PLATO_PREPARADO',
  defaultUnit: 'UNIT',
  createdAt: T1,
  updatedAt: T1,
};

function rule(
  id: string,
  scope: { foodId?: string; foodGroup?: ShelfLifeRule['foodGroup'] },
  location: ShelfLifeRule['location'],
  state: ShelfLifeRule['state'],
  days: number,
): ShelfLifeRule {
  return {
    id,
    foodId: scope.foodId ?? null,
    foodGroup: scope.foodGroup ?? null,
    location,
    state,
    days,
    notesEs: null,
    notesEn: null,
    createdAt: T1,
    updatedAt: T1,
  };
}

const RULES: ShelfLifeRule[] = [
  rule('r-cal-pantry', { foodId: CALABAZA.id }, 'PANTRY', 'SEALED', 90),
  rule('r-cal-fridge-open', { foodId: CALABAZA.id }, 'FRIDGE', 'OPENED', 5),
  rule('r-cal-freezer', { foodId: CALABAZA.id }, 'FREEZER', 'SEALED', 300),
  rule('r-cal-thawed', { foodId: CALABAZA.id }, null, 'THAWED', 2),
  rule('r-verdura-fridge-open', { foodGroup: 'VERDURA' }, 'FRIDGE', 'OPENED', 4),
  rule('r-verdura-pantry', { foodGroup: 'VERDURA' }, 'PANTRY', 'SEALED', 14),
  rule('r-verdura-freezer-open', { foodGroup: 'VERDURA' }, 'FREEZER', 'OPENED', 60),
  rule('r-lacteo-pantry', { foodGroup: 'LACTEO' }, 'PANTRY', 'SEALED', 10),
  rule('r-lacteo-fridge', { foodGroup: 'LACTEO' }, 'FRIDGE', 'SEALED', 7),
  rule('r-lacteo-fridge-open', { foodGroup: 'LACTEO' }, 'FRIDGE', 'OPENED', 3),
  rule('r-lacteo-freezer', { foodGroup: 'LACTEO' }, 'FREEZER', 'SEALED', 90),
  rule('r-lacteo-thawed', { foodGroup: 'LACTEO' }, null, 'THAWED', 1),
  rule('r-plato-pantry', { foodGroup: 'PLATO_PREPARADO' }, 'PANTRY', 'SEALED', 1),
  rule('r-plato-fridge-open', { foodGroup: 'PLATO_PREPARADO' }, 'FRIDGE', 'OPENED', 2),
  rule('r-plato-freezer', { foodGroup: 'PLATO_PREPARADO' }, 'FREEZER', 'SEALED', 90),
  rule('r-plato-thawed', { foodGroup: 'PLATO_PREPARADO' }, null, 'THAWED', 2),
];

function makeLookup(
  foods: readonly FoodCatalogEntry[] = [CALABAZA, LECHE, PLATO],
  rules: readonly ShelfLifeRule[] = RULES,
): ExpiryCatalogLookup {
  return {
    getFood: (foodId) => foods.find((food) => food.id === foodId) ?? null,
    listRules: () => rules,
  };
}

function input(overrides: Partial<ExpiryInput> = {}): ExpiryInput {
  return {
    kind: 'INGREDIENT',
    state: 'SEALED',
    location: 'PANTRY',
    catalogFoodId: CALABAZA.id,
    foodGroup: null,
    purchasedOn: '2026-06-01',
    printedExpiry: null,
    createdAt: '2026-06-01T10:00:00.000Z',
    locationSince: '2026-06-01T10:00:00.000Z',
    openedAt: null,
    thawedAt: null,
    ...overrides,
  };
}

const MADRID = 'Europe/Madrid';

describe('fechas naturales y zona horaria del hogar', () => {
  it('suma días naturales con fin de año y años bisiestos', () => {
    expect(addDaysToIsoDate('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDaysToIsoDate('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysToIsoDate('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDaysToIsoDate('2028-02-29', 1)).toBe('2028-03-01');
    expect(addDaysToIsoDate('2027-02-28', 1)).toBe('2027-03-01');
    expect(addDaysToIsoDate('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDaysToIsoDate('2026-06-15', 90)).toBe('2026-09-13');
    expect(daysBetweenIsoDates('2026-12-31', '2027-01-01')).toBe(1);
    expect(daysBetweenIsoDates('2028-02-28', '2028-03-01')).toBe(2);
    expect(isValidIsoCalendarDate('2026-02-29')).toBe(false);
    expect(isValidIsoCalendarDate('2028-02-29')).toBe(true);
  });

  it('convierte instantes UTC al día local del hogar sin depender del dispositivo', () => {
    const instant = '2026-06-01T22:30:00.000Z';
    expect(localDateOfInstant(instant, 'Europe/Madrid')).toBe('2026-06-02');
    expect(localDateOfInstant(instant, 'UTC')).toBe('2026-06-01');
    expect(localDateOfInstant(instant, 'America/New_York')).toBe('2026-06-01');
    // Cambio de hora de verano en Madrid (29/03/2026): 23:30Z ya es día siguiente.
    expect(localDateOfInstant('2026-03-29T23:30:00.000Z', MADRID)).toBe('2026-03-30');
    expect(localDateOfInstant('2026-10-25T22:30:00.000Z', MADRID)).toBe('2026-10-25');
    // El resultado no cambia aunque la zona del proceso sea otra.
    expect(localDateOfInstant(instant, MADRID)).toBe('2026-06-02');
  });
});

describe('motor de caducidad: tabla por situación', () => {
  const lookup = makeLookup();

  it('SEALED en Despensa/Nevera usa la fecha impresa si existe (PRINTED)', () => {
    expect(
      calculateExpiry(input({ location: 'PANTRY', printedExpiry: '2026-07-15' }), lookup, MADRID),
    ).toEqual({ status: 'calculated', expiresOn: '2026-07-15', expirySource: 'PRINTED' });
    expect(
      calculateExpiry(
        input({
          location: 'FRIDGE',
          catalogFoodId: LECHE.id,
          printedExpiry: '2026-06-20',
        }),
        lookup,
        MADRID,
      ),
    ).toEqual({ status: 'calculated', expiresOn: '2026-06-20', expirySource: 'PRINTED' });
  });

  it('SEALED sin fecha impresa suma la regla a purchased_on o al día de alta local', () => {
    expect(calculateExpiry(input(), lookup, MADRID)).toEqual({
      status: 'calculated',
      expiresOn: '2026-08-30',
      expirySource: 'RULE',
    });
    // Sin purchased_on usa createdAt convertido a fecha local del hogar.
    expect(
      calculateExpiry(
        input({
          purchasedOn: null,
          createdAt: '2026-06-01T22:30:00.000Z',
        }),
        lookup,
        MADRID,
      ),
    ).toEqual({ status: 'calculated', expiresOn: '2026-08-31', expirySource: 'RULE' });
    expect(
      calculateExpiry(
        input({ location: 'FRIDGE', catalogFoodId: LECHE.id, purchasedOn: '2026-06-01' }),
        lookup,
        MADRID,
      ),
    ).toEqual({ status: 'calculated', expiresOn: '2026-06-08', expirySource: 'RULE' });
  });

  it('OPENED en Despensa/Nevera usa opened_at + regla y la impresa si gana (empate = impresa)', () => {
    // opened_at 22:30Z del 1 de junio = 2 de junio local en Madrid; +5 = 7 de junio.
    expect(
      calculateExpiry(
        input({
          state: 'OPENED',
          location: 'FRIDGE',
          openedAt: '2026-06-01T22:30:00.000Z',
          printedExpiry: '2026-06-20',
        }),
        lookup,
        MADRID,
      ),
    ).toEqual({ status: 'calculated', expiresOn: '2026-06-07', expirySource: 'RULE' });

    // La impresa anterior gana.
    expect(
      calculateExpiry(
        input({
          state: 'OPENED',
          location: 'FRIDGE',
          openedAt: '2026-06-01T10:00:00.000Z',
          printedExpiry: '2026-06-04',
        }),
        lookup,
        MADRID,
      ),
    ).toEqual({ status: 'calculated', expiresOn: '2026-06-04', expirySource: 'PRINTED' });

    // Empate: gana la impresa.
    expect(
      calculateExpiry(
        input({
          state: 'OPENED',
          location: 'FRIDGE',
          openedAt: '2026-06-01T10:00:00.000Z',
          printedExpiry: '2026-06-06',
        }),
        lookup,
        MADRID,
      ),
    ).toEqual({ status: 'calculated', expiresOn: '2026-06-06', expirySource: 'PRINTED' });

    // Sin impresa: regla.
    expect(
      calculateExpiry(
        input({
          state: 'OPENED',
          location: 'FRIDGE',
          openedAt: '2026-06-01T10:00:00.000Z',
          printedExpiry: null,
        }),
        lookup,
        MADRID,
      ),
    ).toEqual({ status: 'calculated', expiresOn: '2026-06-06', expirySource: 'RULE' });
  });

  it('OPENED sin regla pide fecha aunque haya impresa; sin opened_at pide fecha', () => {
    expect(
      calculateExpiry(
        input({
          state: 'OPENED',
          location: 'PANTRY',
          catalogFoodId: LECHE.id,
          openedAt: '2026-06-01T10:00:00.000Z',
          printedExpiry: '2026-06-20',
        }),
        lookup,
        MADRID,
      ),
    ).toEqual({ status: 'missing', reason: 'missing_rule' });
    expect(
      calculateExpiry(
        input({
          state: 'OPENED',
          location: 'FRIDGE',
          openedAt: null,
          printedExpiry: '2026-06-20',
        }),
        lookup,
        MADRID,
      ),
    ).toEqual({ status: 'missing', reason: 'missing_timestamp' });
  });

  it('congelador (SEALED u OPENED) usa location_since + regla e ignora la impresa', () => {
    expect(
      calculateExpiry(
        input({
          location: 'FREEZER',
          locationSince: '2026-06-15T10:00:00.000Z',
          printedExpiry: '2026-06-20',
        }),
        lookup,
        MADRID,
      ),
    ).toEqual({ status: 'calculated', expiresOn: '2027-04-11', expirySource: 'RULE' });

    // OPENED en congelador: regla FREEZER OPENED por grupo, sin usar opened_at.
    expect(
      calculateExpiry(
        input({
          state: 'OPENED',
          location: 'FREEZER',
          locationSince: '2026-06-10T22:30:00.000Z',
          openedAt: null,
          printedExpiry: '2026-06-20',
        }),
        lookup,
        MADRID,
      ),
    ).toEqual({ status: 'calculated', expiresOn: '2026-08-10', expirySource: 'RULE' });
  });

  it('THAWED usa thawed_at + regla de descongelado, ignore ubicación e impresa', () => {
    for (const location of ['FREEZER', 'FRIDGE', 'PANTRY'] as const) {
      expect(
        calculateExpiry(
          input({
            state: 'THAWED',
            location,
            thawedAt: '2026-06-15T22:30:00.000Z',
            printedExpiry: '2026-06-16',
            locationSince: '2026-06-01T10:00:00.000Z',
          }),
          lookup,
          MADRID,
        ),
      ).toEqual({ status: 'calculated', expiresOn: '2026-06-18', expirySource: 'RULE' });
    }
    expect(calculateExpiry(input({ state: 'THAWED', thawedAt: null }), lookup, MADRID)).toEqual({
      status: 'missing',
      reason: 'missing_timestamp',
    });
    expect(
      calculateExpiry(
        input({
          state: 'THAWED',
          catalogFoodId: null,
          thawedAt: '2026-06-15T10:00:00.000Z',
        }),
        lookup,
        MADRID,
      ),
    ).toEqual({ status: 'missing', reason: 'missing_rule' });
  });

  it('platos preparados usan PLATO_PREPARADO y como base location_since', () => {
    expect(
      calculateExpiry(
        input({
          kind: 'PREPARED_DISH',
          catalogFoodId: null,
          purchasedOn: '2026-05-01',
          location: 'PANTRY',
          locationSince: '2026-06-10T10:00:00.000Z',
          createdAt: '2026-05-01T10:00:00.000Z',
        }),
        lookup,
        MADRID,
      ),
    ).toEqual({ status: 'calculated', expiresOn: '2026-06-11', expirySource: 'RULE' });

    expect(
      calculateExpiry(
        input({
          kind: 'PREPARED_DISH',
          catalogFoodId: null,
          location: 'FREEZER',
          locationSince: '2026-06-10T10:00:00.000Z',
          printedExpiry: '2026-06-11',
        }),
        lookup,
        MADRID,
      ),
    ).toEqual({ status: 'calculated', expiresOn: '2026-09-08', expirySource: 'RULE' });

    expect(
      calculateExpiry(
        input({
          kind: 'PREPARED_DISH',
          catalogFoodId: null,
          location: 'FREEZER',
          locationSince: '2026-06-10T10:00:00.000Z',
          thawedAt: '2026-06-16T10:00:00.000Z',
          state: 'THAWED',
        }),
        lookup,
        MADRID,
      ),
    ).toEqual({ status: 'calculated', expiresOn: '2026-06-18', expirySource: 'RULE' });

    expect(
      calculateExpiry(
        input({
          kind: 'PREPARED_DISH',
          catalogFoodId: null,
          state: 'OPENED',
          location: 'FRIDGE',
          openedAt: '2026-06-16T10:00:00.000Z',
          locationSince: '2026-06-10T10:00:00.000Z',
        }),
        lookup,
        MADRID,
      ),
    ).toEqual({ status: 'calculated', expiresOn: '2026-06-18', expirySource: 'RULE' });
  });

  it('prioriza la regla del alimento sobre la del grupo y no inventa si falta', () => {
    // Calabaza tiene regla propia de nevera abierta (5) frente a la del grupo VERDURA (4).
    expect(
      calculateExpiry(
        input({
          state: 'OPENED',
          location: 'FRIDGE',
          openedAt: '2026-06-01T10:00:00.000Z',
        }),
        lookup,
        MADRID,
      ),
    ).toEqual({ status: 'calculated', expiresOn: '2026-06-06', expirySource: 'RULE' });

    // Un producto personalizado sin catálogo no tiene grupo: no hay regla.
    expect(calculateExpiry(input({ catalogFoodId: null }), lookup, MADRID)).toEqual({
      status: 'missing',
      reason: 'missing_rule',
    });
    expect(
      calculateExpiry(
        input({
          catalogFoodId: 'food-desconocido',
          state: 'OPENED',
          openedAt: '2026-06-01T10:00:00.000Z',
        }),
        lookup,
        MADRID,
      ),
    ).toEqual({ status: 'missing', reason: 'missing_rule' });
    // Sin regla de grupo para esa combinación.
    expect(
      calculateExpiry(
        input({ catalogFoodId: LECHE.id, location: 'FREEZER', state: 'OPENED' }),
        lookup,
        MADRID,
      ),
    ).toEqual({ status: 'missing', reason: 'missing_rule' });
  });

  it('usa foodGroup como respaldo sin alimento concreto y el alimento del catálogo manda si existe', () => {
    // Sin catalogFoodId: aplica la regla de grupo LACTEO en despensa (10 días).
    expect(
      calculateExpiry(
        input({ catalogFoodId: null, foodGroup: 'LACTEO', location: 'PANTRY' }),
        lookup,
        MADRID,
      ),
    ).toEqual({ status: 'calculated', expiresOn: '2026-06-11', expirySource: 'RULE' });

    // Alimento desconocido en la caché local: se usa el grupo de respaldo.
    expect(
      calculateExpiry(
        input({
          catalogFoodId: 'food-no-sincronizado',
          foodGroup: 'LACTEO',
          state: 'OPENED',
          location: 'FRIDGE',
          openedAt: '2026-06-01T10:00:00.000Z',
        }),
        lookup,
        MADRID,
      ),
    ).toEqual({ status: 'calculated', expiresOn: '2026-06-04', expirySource: 'RULE' });

    // Con alimento concreto manda su grupo aunque el respaldo diga otro.
    expect(
      calculateExpiry(
        input({
          catalogFoodId: CALABAZA.id,
          foodGroup: 'LACTEO',
          state: 'OPENED',
          location: 'FRIDGE',
          openedAt: '2026-06-01T10:00:00.000Z',
        }),
        lookup,
        MADRID,
      ),
    ).toEqual({ status: 'calculated', expiresOn: '2026-06-06', expirySource: 'RULE' });
  });

  it('findShelfLifeRule exige combinación exacta y trata THAWED sin ubicación', () => {
    expect(
      findShelfLifeRule(RULES, { foodId: CALABAZA.id, foodGroup: 'VERDURA' }, 'FRIDGE', 'OPENED')
        ?.days,
    ).toBe(5);
    expect(
      findShelfLifeRule(RULES, { foodId: LECHE.id, foodGroup: 'LACTEO' }, 'PANTRY', 'OPENED'),
    ).toBeNull();
    expect(
      findShelfLifeRule(RULES, { foodId: CALABAZA.id, foodGroup: 'VERDURA' }, 'FREEZER', 'THAWED')
        ?.days,
    ).toBe(2);
  });

  it('describeExpiry calcula caducado/hoy/en días con el día local del hogar', () => {
    const now = '2026-06-15T22:30:00.000Z'; // 16 de junio local en Madrid, 15 en UTC
    expect(describeExpiry(null, now, MADRID)).toEqual({ kind: 'none' });
    expect(describeExpiry('2026-06-14', now, MADRID)).toEqual({ kind: 'expired', daysPast: 2 });
    expect(describeExpiry('2026-06-16', now, MADRID)).toEqual({ kind: 'today' });
    expect(describeExpiry('2026-06-17', now, MADRID)).toEqual({ kind: 'in_days', days: 1 });
    expect(describeExpiry('2026-06-15', now, 'UTC')).toEqual({ kind: 'today' });
    expect(describeExpiry('2026-06-16', now, 'UTC')).toEqual({ kind: 'in_days', days: 1 });
  });
});
