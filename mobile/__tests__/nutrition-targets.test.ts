import type { ApiClient } from '@/src/core/network/apiClient';
import { createNutritionApi } from '@/src/features/nutrition/data/nutritionApi';
import { NutritionTargetsService } from '@/src/features/nutrition/data/nutritionTargetsService';
import {
  parseNutritionTargetsResponse,
  type NutritionGroupTarget,
  type NutritionTargets,
} from '@/src/features/nutrition/domain/nutritionTargets';
import type { NutritionTargetsRepository } from '@/src/features/nutrition/domain/nutritionTargetsRepository';
import { FOOD_GROUPS } from '@/src/features/catalog/domain/catalog';

const UPDATED_AT = '2026-01-01T00:00:00Z';

function buildTargets(overrides: Partial<NutritionTargets> = {}): NutritionTargets {
  const groups: NutritionGroupTarget[] = FOOD_GROUPS.map((group) => ({
    group,
    weeklyTargetRations: group === 'OTROS' ? 0 : 14,
    serving: { grams: 120, milliliters: 120, units: 1 },
  }));
  return {
    version: '1',
    updatedAt: UPDATED_AT,
    groups,
    ...overrides,
  };
}

class MemoryNutritionTargetsRepository implements NutritionTargetsRepository {
  cached: NutritionTargets | null = null;

  getCached(): NutritionTargets | null {
    return this.cached;
  }

  save(targets: NutritionTargets): void {
    this.cached = targets;
  }
}

function stubClient(request: jest.Mock): ApiClient {
  return { request } as unknown as ApiClient;
}

describe('configuración nutricional: dominio y API', () => {
  it('parsea una respuesta válida con todos los grupos y raciones opcionales nulas', () => {
    const targets = buildTargets();
    targets.groups[0] = {
      ...targets.groups[0],
      serving: { grams: null, milliliters: 150, units: null },
    };

    expect(parseNutritionTargetsResponse(targets)).toEqual(targets);
  });

  it('rechaza respuestas incompletas o incoherentes', () => {
    expect(() => parseNutritionTargetsResponse(null)).toThrow();
    expect(() => parseNutritionTargetsResponse({ ...buildTargets(), version: ' ' })).toThrow();
    expect(() => parseNutritionTargetsResponse({ ...buildTargets(), updatedAt: 'ayer' })).toThrow();
    expect(() => parseNutritionTargetsResponse({ ...buildTargets(), groups: {} })).toThrow();

    const invalidGroup = buildTargets();
    invalidGroup.groups[0] = { ...invalidGroup.groups[0], group: 'DULCES' as never };
    expect(() => parseNutritionTargetsResponse(invalidGroup)).toThrow();

    const duplicate = buildTargets();
    duplicate.groups[1] = { ...duplicate.groups[1], group: 'FRUTA' };
    expect(() => parseNutritionTargetsResponse(duplicate)).toThrow();

    const missing = buildTargets();
    missing.groups = missing.groups.slice(0, -1);
    expect(() => parseNutritionTargetsResponse(missing)).toThrow();

    const negativeTarget = buildTargets();
    negativeTarget.groups[0] = { ...negativeTarget.groups[0], weeklyTargetRations: -1 };
    expect(() => parseNutritionTargetsResponse(negativeTarget)).toThrow();

    const emptyServing = buildTargets();
    emptyServing.groups[0] = {
      ...emptyServing.groups[0],
      serving: { grams: null, milliliters: null, units: null },
    };
    expect(() => parseNutritionTargetsResponse(emptyServing)).toThrow();

    const zeroServing = buildTargets();
    zeroServing.groups[0] = {
      ...zeroServing.groups[0],
      serving: { grams: 0, milliliters: null, units: null },
    };
    expect(() => parseNutritionTargetsResponse(zeroServing)).toThrow();
  });

  it('la API llama a GET /nutrition/targets y valida la respuesta', async () => {
    const targets = buildTargets();
    const request = jest.fn(async () => targets);
    const api = createNutritionApi(stubClient(request));

    await expect(api.getTargets()).resolves.toEqual(targets);
    expect(request).toHaveBeenCalledWith('/nutrition/targets');

    const invalidApi = createNutritionApi(stubClient(jest.fn(async () => ({ groups: [] }))));
    await expect(invalidApi.getTargets()).rejects.toThrow();
  });
});

