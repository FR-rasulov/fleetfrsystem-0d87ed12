import "@testing-library/jest-dom";

// Node >= 22 ships an experimental native `localStorage` getter on globalThis
// that resolves to undefined unless the process was started with
// `--localstorage-file`. It shadows jsdom's implementation, so tests that use
// bare `localStorage` see undefined. Provide a small in-memory storage when the
// environment has none; jsdom's own storage is used when it is available.
type WebStorage = Storage;

function isUsableStorage(value: unknown): value is WebStorage {
  return (
    !!value &&
    typeof (value as WebStorage).getItem === "function" &&
    typeof (value as WebStorage).clear === "function"
  );
}

if (!isUsableStorage(globalThis.localStorage)) {
  const store = new Map<string, string>();
  const memoryStorage: WebStorage = {
    get length() {
      return store.size;
    },
    key: (index: number) => [...store.keys()][index] ?? null,
    getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  };
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    writable: true,
    value: memoryStorage,
  });
}

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
  }),
});
