import {
  FOOD_GROUPS as SCHEMA_FOOD_GROUPS,
  ITEM_STATES as SCHEMA_ITEM_STATES,
  LOCATIONS as SCHEMA_LOCATIONS,
  UNITS as SCHEMA_UNITS,
} from '@/src/core/database/schema';
import type { ApiClient } from '@/src/core/network/apiClient';
import { createCatalogApi } from '@/src/features/catalog/data/catalogApi';
import {
  CatalogSyncService,
  latestRuleTimestamp,
} from '@/src/features/catalog/data/catalogSyncService';
import {
  FOOD_GROUPS,
  FOOD_LOCATIONS,
  FOOD_UNITS,
  SHELF_LIFE_STATES,
  parseFoodCatalogResponse,
  parseShelfLifeRulesResponse,
  searchFoodCatalog,
  type FoodCatalogEntry,
  type ShelfLifeRule,
} from '@/src/features/catalog/domain/catalog';
import { MemoryCatalogRepository } from '../test-utils/memoryCatalogRepository';

const T1 = '2026-01-01T00:00:00.000Z';
const T2 = '2026-02-01T00:00:00.000Z';
const T3 = '2026-03-01T00:00:00.000Z';

const CALABAZA: FoodCatalogEntry = {
  id: '00000000-0000-4000-8000-000000000031',
  nameEs: 'Calabaza',
  nameEn: 'Pumpkin',
  foodGroup: 'VERDURA',
  defaultUnit: 'KG',
  createdAt: T1,
  updatedAt: T1,
};

const ARANDANO: FoodCatalogEntry = {
  id: '00000000-0000-4000-8000-000000000014',
  nameEs: 'Arándano',
  nameEn: 'Blueberry',
  foodGroup: 'FRUTA',
  defaultUnit: 'UNIT',
  createdAt: T1,
  updatedAt: T1,
};

const LECHE: FoodCatalogEntry = {
  id: '00000000-0000-4000-8000-000000000133',
  nameEs: 'Leche',
  nameEn: 'Milk',
  foodGroup: 'LACTEO',
  defaultUnit: 'L',
  createdAt: T1,
  updatedAt: T1,
};

const CALABAZA_PANTRY: ShelfLifeRule = {
  id: '20000000-0000-4000-8000-000000000064',
  foodId: CALABAZA.id,
  foodGroup: null,
  location: 'PANTRY',
  state: 'SEALED',
  days: 90,
  notesEs: 'Calabaza entera en despensa',
  notesEn: 'Whole pumpkin in pantry',
  createdAt: T1,
  updatedAt: T1,
};

const VERDURA_FRIDGE_OPENED: ShelfLifeRule = {
  id: '20000000-0000-4000-8000-000000000010',
  foodId: null,
  foodGroup: 'VERDURA',
  location: 'FRIDGE',
  state: 'OPENED',
  days: 4,
  notesEs: null,
  notesEn: null,
  createdAt: T1,
  updatedAt: T2,
};

const CALABAZA_FREEZER: ShelfLifeRule = {
  id: '20000000-0000-4000-8000-000000000066',
  foodId: CALABAZA.id,
  foodGroup: null,
  location: 'FREEZER',
  state: 'SEALED',
  days: 300,
  notesEs: 'Calabaza congelada',
  notesEn: 'Frozen pumpkin',
  createdAt: T1,
  updatedAt: T1,
};

function stubClient(request: jest.Mock): ApiClient {
  return { request } as unknown as ApiClient;
}

