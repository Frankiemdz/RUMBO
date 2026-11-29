/**
 * Tareas / actividades y su cumplimiento.
 *
 * Modelo Task:
 * {
 *   id, title, description, categoryId,
 *   date: 'YYYY-MM-DD' | null     // fecha (o inicio de la repetición). null = tarea sin fecha
 *   priority: 1 | 2 | 3 | 4       // matriz de Eisenhower (ver PRIORITIES)
 *   estimateMin?: number          // tiempo estimado en minutos
 *   doneAt?: number               // solo para tareas sin fecha
 *   startTime?, endTime?: 'HH:MM'
 *   recurrence: { type: 'none' | 'weekly', days: number[] }  // 0 = lunes
 *   endDate?: 'YYYY-MM-DD'        // fin de la repetición
 *   skipDates: string[]           // ocurrencias saltadas/pospuestas (sin penalizar)
 *   optional: boolean             // no cuenta para el % ni para la racha si no se hace
 *   goalId?: string               // objetivo asociado
 *   calendarExportedAt?: number   // para avisar de posibles duplicados
 * }
 *
 * Completion: { id: `${taskId}|${date}`, taskId, date, title, categoryId, completedAt }
 * Se guarda una copia del título para que el historial sobreviva si se borra la tarea.
 */
import { store } from '../core/store.js';
import { uid } from '../core/utils.js';
import { addDays, today, weekday, toMin } from '../core/date.js';
import { validateTask, assertValid } from '../core/validate.js';
import { bump } from './counters.js';

export const completionId = (taskId, date) => `${taskId}|${date}`;

/** Prioridades (matriz de Eisenhower). El número es también el orden. */
export const PRIORITIES = {
  // Los colores salen de variables CSS para que cada tema los adapte (ver css/themes.css)
  1: { label: 'Urgente e importante', short: 'Urgente e importante', color: 'var(--p1)' },
  2: { label: 'Importante, no urgente', short: 'Importante', color: 'var(--p2)' },
  3: { label: 'Urgente, no importante', short: 'Urgente', color: 'var(--p3)' },
  4: { label: 'Ni urgente ni importante', short: 'Opcional', color: 'var(--p4)' },
};

export const priorityOf = (task) => (PRIORITIES[task.priority] ? Number(task.priority) : 4);
export const priorityColor = (task) => PRIORITIES[priorityOf(task)].color;

/** Orden: prioridad, después hora y nombre */
export function sortByPriority(a, b) {
  return priorityOf(a) - priorityOf(b) || sortByTime(a, b);
}

export function occursOn(task, iso) {
  if (task.archived || !task.date) return false;
  if (iso < task.date) return false;
  if (task.endDate && iso > task.endDate) return false;
  if ((task.skipDates || []).includes(iso)) return false;
  if (task.recurrence?.type === 'weekly') return task.recurrence.days.includes(weekday(iso));
  return iso === task.date;
}

export function sortByTime(a, b) {
  const ta = toMin(a.startTime) ?? 9999;
  const tb = toMin(b.startTime) ?? 9999;
  return ta - tb || a.title.localeCompare(b.title);
}

export function tasksForDate(iso) {
  return store.all('tasks').filter((t) => occursOn(t, iso)).sort(sortByTime);
}

export function occurrencesInRange(from, to) {
  const out = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    for (const t of tasksForDate(d)) out.push({ task: t, date: d });
  }
  return out;
}

export function isDone(taskId, iso) {
  const t = store.get('tasks', taskId);
  if (t && !t.date) return !!t.doneAt;
  return store.data.completions.has(completionId(taskId, iso));
}

export async function setDone(task, iso, done) {
  if (!task.date) {
    // Tarea sin fecha: se marca en la propia tarea y se registra la completada en el día de hoy
    const day = today();
    const prev = task.doneAt ? new Date(task.doneAt) : null;
    const prevDay = prev ? `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}-${String(prev.getDate()).padStart(2, '0')}` : day;
    await store.put('tasks', { ...task, doneAt: done ? Date.now() : null });
    return setCompletion(task, done ? day : prevDay, done);
  }
  return setCompletion(task, iso, done);
}

async function setCompletion(task, iso, done) {
  const id = completionId(task.id, iso);
  if (done) {
    await store.put('completions', {
      id, taskId: task.id, date: iso, title: task.title, priority: task.priority || null,
      categoryId: task.categoryId, goalId: task.goalId || null, completedAt: Date.now(),
    });
  } else {
    await store.remove('completions', id);
  }
}

export const toggleDone = (task, iso) => setDone(task, iso, !isDone(task.id, iso));

