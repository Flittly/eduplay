import { useEffect, useSyncExternalStore } from "react";

let openCount = 0;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) {
    listener();
  }
}

export function registerModalOpen(): () => void {
  openCount += 1;
  emit();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    openCount = Math.max(0, openCount - 1);
    emit();
  };
}

export function useModalPresence(active: boolean = true): void {
  useEffect(() => {
    if (!active) return;
    return registerModalOpen();
  }, [active]);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): boolean {
  return openCount > 0;
}

export function useHasOpenModal(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
