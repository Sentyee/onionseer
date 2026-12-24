/**
 * Modelo puro de la configuración nutricional global (objetivos semanales por
 * grupo y equivalencias de ración). No depende de React, Expo ni SQLite.
 */

import { FOOD_GROUPS, isFoodGroup, type FoodGroup } from '@/src/features/catalog/domain/catalog';

export interface NutritionServing {
  grams: number | null;
  milliliters: number | null;
  units: number | null;
}

export interface NutritionGroupTarget {
  group: FoodGroup;
  weeklyTargetRations: number;
  serving: NutritionServing;
}

export interface NutritionTargets {
  version: string;
  updatedAt: string;
  groups: NutritionGroupTarget[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isIsoInstant(value: unknown): value is string {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value));
}

function parseOptionalPositiveNumber(value: unknown, field: string): number | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new Error(`Equivalencia de ración inválida: ${field}`);
  }
  return value;
}

function parseServing(value: unknown): NutritionServing {
  if (!isRecord(value)) {
    throw new Error('Equivalencia de ración inválida');
  }
  const grams = parseOptionalPositiveNumber(value.grams, 'grams');
  const milliliters = parseOptionalPositiveNumber(value.milliliters, 'milliliters');
  const units = parseOptionalPositiveNumber(value.units, 'units');
  if (grams === null && milliliters === null && units === null) {
    throw new Error('La ración debe definir al menos una unidad');
  }
  return { grams, milliliters, units };
}

function parseGroupTarget(value: unknown): NutritionGroupTarget {
  if (!isRecord(value)) {
    throw new Error('Objetivo nutricional por grupo inválido');
  }
  const { group, weeklyTargetRations, serving } = value;
  if (
    !isFoodGroup(group) ||
    typeof weeklyTargetRations !== 'number' ||
    !Number.isFinite(weeklyTargetRations) ||
    weeklyTargetRations < 0
  ) {
    throw new Error('Objetivo nutricional por grupo inválido');
  }
  return {
    group,
    weeklyTargetRations,
    serving: parseServing(serving),
  };
}

/** Valida la respuesta de `GET /nutrition/targets` y garantiza los nueve grupos sin duplicados. */
export function parseNutritionTargetsResponse(value: unknown): NutritionTargets {
  if (!isRecord(value)) {
    throw new Error('Respuesta de objetivos nutricionales inválida');
  }
  const { version, updatedAt, groups } = value;
  if (
    typeof version !== 'string' ||
    version.trim().length === 0 ||
    !isIsoInstant(updatedAt) ||
    !Array.isArray(groups)
  ) {
    throw new Error('Respuesta de objetivos nutricionales inválida');
  }

  const parsed = groups.map(parseGroupTarget);
  const seen = new Set<FoodGroup>();
  for (const target of parsed) {
    if (seen.has(target.group)) {
      throw new Error(`Grupo nutricional duplicado: ${target.group}`);
    }
    seen.add(target.group);
  }
  if (seen.size !== FOOD_GROUPS.length || FOOD_GROUPS.some((group) => !seen.has(group))) {
    throw new Error('La configuración nutricional no define todos los grupos');
  }

  return { version, updatedAt, groups: parsed };
}