/** Resumen de un día */
export function dayStats(iso) {
  const list = tasksForDate(iso);
  const required = list.filter((t) => !t.optional);
  const done = list.filter((t) => isDone(t.id, iso));
  return {
    total: list.length,
    done: done.length,
    required: required.length,
    requiredDone: required.filter((t) => isDone(t.id, iso)).length,
    optionalDone: done.filter((t) => t.optional).length,
    percent: list.length ? done.length / list.length : 0,
  };
}

export function newTask(partial = {}) {
  return {
    id: uid('task'),
    title: '',
    description: '',
    categoryId: null,
    date: today(),
    startTime: '',
    endTime: '',
    recurrence: { type: 'none', days: [] },
    endDate: null,
    skipDates: [],
    optional: false,
    goalId: null,
    priority: null,
    estimateMin: null,
    ...partial,
  };
}

export async function saveTask(task) {
  const clean = {
    ...task,
    title: (task.title || '').trim(),
    description: (task.description || '').trim(),
    date: task.date || null,
    priority: task.priority ? Number(task.priority) : null,
    estimateMin: task.estimateMin ? Math.round(Number(task.estimateMin)) : null,
    recurrence: !task.date ? { type: 'none', days: [] } : task.recurrence?.type === 'weekly'
      ? { type: 'weekly', days: [...new Set(task.recurrence.days)].sort() }
      : { type: 'none', days: [] },
  };
  assertValid(validateTask(clean));
  return store.put('tasks', clean);
}

/**
 * Elimina una tarea.
 * mode 'future': deja de repetirse a partir de `fromIso` (conserva el historial).
 * mode 'all': borra la tarea (el historial de completadas se mantiene con su título).
 */
export async function deleteTask(task, mode = 'all', fromIso = today()) {
  if (mode === 'future' && task.date && task.recurrence?.type === 'weekly' && fromIso > task.date) {
    return store.put('tasks', { ...task, endDate: addDays(fromIso, -1) });
  }
  return store.remove('tasks', task.id);
}

/** Salta una ocurrencia concreta (no cuenta como incumplida). */
export async function skipOccurrence(task, iso) {
  if (task.recurrence?.type !== 'weekly') return store.remove('tasks', task.id);
  return store.put('tasks', { ...task, skipDates: [...new Set([...(task.skipDates || []), iso])] });
}

/**
 * Pospone una ocurrencia a otra fecha.
 * - Puntual: cambia la fecha.
 * - Recurrente: salta la ocurrencia y crea una copia puntual en la nueva fecha.
 */
export async function postpone(task, iso, toIso) {
  bump('postpones');
  if (isDone(task.id, iso)) await setDone(task, iso, false);
  if (task.recurrence?.type !== 'weekly') return store.put('tasks', { ...task, date: toIso });
  await skipOccurrence(task, iso);
  return store.put('tasks', newTask({
    ...task, id: uid('task'), date: toIso, recurrence: { type: 'none', days: [] },
    skipDates: [], endDate: null, fromTaskId: task.id, calendarExportedAt: null,
  }));
}

export function completionsBetween(from, to) {
  return store.all('completions').filter((c) => c.date >= from && c.date <= to);
}

/**
 * Tareas para la lista por prioridad.
 * - 'pending': sin fecha no completadas + puntuales no completadas (de hoy en adelante y anteriores
 *   que quedaron sin hacer, sin ningún tipo de penalización).
 * - 'today': todo lo programado hoy.
 * - 'done': completadas en los últimos 14 días.
 * Devuelve [{ task, date }] ordenado por prioridad.
 */
export function tasklist(filter = 'pending') {
  const t = today();
  let items = [];
  if (filter === 'today') {
    items = tasksForDate(t).map((task) => ({ task, date: t }));
  } else if (filter === 'pending') {
    items = store.all('tasks')
      .filter((x) => !x.archived && x.recurrence?.type !== 'weekly' && !isDone(x.id, x.date))
      .map((task) => ({ task, date: task.date }));
  } else {
    const from = addDays(t, -14);
    items = store.all('completions').filter((c) => c.date >= from)
      .map((c) => ({ task: store.get('tasks', c.taskId) || { id: c.taskId, title: c.title, categoryId: c.categoryId, date: c.date, deleted: true }, date: c.date }))
      .filter((x) => !x.task.deleted);
  }
  return items.sort((a, b) => sortByPriority(a.task, b.task) || (a.date || '9').localeCompare(b.date || '9'));
}

/** Suma del tiempo estimado (minutos) */
export const estimateTotal = (items) => items.reduce((m, i) => m + (Number((i.task || i).estimateMin) || 0), 0);

/** Duración de la franja horaria de una tarea (minutos) o null */
export function slotMinutes(task) {
  const s = toMin(task.startTime);
  const e = toMin(task.endTime);
  if (s == null || e == null) return null;
  return e > s ? e - s : e + 1440 - s;
}
