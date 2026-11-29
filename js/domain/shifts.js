/**
 * Módulo «Mi trabajo»: turnos laborales rotativos.
 *
 * Shift: { id, date, start, end, breakMin, type, notes, calendarExportedAt? }
 *   - Si end <= start, el turno termina al día siguiente (turno de noche).
 *   - Un turno partido se guarda como varios turnos del mismo día con type 'split'.
 * ShiftTemplate: { id, name, start, end, breakMin, type }
 * DayOff: { id: 'YYYY-MM-DD', date, kind: 'rest' | 'vacation' }
 *
 * Los turnos son independientes de tareas y objetivos: no cuentan para el % diario
 * ni para las rachas (los días libres/vacaciones sí cuentan como descanso).
 */
import { store } from '../core/store.js';
import { uid } from '../core/utils.js';
import { addDays, toMin, fromMin, weekDates, startOfWeek } from '../core/date.js';
import { validateShift, assertValid } from '../core/validate.js';

export const SHIFT_TYPES = {
  morning: { label: 'Mañana', color: '#F5A524' },
  afternoon: { label: 'Tarde', color: '#FF7A59' },
  night: { label: 'Noche', color: '#7C8CFF' },
  split: { label: 'Partido', color: '#2EC4C4' },
  custom: { label: 'Personalizado', color: '#8A94A6' },
};

export function inferType(start, end, split = false) {
  if (split) return 'split';
  const s = toMin(start);
  const e = toMin(end);
  if (e <= s || s >= 20 * 60) return 'night';
  if (s < 12 * 60) return 'morning';
  return 'afternoon';
}

/** Intervalo en minutos relativo a las 00:00 del día del turno (end puede pasar de 1440) */
export function shiftInterval(s) {
  const start = toMin(s.start);
  let end = toMin(s.end);
  if (end <= start) end += 1440;
  return { start, end };
}

export const isOvernight = (s) => toMin(s.end) <= toMin(s.start);

export function shiftMinutes(s) {
  const { start, end } = shiftInterval(s);
  return Math.max(0, end - start - (Number(s.breakMin) || 0));
}

export function shiftsForDate(iso) {
  return store.all('shifts').filter((s) => s.date === iso).sort((a, b) => toMin(a.start) - toMin(b.start));
}

export function minutesInRange(from, to) {
  return store.all('shifts').filter((s) => s.date >= from && s.date <= to).reduce((m, s) => m + shiftMinutes(s), 0);
}

export const dayOff = (iso) => store.get('daysOff', iso) || null;

export function newShift(partial = {}) {
  return { id: uid('shift'), date: partial.date, start: '09:00', end: '17:00', breakMin: 0, type: 'morning', notes: '', ...partial };
}

export async function saveShift(shift) {
  const clean = { ...shift, breakMin: Number(shift.breakMin) || 0, notes: (shift.notes || '').trim() };
  assertValid(validateShift(clean));
  if (store.data.daysOff.has(clean.date)) await store.remove('daysOff', clean.date, { silent: true });
  return store.put('shifts', clean);
}

export async function saveShifts(list) {
  list.forEach((s) => assertValid(validateShift(s)));
  for (const s of list) if (store.data.daysOff.has(s.date)) await store.remove('daysOff', s.date, { silent: true });
  return store.putMany('shifts', list);
}

export const deleteShift = (id) => store.remove('shifts', id);

export function clearDates(dates) {
  const ids = store.all('shifts').filter((s) => dates.includes(s.date)).map((s) => s.id);
  return ids.length ? store.removeMany('shifts', ids) : null;
}

const copyFields = ({ start, end, breakMin, type, notes }) => ({ start, end, breakMin, type, notes });

/** Copia un turno a otras fechas */
export function copyShiftTo(shift, dates) {
  return saveShifts(dates.map((date) => newShift({ ...copyFields(shift), date })));
}

/** Asigna una plantilla (u horario) a varias fechas, sustituyendo lo que hubiera */
export async function assignToDates(template, dates, { replace = true } = {}) {
  if (replace) await clearDates(dates);
  return saveShifts(dates.map((date) => newShift({ ...copyFields({ notes: '', ...template }), date })));
}

/** Copia todos los turnos (y días libres) de una semana a otra */
export async function copyWeek(fromIso, toIso, { replace = true } = {}) {
  const src = weekDates(startOfWeek(fromIso));
  const dst = weekDates(startOfWeek(toIso));
  if (replace) {
    await clearDates(dst);
    for (const d of dst) if (store.data.daysOff.has(d)) await store.remove('daysOff', d, { silent: true });
  }
  const shifts = [];
  for (let i = 0; i < 7; i++) {
    for (const s of shiftsForDate(src[i])) shifts.push(newShift({ ...copyFields(s), date: dst[i] }));
    const off = dayOff(src[i]);
    if (off) await store.put('daysOff', { id: dst[i], date: dst[i], kind: off.kind }, { silent: true });
  }
  if (shifts.length) await saveShifts(shifts);
  else store._emit('shifts');
  return shifts.length;
}

/** Marca días como libres / vacaciones (kind = null para quitar la marca) */
export async function setDaysOff(dates, kind) {
  if (kind) {
    await clearDates(dates);
    await store.putMany('daysOff', dates.map((d) => ({ id: d, date: d, kind })));
  } else {
    for (const d of dates) await store.remove('daysOff', d, { silent: true });
    store._emit('daysOff');
  }
}

// ---------- Plantillas ----------
export const templates = () => store.all('shiftTemplates').sort((a, b) => toMin(a.start) - toMin(b.start));

export function saveTemplate(t) {
  if (!t.name?.trim()) throw new Error('La plantilla necesita un nombre.');
  assertValid(validateShift({ ...t, date: '2000-01-01' }));
  return store.put('shiftTemplates', { id: t.id || uid('tpl'), ...t, breakMin: Number(t.breakMin) || 0 });
}

export const deleteTemplate = (id) => store.remove('shiftTemplates', id);

/** Semanas anteriores con turnos (para reutilizarlas) */
export function previousWeeksWithShifts(beforeIso, n = 6) {
  const weeks = new Set(store.all('shifts').filter((s) => s.date < startOfWeek(beforeIso)).map((s) => startOfWeek(s.date)));
  return [...weeks].sort().reverse().slice(0, n);
}

export const nextWeek = (iso) => addDays(startOfWeek(iso), 7);

// ---------- Horario habitual (para añadir turnos en dos toques) ----------

/**
 * Horas de entrada a sugerir: las que el usuario guardó en Ajustes o,
 * si no hay ninguna, las 3 más repetidas en su historial de turnos.
 * @returns {{ starts: string[], suggested: boolean }}
 */
export function habitualStarts() {
  const cfg = store.settings.work;
  const saved = (cfg.starts || []).filter(Boolean);
  if (saved.length) return { starts: [...new Set(saved)].sort(), suggested: false };
  const count = new Map();
  for (const s of store.all('shifts')) count.set(s.start, (count.get(s.start) || 0) + 1);
  const top = [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => k).sort();
  return { starts: top, suggested: true };
}

/** Turno a partir de una hora de entrada, con la duración y pausa habituales */
export function habitualShift(date, start) {
  const { hours, breakMin } = store.settings.work;
  const total = Math.round((Number(hours) || 8) * 60) + (Number(breakMin) || 0);
  const end = fromMin(toMin(start) + total);
  return newShift({ date, start, end, breakMin: Number(breakMin) || 0, type: inferType(start, end), source: 'habitual' });
}

export function saveHabitual(patch) {
  return store.updateSettings({ work: patch });
}
