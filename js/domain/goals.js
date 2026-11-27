/**
 * Objetivos semanales, mensuales y anuales.
 *
 * Modelo Goal:
 * {
 *   id, title, description, categoryId,
 *   period: 'week' | 'month' | 'year', periodKey: '2026-W48' | '2026-11' | '2026',
 *   kind: 'simple' | 'numeric' | 'steps',
 *   target?, current?, unit?          // numéricos
 *   steps?: [{ id, title, done }]     // dividido en tareas
 *   parentId?                         // objetivo superior (anual -> mensual -> semanal)
 *   deadline?, optional, milestone    // milestone = hito personal (genera medalla propia)
 *   done, doneAt
 * }
 *
 * Progreso:
 *  - steps: pasos hechos / total
 *  - numeric: (current + actividades vinculadas completadas en el periodo) / target
 *  - simple con subobjetivos: media del progreso de los hijos (o 100% si se marca hecho)
 *  - simple sin hijos: 0 o 100%
 */
import { store } from '../core/store.js';
import { uid, clamp } from '../core/utils.js';
import { periodKey, periodStart, addDays, addMonths, shiftPeriod } from '../core/date.js';
import { validateGoal, assertValid } from '../core/validate.js';

export const PERIODS = {
  week: { label: 'Semanal', plural: 'Semanales', child: null, parent: 'month' },
  month: { label: 'Mensual', plural: 'Mensuales', child: 'week', parent: 'year' },
  year: { label: 'Anual', plural: 'Anuales', child: 'month', parent: null },
};

export function periodRange(period, key) {
  const start = periodStart(period, key);
  let end;
  if (period === 'week') end = addDays(start, 6);
  else if (period === 'month') end = addDays(addMonths(start, 1), -1);
  else end = `${key}-12-31`;
  return { start, end };
}

export function goalsFor(period, key = periodKey(period)) {
  return store.all('goals')
    .filter((g) => g.period === period && g.periodKey === key)
    .sort((a, b) => (a.order ?? a.createdAt) - (b.order ?? b.createdAt));
}

export const childrenOf = (goalId) => store.all('goals').filter((g) => g.parentId === goalId);

export const linkedTasks = (goalId) => store.all('tasks').filter((t) => t.goalId === goalId);

function linkedCompletions(goal) {
  const { start, end } = periodRange(goal.period, goal.periodKey);
  return store.all('completions').filter((c) => c.goalId === goal.id && c.date >= start && c.date <= end).length;
}

export function goalValue(goal) {
  return (Number(goal.current) || 0) + linkedCompletions(goal);
}

export function progress(goal, depth = 0) {
  if (goal.done) return 1;
  if (goal.kind === 'steps') {
    const steps = goal.steps || [];
    return steps.length ? steps.filter((s) => s.done).length / steps.length : 0;
  }
  if (goal.kind === 'numeric') return clamp(goalValue(goal) / (Number(goal.target) || 1));
  const kids = depth < 3 ? childrenOf(goal.id) : [];
  if (kids.length) return kids.reduce((s, k) => s + progress(k, depth + 1), 0) / kids.length;
  return 0;
}

export function periodProgress(period, key = periodKey(period)) {
  const list = goalsFor(period, key);
  if (!list.length) return { count: 0, done: 0, percent: 0 };
  const total = list.reduce((s, g) => s + progress(g), 0);
  return { count: list.length, done: list.filter((g) => progress(g) >= 1).length, percent: total / list.length };
}

export function newGoal(partial = {}) {
  return {
    id: uid('goal'),
    title: '',
    description: '',
    categoryId: null,
    period: 'month',
    periodKey: periodKey('month'),
    kind: 'simple',
    target: null,
    current: 0,
    unit: '',
    steps: [],
    parentId: null,
    deadline: null,
    optional: false,
    milestone: false,
    done: false,
    doneAt: null,
    ...partial,
  };
}

/** Recalcula `done/doneAt` según el progreso y guarda. */
async function persist(goal) {
  const complete = goal.kind === 'simple' && !childrenOf(goal.id).length ? goal.done : progress({ ...goal, done: false }) >= 1;
  const g = { ...goal, done: goal.kind === 'simple' ? goal.done || complete : complete };
  if (g.done && !g.doneAt) g.doneAt = Date.now();
  if (!g.done) g.doneAt = null;
  const saved = await store.put('goals', g);
  // Si tiene padre, su estado puede cambiar también
  if (g.parentId) {
    const parent = store.get('goals', g.parentId);
    if (parent && parent.kind === 'simple') await persist({ ...parent, done: progress({ ...parent, done: false }) >= 1 });
  }
  return saved;
}

export async function saveGoal(goal) {
  const clean = { ...goal, title: (goal.title || '').trim() };
  if (clean.kind === 'numeric') clean.target = Number(clean.target);
  assertValid(validateGoal(clean));
  if (clean.parentId === clean.id) clean.parentId = null;
  return persist(clean);
}

export async function deleteGoal(goal) {
  for (const k of childrenOf(goal.id)) await store.put('goals', { ...k, parentId: null });
  for (const t of linkedTasks(goal.id)) await store.put('tasks', { ...t, goalId: null });
  await store.remove('goals', goal.id);
}

export const toggleSimple = (goal) => persist({ ...goal, done: !goal.done });

export function toggleStep(goal, stepId) {
  const steps = goal.steps.map((s) => (s.id === stepId ? { ...s, done: !s.done } : s));
  return persist({ ...goal, steps });
}

export function addToNumeric(goal, delta) {
  const current = Math.max(0, (Number(goal.current) || 0) + delta);
  return persist({ ...goal, current });
}

/** Lleva un objetivo al siguiente periodo (sin penalización). */
export function moveToNext(goal) {
  return persist({ ...goal, periodKey: shiftPeriod(goal.period, goal.periodKey, 1) });
}

export const newStep = (title) => ({ id: uid('step'), title: title.trim(), done: false });

/** Objetivos candidatos a "padre" de uno de cierto periodo */
export function parentCandidates(period) {
  const parentPeriod = PERIODS[period]?.parent;
  if (!parentPeriod) return [];
  return store.all('goals').filter((g) => g.period === parentPeriod && !g.done)
    .sort((a, b) => b.periodKey.localeCompare(a.periodKey));
}

export function completedGoals() {
  return store.all('goals').filter((g) => g.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
}
