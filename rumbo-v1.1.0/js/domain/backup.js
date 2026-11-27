/**
 * Copias de seguridad en JSON.
 * - Exportar: genera un archivo con todas las colecciones.
 * - Importar: «reemplazar» todo o «combinar» (gana el registro con `updatedAt` más reciente).
 *   La combinación usa la misma regla que tendría una futura sincronización entre dispositivos.
 */
import { store, SCHEMA_VERSION } from '../core/store.js';
import { COLLECTIONS } from '../core/db.js';
import { today } from '../core/date.js';
import { shareFile } from './ics.js';

export function buildBackup() {
  return {
    app: 'rumbo',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    data: store.dump(),
  };
}

export async function exportBackup() {
  const json = JSON.stringify(buildBackup(), null, 2);
  const res = await shareFile(`rumbo-copia-${today()}.json`, json, 'application/json');
  if (res !== 'cancelled') await store.updateSettings({ lastBackup: Date.now() });
  return res;
}

export function parseBackup(text) {
  let obj;
  try { obj = JSON.parse(text); } catch { throw new Error('El archivo no es un JSON válido.'); }
  if (obj?.app !== 'rumbo' || typeof obj.data !== 'object') throw new Error('El archivo no es una copia de Rumbo.');
  if ((obj.schemaVersion || 0) > SCHEMA_VERSION) throw new Error('La copia es de una versión más nueva de la app. Actualízala primero.');
  for (const name of COLLECTIONS) {
    const rows = obj.data[name] ?? [];
    if (!Array.isArray(rows)) throw new Error(`Datos corruptos en «${name}».`);
    if (rows.some((r) => !r || typeof r.id !== 'string')) throw new Error(`Registros sin id en «${name}».`);
  }
  return obj;
}

export async function importBackup(text, mode = 'replace') {
  const obj = parseBackup(text);
  if (mode === 'replace') {
    await store.replaceAll(obj.data);
    return;
  }
  for (const name of COLLECTIONS) {
    const incoming = obj.data[name] || [];
    const newer = incoming.filter((r) => {
      const cur = store.get(name, r.id);
      return !cur || (r.updatedAt || 0) > (cur.updatedAt || 0);
    });
    if (newer.length) {
      // Conserva el updatedAt original del registro importado
      newer.forEach((r) => store.data[name].set(r.id, r));
      store.rev += 1;
      await store.adapter.putMany(name, newer);
    }
  }
  store._emit('*');
}
