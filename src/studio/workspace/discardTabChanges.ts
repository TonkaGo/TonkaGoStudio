// An editor can serialize server-side cleanup with its in-flight writes.
const handlers = new Map<string, () => Promise<void>>();

export function registerDiscard(key: string, handler: () => Promise<void>) {
  handlers.set(key, handler);
  return () => {
    if (handlers.get(key) === handler) handlers.delete(key);
  };
}

export async function discardTabChanges(key: string) {
  await handlers.get(key)?.();
}