describe('catálogo: dominio y API', () => {
  it('los enums del dominio coinciden exactamente con el esquema SQLite', () => {
    expect([...FOOD_GROUPS]).toEqual([...SCHEMA_FOOD_GROUPS]);
    expect([...FOOD_UNITS]).toEqual([...SCHEMA_UNITS]);
    expect([...FOOD_LOCATIONS]).toEqual([...SCHEMA_LOCATIONS]);
    expect([...SHELF_LIFE_STATES]).toEqual([...SCHEMA_ITEM_STATES]);
  });

  it('parsea respuestas válidas y rechaza alimentos o reglas incoherentes', () => {
    expect(parseFoodCatalogResponse([CALABAZA, ARANDANO])).toEqual([CALABAZA, ARANDANO]);
    expect(parseShelfLifeRulesResponse([CALABAZA_PANTRY, VERDURA_FRIDGE_OPENED])).toEqual([
      CALABAZA_PANTRY,
      VERDURA_FRIDGE_OPENED,
    ]);

    expect(() => parseFoodCatalogResponse({})).toThrow();
    expect(() => parseFoodCatalogResponse([{ ...CALABAZA, foodGroup: 'DULCES' }])).toThrow();
    expect(() => parseFoodCatalogResponse([{ ...CALABAZA, defaultUnit: 'CUP' }])).toThrow();
    expect(() =>
      parseShelfLifeRulesResponse([{ ...CALABAZA_PANTRY, foodGroup: 'VERDURA' }]),
    ).toThrow();
    expect(() => parseShelfLifeRulesResponse([{ ...CALABAZA_PANTRY, location: null }])).toThrow();
    expect(() =>
      parseShelfLifeRulesResponse([
        {
          ...CALABAZA_PANTRY,
          foodId: null,
          foodGroup: 'VERDURA',
          location: null,
          state: 'THAWED',
          days: 0,
        },
      ]),
    ).toThrow();
    expect(() =>
      parseShelfLifeRulesResponse([
        { ...CALABAZA_PANTRY, foodId: null, foodGroup: 'VERDURA', location: null, state: 'THAWED' },
      ]),
    ).not.toThrow();
  });

  it('busca localmente por nombre es/en sin distinguir mayúsculas ni acentos', () => {
    const foods = [CALABAZA, ARANDANO, LECHE];
    expect(searchFoodCatalog(foods, 'calabaza')).toEqual([CALABAZA]);
    expect(searchFoodCatalog(foods, 'PUMPKIN')).toEqual([CALABAZA]);
    expect(searchFoodCatalog(foods, 'arandano')).toEqual([ARANDANO]);
    expect(searchFoodCatalog(foods, 'blueberry')).toEqual([ARANDANO]);
    expect(searchFoodCatalog(foods, '  LECHE  ')).toEqual([LECHE]);
    expect(searchFoodCatalog(foods, 'no-existe')).toEqual([]);
    expect(searchFoodCatalog(foods, '')).toEqual(foods);
  });

  it('la API usa las rutas correctas, codifica since y valida la respuesta', async () => {
    const request = jest.fn(async (path: string) => {
      if (path === '/catalog/foods') {
        return [CALABAZA];
      }
      if (path.startsWith('/catalog/shelf-life-rules')) {
        return [CALABAZA_PANTRY, VERDURA_FRIDGE_OPENED];
      }
      throw new Error(`ruta inesperada: ${path}`);
    });
    const api = createCatalogApi(stubClient(request));

    await expect(api.listFoods()).resolves.toEqual([CALABAZA]);
    expect(request).toHaveBeenNthCalledWith(1, '/catalog/foods');

    await expect(api.listShelfLifeRules(T2)).resolves.toEqual([
      CALABAZA_PANTRY,
      VERDURA_FRIDGE_OPENED,
    ]);
    expect(request).toHaveBeenNthCalledWith(
      2,
      '/catalog/shelf-life-rules?since=2026-02-01T00%3A00%3A00.000Z',
      { statusCodes: { 400: 'validation' } },
    );

    await api.listShelfLifeRules(null);
    expect(request).toHaveBeenNthCalledWith(3, '/catalog/shelf-life-rules', {
      statusCodes: { 400: 'validation' },
    });

    const invalidApi = createCatalogApi(stubClient(jest.fn(async () => ({ foods: [] }))));
    await expect(invalidApi.listFoods()).rejects.toThrow();
  });
});

