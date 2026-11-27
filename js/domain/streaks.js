/**
 * Rachas flexibles.
 *
 * Cada día tiene un estado:
 *  - 'done'    : se completó al menos `minPercent` de las tareas obligatorias
 *                (o alguna tarea si ese día solo había opcionales)
 *  - 'rest'    : día de descanso (fijo, marcado a mano, vacaciones o descanso laboral)
 *  - 'empty'   : no había nada programado
 *  - 'pending' : hoy, todavía sin cumplir (nunca rompe la racha)
 *  - 'missed'  : había tareas y no se llegó al mínimo
 *
 * 'rest', 'empty' y 'pending' son neutros: ni suman ni rompen.
 * Los días 'missed' consumen un "comodín" de la semana (freezesPerWeek). Solo si no quedan
 * comodines la racha se reinicia — y aun así el historial y las medallas se conservan.
 * Los turnos de trabajo NO se tienen en cuenta aquí.
 */
import { store } from '../core/store.js';
import { addDays, today, weekday, startOfWeek } from '../core/date.js';
import { dayStats } from './tasks.js';
import { sessionsForDate } from './study.js';

export function isRestDay(iso) {
  const s = store.settings;
  if ((s.streak.restWeekdays || []).includes(weekday(iso))) return true;
  if ((s.restDays || []).includes(iso)) return true;
  return store.data.daysOff.has(iso); // descanso o vacaciones del módulo «Mi trabajo»
}

export function dayStatus(iso, todayIso = today()) {
  if (iso > todayIso) return 'future';
  const st = dayStats(iso);
  const studyDone = sessionsForDate(iso).filter((s) => s.done).length;
  const { minPercent } = store.settings.streak;
  // Las opcionales completadas también suman: se reconoce el progreso, no se castiga.
  // Las sesiones de estudio completadas también suman (nunca restan si no se hacen).
  const positive = st.requiredDone + st.optionalDone + studyDone;
  const reached = st.required
    ? positive / st.required >= minPercent / 100 && positive > 0
    : st.done + studyDone > 0;
  if (reached) return 'done';
  if (isRestDay(iso)) return 'rest';
  if (!st.total) return 'empty';
  if (iso === todayIso) return 'pending';
  return 'missed';
}

function firstActivityDate() {
  let first = null;
  for (const s of store.data.studySessions.values()) if (s.done && (!first || s.date < first)) first = s.date;
  for (const c of store.data.completions.values()) if (!first || c.date < first) first = c.date;
  for (const t of store.data.tasks.values()) if (!first || t.date < first) first = t.date;
  return first;
}

/**
 * Recorre los días desde el primero con actividad y calcula todas las rachas.
 * Devuelve { current, best, history: [{start, end, length}] }
 */
let cache = { key: null, value: null };

export function computeStreaks(todayIso = today()) {
  const key = `${store.rev}|${todayIso}`;
  if (cache.key === key) return cache.value;
  cache = { key, value: computeStreaksUncached(todayIso) };
  return cache.value;
}

function computeStreaksUncached(todayIso) {
  const first = firstActivityDate();
  if (!first) return { current: 0, best: 0, history: [], freezesLeft: store.settings.streak.freezesPerWeek };
  const { freezesPerWeek } = store.settings.streak;
  const history = [];
  let run = null;
  let usedThisWeek = 0;
  let week = startOfWeek(first);
  const start = first < addDays(todayIso, -730) ? addDays(todayIso, -730) : first; // límite 2 años

  for (let d = start; d <= todayIso; d = addDays(d, 1)) {
    const w = startOfWeek(d);
    if (w !== week) { week = w; usedThisWeek = 0; }
    const status = dayStatus(d, todayIso);
    if (status === 'done') {
      if (!run) run = { start: d, end: d, length: 0 };
      run.length += 1;
      run.end = d;
    } else if (status === 'missed') {
      if (run && usedThisWeek < freezesPerWeek) {
        usedThisWeek += 1; // comodín: la racha sigue viva
      } else if (run) {
        history.push(run);
        run = null;
      }
    }
  }
  if (run) history.push(run);
  const last = history[history.length - 1];
  // La racha actual es la última si no se ha cortado (llega hasta hoy sin cortes)
  const alive = last && !wasBrokenAfter(last.end, todayIso, freezesPerWeek);
  return {
    current: alive ? last.length : 0,
    best: history.reduce((m, r) => Math.max(m, r.length), 0),
    history: history.filter((r) => r.length > 0),
    freezesLeft: Math.max(0, freezesPerWeek - missedInWeek(todayIso)),
  };
}

function missedInWeek(todayIso) {
  let n = 0;
  for (let d = startOfWeek(todayIso); d < todayIso; d = addDays(d, 1)) if (dayStatus(d, todayIso) === 'missed') n += 1;
  return n;
}

function wasBrokenAfter(endIso, todayIso, freezesPerWeek) {
  let used = 0;
  let week = startOfWeek(endIso);
  for (let d = addDays(endIso, 1); d <= todayIso; d = addDays(d, 1)) {
    const w = startOfWeek(d);
    if (w !== week) { week = w; used = 0; }
    if (dayStatus(d, todayIso) === 'missed') {
      if (used < freezesPerWeek) used += 1;
      else return true;
    }
  }
  return false;
}
