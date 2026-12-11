"use client";

import { createContext, useContext, useSyncExternalStore } from "react";

/**
 * Which cards are being saved after a drop. Kept outside React state so starting or
 * finishing a save re-renders only the one card it concerns, not every column.
 */
export interface SavingStore {
  add(id: string): void;
  remove(id: string): void;
  has(id: string): boolean;
  subscribe(listener: () => void): () => void;
}

export function createSavingStore(): SavingStore {
  const ids = new Set<string>();
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((l) => l());
  return {
    add(id) {
      if (ids.has(id)) return;
      ids.add(id);
      emit();
    },
    remove(id) {
      if (ids.delete(id)) emit();
    },
    has: (id) => ids.has(id),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export const SavingStoreContext = createContext<SavingStore | null>(null);

const noopSubscribe = () => () => {};

/** True while this ticket's move is being saved. False outside a board. */
export function useIsSaving(ticketId: string): boolean {
  const store = useContext(SavingStoreContext);
  return useSyncExternalStore(
    store ? store.subscribe : noopSubscribe,
    () => (store ? store.has(ticketId) : false),
    () => false
  );
}
