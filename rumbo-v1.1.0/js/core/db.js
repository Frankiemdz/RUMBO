/**
 * Capa de almacenamiento.
 *
 * Define un "adaptador" con una interfaz mínima (getAll, put, putMany, remove, clear).
 * La app nunca habla con IndexedDB directamente: lo hace el Store a través del adaptador.
 * Así, en el futuro se puede añadir un adaptador de sincronización en la nube
 * (p. ej. SyncAdapter que envuelva a IndexedDBAdapter) sin tocar la interfaz.
 */

export const DB_NAME = 'rumbo';
export const DB_VERSION = 2; // v2: asignaturas y sesiones de estudio

/** Colecciones persistidas. Cada registro tiene `id` y `updatedAt`. */
export const COLLECTIONS = [
  'categories',
  'tasks',
  'completions',
  'goals',
  'achievements',
  'shifts',
  'shiftTemplates',
  'daysOff',
  'subjects',
  'studySessions',
  'settings',
  'meta',
];

export class IndexedDBAdapter {
  async open() {
    this.db = await new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const name of COLLECTIONS) {
          if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('La base de datos está bloqueada por otra pestaña.'));
    });
    return this;
  }

  _tx(store, mode, fn) {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(store, mode);
      const os = tx.objectStore(store);
      const result = fn(os);
      tx.oncomplete = () => resolve(result?.result ?? result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Transacción abortada'));
    });
  }

  getAll(store) {
    return new Promise((resolve, reject) => {
      const req = this.db.transaction(store).objectStore(store).getAll();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  put(store, record) {
    return this._tx(store, 'readwrite', (os) => { os.put(record); });
  }

  putMany(store, records) {
    return this._tx(store, 'readwrite', (os) => { records.forEach((r) => os.put(r)); });
  }

  remove(store, id) {
    return this._tx(store, 'readwrite', (os) => { os.delete(id); });
  }

  clear(store) {
    return this._tx(store, 'readwrite', (os) => { os.clear(); });
  }
}

/** Respaldo si IndexedDB no está disponible (p. ej. modos muy restringidos). */
export class LocalStorageAdapter {
  async open() { return this; }
  _read(store) {
    try { return JSON.parse(localStorage.getItem(`${DB_NAME}:${store}`) || '{}'); } catch { return {}; }
  }
  _write(store, map) { localStorage.setItem(`${DB_NAME}:${store}`, JSON.stringify(map)); }
  async getAll(store) { return Object.values(this._read(store)); }
  async put(store, r) { const m = this._read(store); m[r.id] = r; this._write(store, m); }
  async putMany(store, rs) { const m = this._read(store); rs.forEach((r) => { m[r.id] = r; }); this._write(store, m); }
  async remove(store, id) { const m = this._read(store); delete m[id]; this._write(store, m); }
  async clear(store) { this._write(store, {}); }
}

export async function createAdapter() {
  try {
    if (!('indexedDB' in window)) throw new Error('sin IndexedDB');
    return await new IndexedDBAdapter().open();
  } catch (err) {
    console.warn('[db] IndexedDB no disponible, uso localStorage:', err);
    return new LocalStorageAdapter().open();
  }
}

/** Pide al navegador que no borre los datos por falta de espacio. */
export async function requestPersistence() {
  try {
    if (navigator.storage?.persist) return await navigator.storage.persist();
  } catch { /* ignorado */ }
  return false;
}
