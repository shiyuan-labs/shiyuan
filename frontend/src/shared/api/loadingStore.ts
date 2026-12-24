let activeCount = 0;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

export function beginGlobalLoading() {
  activeCount += 1;
  emit();
}

export function endGlobalLoading() {
  activeCount = Math.max(0, activeCount - 1);
  emit();
}

export function subscribeGlobalLoading(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getGlobalLoadingCount() {
  return activeCount;
}
