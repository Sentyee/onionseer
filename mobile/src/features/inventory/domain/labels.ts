import type { FoodGroup } from '@/src/features/catalog/domain/catalog';
import type { ItemKind, ItemState, Location, Unit } from './types';

/** Claves i18next para los valores de los enums del inventario. */
export function locationLabelKey(location: Location): string {
  return `inventory.locations.${location}`;
}

export function unitLabelKey(unit: Unit): string {
  return `inventory.units.${unit}`;
}

export function stateLabelKey(state: ItemState): string {
  return `inventory.states.${state}`;
}

export function kindLabelKey(kind: ItemKind): string {
  return `inventory.kinds.${kind}`;
}

export function foodGroupLabelKey(group: FoodGroup): string {
  return `inventory.foodGroup.groups.${group}`;
}
