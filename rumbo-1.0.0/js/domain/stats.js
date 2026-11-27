/** Estadísticas e historial. */
import { store } from '../core/store.js';
import { addDays, startOfWeek, today, monthDates, addMonths } from '../core/date.js';
import { occurrencesInRange, isDone, dayStats } from './tasks.js';
import { dayStatus } from './streaks.js';

export function rangeStats(from, to) {
  const occ = occurrencesInRange(from, to);
  const done = occ.filter((o) => isDone(o.task.id, o.date)).length;
  return { total: occ.length, done, percent: occ.length ? done / occ.length : 0 };
}

export function weekStats(iso = today()) {
  const s = startOfWeek(iso);
  return rangeStats(s, addDays(s, 6));
}

export function monthStats(iso = today()) {
  const days = monthDates(iso);
  return rangeStats(days[0], days[days.length - 1]);
}

/** Últimas n semanas (más antigua primero), solo hasta hoy */
export function weeklySeries(n = 8) {
  const t = today();
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const s = addDays(startOfWeek(t), -7 * i);
    const e = addDays(s, 6) > t ? t : addDays(s, 6);
    out.push({ start: s, ...rangeStats(s, e) });
  }
  return out;
}

export function monthlySeries(n = 6) {
  const t = today();
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const m = addMonths(t, -i);
    const days = monthDates(m);
    const end = days[days.length - 1] > t ? t : days[days.length - 1];
    out.push({ month: m.slice(0, 7), ...rangeStats(days[0], end) });
  }
  return out;
}

/** Datos para el calendario mensual del historial */
export function monthHeatmap(iso) {
  const t = today();
  return monthDates(iso).map((d) => ({ date: d, status: dayStatus(d, t), ...dayStats(d) }));
}

/** Evolución de cada hábito recurrente en las últimas n semanas */
export function habitEvolution(n = 6) {
  const t = today();
  const habits = store.all('tasks').filter((x) => x.recurrence?.type === 'weekly' && !x.archived && (!x.endDate || x.endDate >= addDays(t, -7 * n)));
  return habits.map((h) => {
    const weeks = [];
    for (let i = n - 1; i >= 0; i--) {
      const s = addDays(startOfWeek(t), -7 * i);
      const e = addDays(s, 6) > t ? t : addDays(s, 6);
      const occ = occurrencesInRange(s, e).filter((o) => o.task.id === h.id);
      const done = occ.filter((o) => isDone(h.id, o.date)).length;
      weeks.push(occ.length ? done / occ.length : null);
    }
    const valid = weeks.filter((w) => w != null);
    return { task: h, weeks, average: valid.length ? valid.reduce((a, b) => a + b, 0) / valid.length : 0 };
  });
}

/** Historial de tareas completadas, agrupado por día (más reciente primero) */
export function completionHistory(limitDays = 30) {
  const from = addDays(today(), -limitDays);
  const groups = new Map();
  store.all('completions').filter((c) => c.date >= from)
    .sort((a, b) => b.date.localeCompare(a.date) || b.completedAt - a.completedAt)
    .forEach((c) => { if (!groups.has(c.date)) groups.set(c.date, []); groups.get(c.date).push(c); });
  return [...groups.entries()].map(([date, items]) => ({ date, items }));
}

const MONTHS_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const monthLabelShort = (ym) => MONTHS_SHORT[Number(ym.slice(5, 7)) - 1];