describe('servicio de configuración nutricional', () => {
  it('en línea descarga, valida y guarda la configuración en caché', async () => {
    const targets = buildTargets();
    const repository = new MemoryNutritionTargetsRepository();
    const getTargets = jest.fn(async () => targets);
    const service = new NutritionTargetsService({
      api: { getTargets },
      repository,
      isOnline: async () => true,
    });

    await expect(service.sync()).resolves.toEqual({ status: 'synced', targets });
    expect(getTargets).toHaveBeenCalledTimes(1);
    expect(service.getCached()).toEqual(targets);
  });

  it('sin red no llama a la API y devuelve la caché previa', async () => {
    const targets = buildTargets();
    const repository = new MemoryNutritionTargetsRepository();
    repository.save(targets);
    const getTargets = jest.fn(async () => buildTargets({ version: '2' }));
    const service = new NutritionTargetsService({
      api: { getTargets },
      repository,
      isOnline: async () => false,
    });

    await expect(service.sync()).resolves.toEqual({ status: 'offline', targets });
    expect(getTargets).not.toHaveBeenCalled();
    expect(service.getCached()).toEqual(targets);
  });

  it('sin caché ni red devuelve targets null sin inventar configuración', async () => {
    const repository = new MemoryNutritionTargetsRepository();
    const getTargets = jest.fn(async () => buildTargets());
    const service = new NutritionTargetsService({
      api: { getTargets },
      repository,
      isOnline: async () => false,
    });

    await expect(service.sync()).resolves.toEqual({ status: 'offline', targets: null });
    expect(getTargets).not.toHaveBeenCalled();
  });

  it('si la API falla no pisa la última configuración válida', async () => {
    const previous = buildTargets();
    const repository = new MemoryNutritionTargetsRepository();
    repository.save(previous);
    const getTargets = jest.fn(async () => {
      throw new Error('servidor caído');
    });
    const service = new NutritionTargetsService({
      api: { getTargets },
      repository,
      isOnline: async () => true,
    });

    await expect(service.sync()).rejects.toThrow('servidor caído');
    expect(service.getCached()).toEqual(previous);
  });

  it('comparte una única petición en vuelo entre disparadores concurrentes', async () => {
    const targets = buildTargets();
    let resolveTargets!: (value: NutritionTargets) => void;
    const getTargets = jest.fn(
      () =>
        new Promise<NutritionTargets>((resolve) => {
          resolveTargets = resolve;
        }),
    );
    const repository = new MemoryNutritionTargetsRepository();
    const service = new NutritionTargetsService({
      api: { getTargets },
      repository,
      isOnline: async () => true,
    });

    const first = service.sync();
    const second = service.sync();
    expect(first).toBe(second);
    await Promise.resolve();
    expect(getTargets).toHaveBeenCalledTimes(1);

    resolveTargets(targets);
    await expect(first).resolves.toEqual({ status: 'synced', targets });
    expect(repository.cached).toEqual(targets);

    getTargets.mockResolvedValueOnce(buildTargets({ version: '2' }));
    await expect(service.sync()).resolves.toMatchObject({ status: 'synced' });
    expect(getTargets).toHaveBeenCalledTimes(2);
  });

  it('avisa a los suscriptores cuando guarda una configuración nueva', async () => {
    const targets = buildTargets();
    const repository = new MemoryNutritionTargetsRepository();
    const listener = jest.fn();

    const service = new NutritionTargetsService({
      api: { getTargets: jest.fn(async () => targets) },
      repository,
      isOnline: async () => true,
    });
    const stop = service.subscribe(listener);
    await service.sync();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(repository.cached).toEqual(targets);

    stop();
    await service.sync();
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