describe('sincronización del catálogo', () => {
  it('primera descarga guarda alimentos, reglas y metadatos; se pueden consultar sin red', async () => {
    const repository = new MemoryCatalogRepository();
    const listFoods = jest.fn(async (): Promise<FoodCatalogEntry[]> => [CALABAZA, ARANDANO, LECHE]);
    const listRules = jest.fn(async (since: string | null): Promise<ShelfLifeRule[]> => {
      expect(since).toBeNull();
      return [CALABAZA_PANTRY, VERDURA_FRIDGE_OPENED];
    });
    const service = new CatalogSyncService({
      api: { listFoods, listShelfLifeRules: listRules },
      repository,
      isOnline: async () => true,
    });

    const result = await service.sync();

    expect(result).toEqual({ status: 'synced', foods: 3, rules: 2 });
    expect(listFoods).toHaveBeenCalledTimes(1);
    expect(listRules).toHaveBeenCalledWith(null);
    expect(repository.lastSyncedAt).toBe(T2);
    expect(repository.listFoods()).toHaveLength(3);
    expect(repository.searchFoods('calabaza')).toEqual([CALABAZA]);
    expect(repository.searchFoods('pumpkin')).toEqual([CALABAZA]);
    expect(repository.getFood(CALABAZA.id)).toEqual(CALABAZA);
    expect(repository.getFood('desconocido')).toBeNull();
    expect(repository.listRules().find((rule) => rule.id === CALABAZA_PANTRY.id)).toEqual(
      CALABAZA_PANTRY,
    );

    // Con la API caída/no disponible, la caché local sigue respondiendo.
    const offlineApi = {
      listFoods: jest.fn(async () => {
        throw new Error('sin red');
      }),
      listShelfLifeRules: jest.fn(async () => {
        throw new Error('sin red');
      }),
    };
    const offlineService = new CatalogSyncService({
      api: offlineApi,
      repository,
      isOnline: async () => false,
    });
    await expect(offlineService.sync()).resolves.toEqual({
      status: 'offline',
      foods: 0,
      rules: 0,
    });
    expect(offlineApi.listFoods).not.toHaveBeenCalled();
    expect(offlineApi.listShelfLifeRules).not.toHaveBeenCalled();
    expect(repository.searchFoods('calabaza')).toEqual([CALABAZA]);
    expect(repository.listRules()).toHaveLength(2);
  });

  it('repetición idempotente y descarga incremental posterior con since', async () => {
    const repository = new MemoryCatalogRepository();
    let serverFoods = [CALABAZA, ARANDANO];
    let serverRules = [CALABAZA_PANTRY];
    const listFoods = jest.fn(async (): Promise<FoodCatalogEntry[]> => serverFoods);
    const listRules = jest.fn(async (since: string | null): Promise<ShelfLifeRule[]> =>
      serverRules.filter(
        (rule) => since === null || Date.parse(rule.updatedAt) > Date.parse(since),
      ),
    );
    const service = new CatalogSyncService({
      api: { listFoods, listShelfLifeRules: listRules },
      repository,
      isOnline: async () => true,
    });

    await service.sync();
    expect(repository.lastSyncedAt).toBe(T1);
    expect(repository.listFoods()).toHaveLength(2);
    expect(repository.listRules()).toHaveLength(1);

    // Mismo estado del servidor: vuelve a pedir reglas con since, sin duplicar filas.
    await service.sync();
    expect(listRules).toHaveBeenLastCalledWith(T1);
    expect(listFoods).toHaveBeenCalledTimes(2);
    expect(repository.foods.size).toBe(2);
    expect(repository.rules.size).toBe(1);
    expect(repository.lastSyncedAt).toBe(T1);

    // El servidor añade una regla nueva y modifica otra; las reglas viejas no viajan.
    serverFoods = [CALABAZA, ARANDANO, LECHE];
    serverRules = [
      { ...CALABAZA_PANTRY, updatedAt: T1 },
      { ...CALABAZA_FREEZER, updatedAt: T3 },
    ];
    const result = await service.sync();
    expect(result).toEqual({ status: 'synced', foods: 3, rules: 1 });
    expect(listRules).toHaveBeenLastCalledWith(T1);
    expect(repository.foods.size).toBe(3);
    expect(repository.rules.size).toBe(2);
    expect(repository.lastSyncedAt).toBe(T3);
    expect(repository.listRules().find((rule) => rule.id === CALABAZA_FREEZER.id)?.days).toBe(300);
    expect(repository.searchFoods('leche')).toEqual([LECHE]);
  });

  it('si una de las dos respuestas falla no pisa la caché ni avanza el since', async () => {
    const repository = new MemoryCatalogRepository();
    repository.applySync([CALABAZA], [CALABAZA_PANTRY], T1);

    const listFoods = jest.fn(async (): Promise<FoodCatalogEntry[]> => [
      { ...CALABAZA, nameEs: 'Calabaza nueva' },
    ]);
    const listRules = jest.fn(async (): Promise<ShelfLifeRule[]> => {
      throw new Error('servidor caído');
    });
    const service = new CatalogSyncService({
      api: { listFoods, listShelfLifeRules: listRules },
      repository,
      isOnline: async () => true,
    });

    await expect(service.sync()).rejects.toThrow('servidor caído');
    expect(repository.lastSyncedAt).toBe(T1);
    expect(repository.foods.get(CALABAZA.id)?.nameEs).toBe('Calabaza');
    expect(repository.rules.size).toBe(1);
    expect(listRules).toHaveBeenCalledWith(T1);
  });

  it('comparte una única petición en vuelo entre disparadores concurrentes', async () => {
    const repository = new MemoryCatalogRepository();
    let resolveFoods!: (foods: FoodCatalogEntry[]) => void;
    let resolveRules!: (rules: ShelfLifeRule[]) => void;
    const listFoods = jest.fn(async (): Promise<FoodCatalogEntry[]> => [CALABAZA]);
    listFoods.mockImplementationOnce(
      () =>
        new Promise<FoodCatalogEntry[]>((resolve) => {
          resolveFoods = resolve;
        }),
    );
    const listRules = jest.fn(async (): Promise<ShelfLifeRule[]> => [CALABAZA_PANTRY]);
    listRules.mockImplementationOnce(
      () =>
        new Promise<ShelfLifeRule[]>((resolve) => {
          resolveRules = resolve;
        }),
    );
    const service = new CatalogSyncService({
      api: { listFoods, listShelfLifeRules: listRules },
      repository,
      isOnline: async () => true,
    });

    const first = service.sync();
    const second = service.sync();
    expect(first).toBe(second);
    await Promise.resolve();
    expect(listFoods).toHaveBeenCalledTimes(1);
    expect(listRules).toHaveBeenCalledTimes(1);

    resolveFoods([CALABAZA]);
    resolveRules([CALABAZA_PANTRY]);
    await expect(first).resolves.toEqual({ status: 'synced', foods: 1, rules: 1 });
    expect(repository.lastSyncedAt).toBe(T1);

    // Tras terminar, un nuevo disparo vuelve a consultar.
    await service.sync();
    expect(listFoods).toHaveBeenCalledTimes(2);
  });

  it('latestRuleTimestamp conserva el actual si no hay reglas nuevas y elige el mayor', () => {
    expect(latestRuleTimestamp(null, [])).toBeNull();
    expect(latestRuleTimestamp(T1, [])).toBe(T1);
    expect(latestRuleTimestamp(T1, [CALABAZA_PANTRY, VERDURA_FRIDGE_OPENED])).toBe(T2);
    expect(latestRuleTimestamp(T3, [CALABAZA_PANTRY])).toBe(T3);
  });
});
