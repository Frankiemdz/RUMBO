/**
 * Logros y medallas.
 *
 * Cada definición tiene una función `check(ctx)` que recibe métricas ya calculadas.
 * Para añadir un logro nuevo basta con añadir una entrada a ACHIEVEMENTS.
 * Los logros desbloqueados se guardan en la colección 'achievements' con su fecha
 * y nunca se pierden (aunque después se rompa una racha).
 *
 * Además existen logros personalizados: al completar un objetivo marcado como
 * «hito personal» se crea una medalla con su nombre.
 */
import { store } from '../core/store.js';
import { addDays, startOfWeek, daysBetween, today } from '../core/date.js';
import { dayStats } from './tasks.js';
import { computeStreaks, dayStatus } from './streaks.js';
import { totalStudiedMinutes } from './study.js';

export const TIERS = {
  bronze: { label: 'Bronce', color: '#D08B5B' },
  silver: { label: 'Plata', color: '#B9C4D6' },
  gold: { label: 'Oro', color: '#E8C25A' },
  special: { label: 'Especial', color: '#B07CFF' },
};

export const ACHIEVEMENTS = [
  { id: 'first_task', name: 'Primer paso', description: 'Completa tu primera tarea.', tier: 'bronze', icon: 'check', check: (c) => c.totalCompletions >= 1 },
  { id: 'first_day', name: 'Día redondo', description: 'Completa todas las tareas de un día.', tier: 'bronze', icon: 'sun', check: (c) => c.perfectDays >= 1 },
  { id: 'streak_3', name: 'Arrancando', description: '3 días de racha cumpliendo hábitos.', tier: 'bronze', icon: 'flame', check: (c) => c.bestStreak >= 3 },
  { id: 'first_week', name: 'Semana constante', description: 'Una semana con al menos 5 días cumplidos.', tier: 'silver', icon: 'calendar', check: (c) => c.constantWeeks >= 1 },
  { id: 'streak_7', name: 'Siete de siete', description: '7 días de racha.', tier: 'silver', icon: 'flame', check: (c) => c.bestStreak >= 7 },
  { id: 'streak_30', name: 'Constancia', description: '30 días de racha.', tier: 'gold', icon: 'flame', check: (c) => c.bestStreak >= 30 },
  { id: 'streak_100', name: 'Centenario', description: '100 días de racha.', tier: 'special', icon: 'crown', check: (c) => c.bestStreak >= 100 },
  { id: 'tasks_25', name: 'En marcha', description: '25 tareas completadas.', tier: 'bronze', icon: 'list', check: (c) => c.totalCompletions >= 25 },
  { id: 'tasks_100', name: 'Centena', description: '100 tareas completadas.', tier: 'silver', icon: 'list', check: (c) => c.totalCompletions >= 100 },
  { id: 'tasks_500', name: 'Imparable', description: '500 tareas completadas.', tier: 'gold', icon: 'list', check: (c) => c.totalCompletions >= 500 },
  { id: 'perfect_10', name: 'Diez días redondos', description: '10 días con todo completado.', tier: 'silver', icon: 'sun', check: (c) => c.perfectDays >= 10 },
  { id: 'goal_week', name: 'Semana cumplida', description: 'Consigue tu primer objetivo semanal.', tier: 'bronze', icon: 'target', check: (c) => c.goalsDone.week >= 1 },
  { id: 'goal_month', name: 'Mes conquistado', description: 'Consigue tu primer objetivo mensual.', tier: 'silver', icon: 'target', check: (c) => c.goalsDone.month >= 1 },
  { id: 'goal_year', name: 'Gran objetivo', description: 'Alcanza un objetivo anual.', tier: 'gold', icon: 'trophy', check: (c) => c.goalsDone.year >= 1 },
  { id: 'balance', name: 'Equilibrio', description: 'Completa tareas de 3 categorías distintas en una semana.', tier: 'silver', icon: 'leaf', check: (c) => c.balancedWeeks >= 1 },
  { id: 'comeback', name: 'De vuelta', description: 'Retoma tus tareas después de unos días de pausa. ¡Bienvenido!', tier: 'special', icon: 'repeat', check: (c) => c.comebacks >= 1 },
  { id: 'study_first', name: 'A estudiar', description: 'Completa tu primera sesión de estudio.', tier: 'bronze', icon: 'book', check: (c) => c.studyMinutes > 0 },
  { id: 'study_10h', name: 'Diez horas de estudio', description: 'Acumula 10 horas de estudio completadas.', tier: 'silver', icon: 'book', check: (c) => c.studyMinutes >= 600 },
  { id: 'study_50h', name: 'Cincuenta horas', description: 'Acumula 50 horas de estudio completadas.', tier: 'gold', icon: 'book', check: (c) => c.studyMinutes >= 3000 },
  { id: 'hobby_first', name: 'Tiempo para ti', description: 'Dedica tu primer rato a un hobby.', tier: 'bronze', icon: 'palette', check: (c) => c.hobbyMinutes > 0 },
  { id: 'hobby_10h', name: 'Lo que te gusta', description: 'Acumula 10 horas de hobbies.', tier: 'silver', icon: 'palette', check: (c) => c.hobbyMinutes >= 600 },
  { id: 'organized', name: 'Todo en su sitio', description: 'Registra tus turnos de trabajo de una semana.', tier: 'bronze', icon: 'briefcase', check: (c) => c.shiftsCount >= 5 },
];

