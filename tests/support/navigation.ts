export function createRouter({ fail = false } = {}) {
  const calls: unknown[][] = [];
  return {
    calls,
    prefetch: (href: string, options?: unknown) => {
      calls.push(["prefetch", href, options]);
      if (fail) throw new Error("prefetch failed");
    },
    push: (href: string, options?: unknown) => {
      calls.push(["push", href, options]);
      if (fail) throw new Error("push failed");
    },
    replace: (href: string, options?: unknown) =>
      calls.push(["replace", href, options]),
  };
}

export const flushPromises = async () => {
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
};

export const deferred = () => {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => (resolve = done));
  return { promise, resolve };
};
