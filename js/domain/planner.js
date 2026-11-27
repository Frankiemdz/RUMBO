/**
 * Planificación diaria: tiempo libre, huecos y solapamientos
 * entre turnos de trabajo y actividades con horario.
 */
import { store } from '../core/store.js';
import { addDays, toMin, fromMin } from '../core/date.js';
import { shiftsForDate, shiftInterval } from './shifts.js';
import { tasksForDate } from './tasks.js';
import { sessionsForDate, sessionInterval, subjectById } from './study.js';

function taskInterval(t) {
  const start = toMin(t.startTime);
  if (start == null) return null;
  let end = toMin(t.endTime);
  if (end == null) end = start + 30;
  if (end <= start) end += 1440;
  return { start, end };
}

/** Intervalos ocupados por trabajo en un día (incluye turnos nocturnos del día anterior) */
export function workIntervals(iso) {
  const list = shiftsForDate(iso).map((s) => ({ ...shiftInterval(s), shift: s }));
  for (const s of shiftsForDate(addDays(iso, -1))) {
    const i = shiftInterval(s);
    if (i.end > 1440) list.push({ start: 0, end: i.end - 1440, shift: s, fromPrevDay: true });
  }
  return list.map((i) => ({ ...i, end: Math.min(i.end, 1440) }));
}

export function busyIntervals(iso, { excludeTaskId } = {}) {
  const tasks = tasksForDate(iso).filter((t) => t.id !== excludeTaskId)
    .map((t) => ({ ...taskInterval(t), task: t })).filter((i) => i.start != null);
  const study = sessionsForDate(iso).filter((s) => s.id !== excludeTaskId).map((s) => ({ ...sessionInterval(s), study: s }));
  return [...workIntervals(iso), ...study, ...tasks].sort((a, b) => a.start - b.start);
}

/** Huecos libres dentro de la franja configurada (por defecto 08:00–23:00) */
export function freeSlots(iso, { minMinutes = 15, excludeTaskId } = {}) {
  const win = store.settings.dayWindow;
  const ws = toMin(win.start);
  const we = toMin(win.end);
  const slots = [];
  let cursor = ws;
  for (const b of busyIntervals(iso, { excludeTaskId })) {
    if (b.end <= cursor) continue;
    if (b.start > cursor) slots.push({ start: cursor, end: Math.min(b.start, we) });
    cursor = Math.max(cursor, b.end);
    if (cursor >= we) break;
  }
  if (cursor < we) slots.push({ start: cursor, end: we });
  return slots
    .filter((s) => s.end - s.start >= minMinutes)
    .map((s) => ({ ...s, label: `${fromMin(s.start)}–${fromMin(s.end)}`, minutes: s.end - s.start }));
}

export const freeMinutes = (iso) => freeSlots(iso).reduce((m, s) => m + s.minutes, 0);

const overlap = (a, b) => a.start < b.end && b.start < a.end;

/** Comprueba si una actividad (aún sin guardar) se solapa con turnos u otras actividades */
export function conflictsFor(draft, iso = draft.date) {
  const i = taskInterval(draft);
  if (!i) return [];
  return busyIntervals(iso, { excludeTaskId: draft.id }).filter((b) => overlap(i, b)).map((b) => {
    if (b.shift) return { kind: 'shift', label: `Turno de trabajo ${b.shift.start}–${b.shift.end}` };
    if (b.study) {
      const name = subjectById(b.study.subjectId)?.name;
      const label = b.study.kind === 'hobby' ? (name || 'Hobby') : `Estudio${name ? ` de ${name}` : ''}`;
      return { kind: 'study', label: `${label} ${b.study.start}–${b.study.end}` };
    }
    return { kind: 'task', label: `${b.task.title} (${b.task.startTime}${b.task.endTime ? `–${b.task.endTime}` : ''})` };
  });
}

/** Solapamientos de un día entre turnos y actividades */
export function dayConflicts(iso) {
  const work = workIntervals(iso);
  const out = [];
  for (const t of tasksForDate(iso)) {
    const i = taskInterval(t);
    if (!i) continue;
    const hit = work.find((w) => overlap(i, w));
    if (hit) out.push({ task: t, shift: hit.shift });
  }
  return out;
}
