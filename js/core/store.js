/**
 * Store central de la aplicación.
 *
 * - Carga todas las colecciones en memoria al arrancar (los volúmenes son pequeños).
 * - Cada escritura actualiza la memoria y se persiste en el adaptador (write-through).
 * - Emite un evento 'change' para que la interfaz se actualice.
 * - Todos los registros llevan `updatedAt` (y `deleted` si se quisiera sync con borrado lógico)
 *   para facilitar una futura sincronización entre dispositivos.
 */
import { COLLECTIONS, createAdapter } from './db.js';
import { uid } from './utils.js';

export const SCHEMA_VERSION = 5;

export const DEFAULT_SETTINGS = {
  id: 'settings',
  name: '',
  streak: {
    minPercent: 50,      // % mínimo de tareas obligatorias para que un día cuente
    restWeekdays: [],    // días de descanso fijos (0 = lunes)
    freezesPerWeek: 1,   // días "sin cumplir" permitidos por semana sin romper la racha
  },
  dayWindow: { start: '08:00', end: '23:00' }, // franja para calcular tiempo libre
  workHoursTarget: 40,
  // Horario habitual: horas de entrada frecuentes, horas de trabajo por turno y pausa
  work: { starts: [], hours: 8, breakMin: 0 },
  theme: 'salvia',      // 'night' (Noche) | 'rosa' (Pale) | 'salvia' (Salvia, predeterminado)
  themeChosen: false,   // true cuando el usuario elige tema a mano
  onboarded: false,     // bienvenida completada (o saltada)
  restDays: [],          // días de descanso personales marcados a mano ('YYYY-MM-DD')
  updatedAt: 0,
};

export const DEFAULT_CATEGORIES = [
  { name: 'Estudios', color: '#4C8DFF' },
  { name: 'Trabajo', color: '#F5A524' },
  { name: 'Salud y ejercicio', color: '#2ECC8F' },
  { name: 'Vida personal', color: '#B07CFF' },
  { name: 'Hobbies', color: '#2EC4C4' },
  { name: 'Ocio', color: '#FF7A59' },
  { name: 'Desarrollo personal', color: '#E8C25A' },
  { name: 'Otros', color: '#8A94A6' },
];

class Store extends EventTarget {
  constructor() {
    super();
    this.data = Object.fromEntries(COLLECTIONS.map((c) => [c, new Map()]));
    this.adapter = null;
    this.ready = false;
    this.rev = 0; // se incrementa en cada cambio (útil para cachear cálculos)
  }

  async init(adapter) {
    this.adapter = adapter || (await createAdapter());
    for (const name of COLLECTIONS) {
      const rows = await this.adapter.getAll(name);
      this.data[name] = new Map(rows.map((r) => [r.id, r]));
    }
    await this._seed();
    await this._migrate();
    this.ready = true;
  }

  /** Migraciones de esquema: añadir aquí pasos cuando cambie la estructura. */
  async _migrate() {
    const meta = this.data.meta.get('schema') || { id: 'schema', version: 0 };
    if (meta.version < SCHEMA_VERSION) {
      // v0 -> v1: estructura inicial. v1 -> v2: colecciones nuevas de estudio (vacías), nada que transformar.
      // v2 -> v3: categoría «Hobbies» para quien ya tenía las categorías creadas.
      if (meta.version < 3 && this.data.categories.size && !this.all('categories').some((c) => c.name.trim().toLowerCase() === 'hobbies')) {
        const order = this.data.categories.size;
        await this.put('categories', { id: uid('cat'), name: 'Hobbies', color: '#2EC4C4', order }, { silent: true });
      }
      // v3 -> v4: Salvia pasa a ser el tema predeterminado para quien no eligió tema a mano.
      if (meta.version < 4) {
        const st = this.data.settings.get('settings');
        if (st && !st.themeChosen && (!st.theme || st.theme === 'night')) {
          await this.put('settings', { ...st, theme: 'salvia' }, { silent: true });
        }
      }
      // v4 -> v5: quien ya usaba la app no tiene que ver la bienvenida.
      if (meta.version < 5) {
        const st = this.data.settings.get('settings');
        const used = st?.name || this.data.tasks.size || this.data.shifts.size || this.data.studySessions.size || this.data.goals.size;
        if (st && used && !st.onboarded) await this.put('settings', { ...st, onboarded: true }, { silent: true });
      }
      meta.version = SCHEMA_VERSION;
      await this.put('meta', meta, { silent: true });
    }
  }

