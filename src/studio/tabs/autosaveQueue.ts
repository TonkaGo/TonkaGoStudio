export function createAutosaveQueue<T>(
  save: (value: T) => Promise<void>,
  onSaved: (value: T) => void,
  onError: (error: unknown) => void,
) {
  let running = false;
  let pending: { value: T } | null = null;
  const operations: (() => Promise<void>)[] = [];
  let disposed = false;

  const drain = async () => {
    if (running) return;
    running = true;
    while (operations.length > 0) {
      const operation = operations.shift();
      if (operation) await operation();
    }
    running = false;
  };

  return {
    submit(value: T) {
      if (disposed) return;
      if (pending) {
        pending.value = value;
        return;
      }
      const current = { value };
      pending = current;
      operations.push(async () => {
        if (pending === current) pending = null;
        if (disposed) return;
        try {
          await save(current.value);
          if (!disposed) onSaved(current.value);
        } catch (error) {
          if (!disposed) onError(error);
        }
      });
      void drain();
    },
    run<R>(operation: () => Promise<R>): Promise<R> {
      if (disposed) return Promise.reject(new Error("Document write queue is closed"));
      pending = null;
      return new Promise<R>((resolve, reject) => {
        operations.push(async () => {
          try {
            resolve(await operation());
          } catch (error) {
            reject(error);
          }
        });
        void drain();
      });
    },
    dispose() {
      disposed = true;
      pending = null;
    },
  };
}
