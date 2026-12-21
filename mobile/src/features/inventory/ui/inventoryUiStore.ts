import { create } from 'zustand';

import type { Location } from '@/src/features/inventory/domain/types';

interface InventoryUiState {
  /** Pestaña activa (Despensa/Nevera/Congelador). Estado solo de UI, en memoria. */
  location: Location;
  setLocation(location: Location): void;
}

export const useInventoryUiStore = create<InventoryUiState>((set) => ({
  location: 'PANTRY',
  setLocation(location) {
    set({ location });
  },
}));