  async _seed() {
    if (!this.data.settings.has('settings')) {
      await this.put('settings', structuredClone(DEFAULT_SETTINGS), { silent: true });
    }
    if (!this.data.categories.size && !this.data.meta.get('seeded')) {
      const now = Date.now();
      await this.putMany('categories', DEFAULT_CATEGORIES.map((c, i) => ({
        id: uid('cat'), ...c, order: i, createdAt: now, updatedAt: now,
      })), { silent: true });
      await this.put('meta', { id: 'seeded', at: now }, { silent: true });
    }
  }

  // ---------- Lectura ----------
  all(name) { return [...this.data[name].values()]; }
  get(name, id) { return this.data[name].get(id); }
  get settings() {
    const s = this.data.settings.get('settings') || DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...s, streak: { ...DEFAULT_SETTINGS.streak, ...s.streak }, work: { ...DEFAULT_SETTINGS.work, ...(s.work || {}) } };
  }

  // ---------- Escritura ----------
  async put(name, record, { silent = false } = {}) {
    const now = Date.now();
    const rec = { ...record, updatedAt: now, createdAt: record.createdAt || now };
    this.data[name].set(rec.id, rec);
    this.rev += 1;
    try {
      await this.adapter.put(name, rec);
    } catch (err) {
      console.error('[store] error guardando', name, err);
      this._emitError(err);
    }
    if (!silent) this._emit(name);
    return rec;
  }

  async putMany(name, records, { silent = false } = {}) {
    const now = Date.now();
    const recs = records.map((r) => ({ ...r, updatedAt: now, createdAt: r.createdAt || now }));
    recs.forEach((r) => this.data[name].set(r.id, r));
    this.rev += 1;
    try { await this.adapter.putMany(name, recs); } catch (err) { this._emitError(err); }
    if (!silent) this._emit(name);
    return recs;
  }

  async remove(name, id, { silent = false } = {}) {
    this.data[name].delete(id);
    this.rev += 1;
    try { await this.adapter.remove(name, id); } catch (err) { this._emitError(err); }
    if (!silent) this._emit(name);
  }

  async removeMany(name, ids) {
    this.rev += 1;
    for (const id of ids) {
      this.data[name].delete(id);
      try { await this.adapter.remove(name, id); } catch (err) { this._emitError(err); }
    }
    this._emit(name);
  }

  async updateSettings(patch) {
    const s = this.settings;
    return this.put('settings', { ...s, ...patch, streak: { ...s.streak, ...(patch.streak || {}) }, work: { ...s.work, ...(patch.work || {}) } });
  }

  /** Sustituye todos los datos (restaurar copia de seguridad) */
  async replaceAll(dump) {
    for (const name of COLLECTIONS) {
      await this.adapter.clear(name);
      const rows = Array.isArray(dump[name]) ? dump[name] : [];
      this.data[name] = new Map(rows.map((r) => [r.id, r]));
      this.rev += 1;
      if (rows.length) await this.adapter.putMany(name, rows);
    }
    await this._seed();
    await this._migrate();
    this._emit('*');
  }

  dump() {
    return Object.fromEntries(COLLECTIONS.map((c) => [c, this.all(c)]));
  }

  _emit(collection) {
    this.dispatchEvent(new CustomEvent('change', { detail: { collection } }));
  }

  _emitError(error) {
    this.dispatchEvent(new CustomEvent('error', { detail: { error } }));
  }
}

export const store = new Store();