export function computeContext() {
  const completions = store.all('completions');
  const dates = [...new Set(completions.map((c) => c.date))].sort();
  const todayIso = today();

  let perfectDays = 0;
  for (const d of dates) {
    const st = dayStats(d);
    if (st.total && st.done >= st.total) perfectDays += 1;
  }

  // Semanas con ≥5 días cumplidos y semanas equilibradas (3+ categorías)
  const weeks = new Map();
  for (const c of completions) {
    const w = startOfWeek(c.date);
    if (!weeks.has(w)) weeks.set(w, { cats: new Set() });
    if (c.categoryId) weeks.get(w).cats.add(c.categoryId);
  }
  let constantWeeks = 0;
  let balancedWeeks = 0;
  for (const [w, info] of weeks) {
    if (info.cats.size >= 3) balancedWeeks += 1;
    let doneDays = 0;
    for (let i = 0; i < 7; i++) {
      const d = addDays(w, i);
      if (d <= todayIso && dayStatus(d, todayIso) === 'done') doneDays += 1;
    }
    if (doneDays >= 5) constantWeeks += 1;
  }

  let comebacks = 0;
  for (let i = 1; i < dates.length; i++) if (daysBetween(dates[i - 1], dates[i]) >= 4) comebacks += 1;

  const goalsDone = { week: 0, month: 0, year: 0 };
  for (const g of store.all('goals')) if (g.done) goalsDone[g.period] = (goalsDone[g.period] || 0) + 1;

  const streaks = computeStreaks(todayIso);
  return {
    totalCompletions: completions.length,
    perfectDays,
    constantWeeks,
    balancedWeeks,
    comebacks,
    goalsDone,
    bestStreak: streaks.best,
    currentStreak: streaks.current,
    shiftsCount: store.data.shifts.size,
    studyMinutes: totalStudiedMinutes('study'),
    hobbyMinutes: totalStudiedMinutes('hobby'),
  };
}

/** Evalúa todas las reglas y guarda las nuevas. Devuelve las recién desbloqueadas. */
export async function evaluateAchievements() {
  const ctx = computeContext();
  const fresh = [];
  for (const def of ACHIEVEMENTS) {
    if (!store.data.achievements.has(def.id) && def.check(ctx)) {
      fresh.push({ id: def.id, unlockedAt: Date.now() });
    }
  }
  // Hitos personales
  for (const g of store.all('goals')) {
    const id = `milestone_${g.id}`;
    if (g.milestone && g.done && !store.data.achievements.has(id)) {
      fresh.push({ id, unlockedAt: Date.now(), custom: true, name: g.title, description: 'Hito personal alcanzado.', tier: 'special', icon: 'star' });
    }
  }
  if (fresh.length) await store.putMany('achievements', fresh);
  return fresh.map(describe);
}

/** Une la definición con el registro guardado */
export function describe(rec) {
  const def = ACHIEVEMENTS.find((a) => a.id === rec.id);
  return { ...(def || {}), ...rec, unlocked: true };
}

export function allAchievements() {
  const unlocked = store.data.achievements;
  const base = ACHIEVEMENTS.map((def) => (unlocked.has(def.id) ? describe(unlocked.get(def.id)) : { ...def, unlocked: false }));
  const custom = store.all('achievements').filter((a) => a.custom).map(describe);
  return [...base, ...custom];
}

export function recentAchievements(n = 3) {
  return store.all('achievements').sort((a, b) => b.unlockedAt - a.unlockedAt).slice(0, n).map(describe);
}
