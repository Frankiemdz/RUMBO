/**
 * Utilidades de fechas.
 * Todas las fechas "de calendario" se manejan como cadenas ISO locales 'YYYY-MM-DD'
 * para evitar problemas de zona horaria. Las horas como 'HH:MM'.
 * Semana: lunes = 0 ... domingo = 6.
 */

const pad = (n) => String(n).padStart(2, '0');

/** Date -> 'YYYY-MM-DD' (hora local) */
export function toISO(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 'YYYY-MM-DD' -> Date a las 00:00 locales */
export function fromISO(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export const today = () => toISO(new Date());

export function addDays(iso, n) {
  const d = fromISO(iso);
  d.setDate(d.getDate() + n);
  return toISO(d);
}

/** Día de la semana con lunes = 0 */
export function weekday(iso) {
  return (fromISO(iso).getDay() + 6) % 7;
}

export function startOfWeek(iso) {
  return addDays(iso, -weekday(iso));
}

export function weekDates(iso) {
  const s = startOfWeek(iso);
  return Array.from({ length: 7 }, (_, i) => addDays(s, i));
}

export function monthDates(iso) {
  const d = fromISO(iso);
  const first = new Date(d.getFullYear(), d.getMonth(), 1);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  const out = [];
  for (let x = new Date(first); x <= last; x.setDate(x.getDate() + 1)) out.push(toISO(x));
  return out;
}

export function addMonths(iso, n) {
  const d = fromISO(iso);
  return toISO(new Date(d.getFullYear(), d.getMonth() + n, 1));
}

/** Número de semana ISO-8601 y año de esa semana */
export function isoWeek(iso) {
  const d = fromISO(iso);
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((t - yearStart) / 86400000 + 1) / 7);
  return { year: t.getUTCFullYear(), week };
}

/** Claves de periodo usadas por los objetivos */
export function periodKey(period, iso = today()) {
  if (period === 'week') {
    const { year, week } = isoWeek(iso);
    return `${year}-W${pad(week)}`;
  }
  if (period === 'month') return iso.slice(0, 7);
  if (period === 'year') return iso.slice(0, 4);
  return iso;
}

/** Fecha de inicio aproximada de una clave de periodo (para navegar) */
export function periodStart(period, key) {
  if (period === 'month') return `${key}-01`;
  if (period === 'year') return `${key}-01-01`;
  if (period === 'week') {
    const [y, w] = key.split('-W').map(Number);
    const jan4 = toISO(new Date(y, 0, 4));
    return addDays(startOfWeek(jan4), (w - 1) * 7);
  }
  return key;
}

export function shiftPeriod(period, key, n) {
  const start = periodStart(period, key);
  if (period === 'week') return periodKey('week', addDays(start, 7 * n));
  if (period === 'month') return periodKey('month', addMonths(start, n));
  if (period === 'year') return String(Number(key) + n);
  return key;
}

export const DAY_SHORT = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
export const DAY_NAMES = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
export const MONTH_NAMES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export function formatLong(iso) {
  const d = fromISO(iso);
  return `${DAY_NAMES[weekday(iso)]}, ${d.getDate()} de ${MONTH_NAMES[d.getMonth()]}`;
}

export function formatShort(iso) {
  const d = fromISO(iso);
  return `${DAY_NAMES[weekday(iso)].slice(0, 3)} ${d.getDate()} ${MONTH_NAMES[d.getMonth()].slice(0, 3)}`;
}

export function formatPeriod(period, key) {
  if (period === 'week') {
    const s = periodStart('week', key);
    const e = addDays(s, 6);
    return `${fromISO(s).getDate()} ${MONTH_NAMES[fromISO(s).getMonth()].slice(0, 3)} – ${fromISO(e).getDate()} ${MONTH_NAMES[fromISO(e).getMonth()].slice(0, 3)}`;
  }
  if (period === 'month') {
    const [y, m] = key.split('-').map(Number);
    return `${MONTH_NAMES[m - 1]} ${y}`;
  }
  return key;
}

/** 'HH:MM' -> minutos desde medianoche */
export function toMin(hhmm) {
  if (!hhmm) return null;
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + (m || 0);
}

export function fromMin(min) {
  const m = ((min % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

export function formatDuration(min) {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export function daysBetween(a, b) {
  return Math.round((fromISO(b) - fromISO(a)) / 86400000);
}
