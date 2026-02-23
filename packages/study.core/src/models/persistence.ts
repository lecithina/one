/**
 * Simple in-memory key-value store replacing localStorage for non-browser contexts.
 * In the Electron main process, localStorage is not available.
 */
const store = new Map<string, string>();

export const studyStorage = {
    get(key: string): string | null {
        return store.get(key) ?? null;
    },
    set(key: string, value: string): void {
        store.set(key, value);
    },
    remove(key: string): void {
        store.delete(key);
    },
    clear(): void {
        store.clear();
    }
};
