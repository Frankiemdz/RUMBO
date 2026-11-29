/**
 * Logros y medallas (≈105, en 11 categorías).
 *
 * Cada logro mide una métrica (`metric`) y se desbloquea al llegar a `goal`.
 * Las métricas se calculan una vez en computeContext(), así el progreso
 * («23 / 50») se puede mostrar también en los logros que aún no tienes.
 *
 * Para añadir un logro: añade una entrada a ACHIEVEMENTS (y, si hace falta, la métrica
 * en computeContext). Los logros conseguidos se guardan con su fecha y nunca se pierden.
 * Los IDs de los logros antiguos se mantienen para no perder nada al actualizar.
 * Los «secretos» no muestran qué hay que hacer hasta conseguirlos.
 * Al completar un objetivo marcado como «hito personal» se crea además una medalla con su nombre.
 *
 * Filosofía: premian constancia, equilibrio y descanso; nunca la obsesión
 * (no hay logros por hacer muchísimas cosas en un día ni por no descansar).
 */
import { store } from '../core/store.js';
import { addDays, startOfWeek, daysBetween, today, toISO, weekday } from '../core/date.js';
import { dayStats } from './tasks.js';
import { computeStreaks, dayStatus } from './streaks.js';
import { sessionMinutes, subjects, kindOf } from './study.js';
import { minutesInRange } from './shifts.js';
import { counters } from './counters.js';
import { DEFAULT_CATEGORIES } from '../core/store.js';

export const TIERS = {
  bronze: { label: 'Bronce', color: '#D08B5B' },
  silver: { label: 'Plata', color: '#B9C4D6' },
  gold: { label: 'Oro', color: '#E8C25A' },
  special: { label: 'Especial', color: '#B07CFF' },
};

export const CATEGORIES = [
  { id: 'streak', name: 'Constancia', icon: 'flame' },
  { id: 'tasks', name: 'Tareas', icon: 'list' },
  { id: 'perfect', name: 'Días redondos', icon: 'sun' },
  { id: 'goals', name: 'Objetivos', icon: 'target' },
  { id: 'work', name: 'Trabajo', icon: 'briefcase' },
  { id: 'study', name: 'Estudio', icon: 'book' },
  { id: 'foryou', name: 'Para ti', icon: 'palette' },
  { id: 'balance', name: 'Equilibrio', icon: 'leaf' },
  { id: 'focus', name: 'Concentración', icon: 'clock' },
  { id: 'organize', name: 'Organización', icon: 'layers' },
  { id: 'secret', name: 'Secretos', icon: 'sparkle' },
];

/** Escalera de niveles: tier según la posición dentro de la serie */
function tierFor(i, n) {
  const r = n === 1 ? 0 : i / (n - 1);
  if (r >= 0.9) return 'special';
  if (r >= 0.6) return 'gold';
  if (r >= 0.3) return 'silver';
  return 'bronze';
}

/**
 * Crea una serie de logros por niveles.
 * @param {object} o { cat, metric, icon, goals, id(n), name(n,i), desc(n), ids? }
 */
function series(o) {
  return o.goals.map((n, i) => ({
    id: o.ids?.[n] || o.id(n),
    cat: o.cat,
    metric: o.metric,
    goal: n,
    icon: o.icon,
    tier: o.tiers?.[i] || tierFor(i, o.goals.length),
    name: o.name(n, i),
    description: o.desc(n),
  }));
}

const one = (cat, id, metric, name, description, tier, icon, goal = 1, extra = {}) => ({ cat, id, metric, name, description, tier, icon, goal, ...extra });
const hours = (n) => (n === 1 ? '1 hora' : `${n} horas`);

export const ACHIEVEMENTS = [
  // ---------- Constancia (12) ----------
  ...series({
    cat: 'streak', metric: 'bestStreak', icon: 'flame', goals: [3, 7, 14, 21, 30, 50, 75, 100, 150, 200, 365],
    id: (n) => `streak_${n}`,
    name: (n) => ({ 3: 'Arrancando', 7: 'Siete de siete', 14: 'Dos semanas', 21: 'Hábito en marcha', 30: 'Constancia', 50: 'Medio centenar', 75: 'Imparable', 100: 'Centenario', 150: 'Ciento cincuenta', 200: 'Doscientos', 365: 'Un año entero' }[n]),
    desc: (n) => `${n} días de racha.`,
  }),
  one('streak', 'comeback', 'comebacks', 'De vuelta', 'Retoma tus tareas después de unos días de pausa. ¡Bienvenido!', 'special', 'repeat'),

  // ---------- Tareas (12) ----------
  ...series({
    cat: 'tasks', metric: 'totalCompletions', icon: 'list', goals: [1, 10, 25, 50, 100, 250, 500, 1000],
    id: (n) => `tasks_${n}`, ids: { 1: 'first_task' },
    name: (n) => ({ 1: 'Primer paso', 10: 'Diez hechas', 25: 'En marcha', 50: 'Cincuenta', 100: 'Centena', 250: 'Doscientas cincuenta', 500: 'Imparable', 1000: 'Mil tareas' }[n]),
    desc: (n) => (n === 1 ? 'Completa tu primera tarea.' : `${n} tareas completadas.`),
  }),
  one('tasks', 'p1_10', 'p1Done', 'Apaga fuegos', 'Completa 10 tareas urgentes e importantes.', 'bronze', 'alert', 10),
  one('tasks', 'p1_50', 'p1Done', 'Sangre fría', 'Completa 50 tareas urgentes e importantes.', 'gold', 'alert', 50),
  one('tasks', 'p2_25', 'p2Done', 'Visión a largo plazo', 'Completa 25 tareas importantes pero no urgentes: planificar es avanzar.', 'silver', 'target', 25),
  one('tasks', 'p2_100', 'p2Done', 'Estratega', 'Completa 100 tareas importantes pero no urgentes.', 'gold', 'target', 100),

  // ---------- Días redondos (6) ----------
  ...series({
    cat: 'perfect', metric: 'perfectDays', icon: 'sun', goals: [1, 5, 10, 25, 50, 100],
    id: (n) => `perfect_${n}`, ids: { 1: 'first_day', 10: 'perfect_10' },
    name: (n) => ({ 1: 'Día redondo', 5: 'Cinco días redondos', 10: 'Diez días redondos', 25: 'Veinticinco redondos', 50: 'Cincuenta redondos', 100: 'Cien días redondos' }[n]),
    desc: (n) => (n === 1 ? 'Completa todas las tareas de un día.' : `${n} días con todo completado.`),
  }),

  // ---------- Objetivos (12) ----------
  ...series({ cat: 'goals', metric: 'goalsWeek', icon: 'target', goals: [1, 5, 10, 25], id: (n) => `goal_week_${n}`, ids: { 1: 'goal_week' },
    name: (n) => ({ 1: 'Semana cumplida', 5: 'Cinco semanas', 10: 'Diez semanas', 25: 'Veinticinco semanas' }[n]),
    desc: (n) => (n === 1 ? 'Consigue tu primer objetivo semanal.' : `${n} objetivos semanales conseguidos.`) }),
  ...series({ cat: 'goals', metric: 'goalsMonth', icon: 'target', goals: [1, 3, 6, 12], id: (n) => `goal_month_${n}`, ids: { 1: 'goal_month' },
    name: (n) => ({ 1: 'Mes conquistado', 3: 'Trimestre', 6: 'Medio año de metas', 12: 'Doce meses' }[n]),
    desc: (n) => (n === 1 ? 'Consigue tu primer objetivo mensual.' : `${n} objetivos mensuales conseguidos.`) }),
  ...series({ cat: 'goals', metric: 'goalsYear', icon: 'trophy', goals: [1, 3], id: (n) => `goal_year_${n}`, ids: { 1: 'goal_year' }, tiers: ['gold', 'special'],
    name: (n) => (n === 1 ? 'Gran objetivo' : 'Tres grandes objetivos'),
    desc: (n) => (n === 1 ? 'Alcanza un objetivo anual.' : `${n} objetivos anuales alcanzados.`) }),
  one('goals', 'goal_steps_10', 'bigStepsGoal', 'Paso a paso', 'Consigue un objetivo dividido en 10 pasos o más.', 'silver', 'list'),
  one('goals', 'goal_tree', 'annualWithChildren', 'Plan completo', 'Completa un objetivo anual con todos sus subobjetivos.', 'special', 'layers'),

  // ---------- Trabajo (8) ----------
  ...series({ cat: 'work', metric: 'shiftsCount', icon: 'briefcase', goals: [1, 5, 25, 50, 100, 250], id: (n) => `shifts_${n}`, ids: { 5: 'organized' },
    name: (n) => ({ 1: 'Primer turno', 5: 'Todo en su sitio', 25: 'Veinticinco turnos', 50: 'Cincuenta turnos', 100: 'Cien turnos', 250: 'Veterano' }[n]),
    desc: (n) => (n === 1 ? 'Registra tu primer turno de trabajo.' : `${n} turnos registrados.`) }),
  one('work', 'quick_schedule', 'quickUsed', 'Al vuelo', 'Mete tus turnos con la entrada rápida de horarios.', 'bronze', 'wand'),
  one('work', 'habitual_10', 'habitualShifts', 'Dos toques', 'Crea 10 turnos con tu horario habitual.', 'silver', 'clock', 10),

  // ---------- Estudio (10) ----------
  one('study', 'study_first', 'studySessions', 'A estudiar', 'Completa tu primera sesión de estudio.', 'bronze', 'book'),
  ...series({ cat: 'study', metric: 'studyHours', icon: 'book', goals: [5, 10, 25, 50, 100, 200], id: (n) => `study_${n}h`,
    name: (n) => ({ 5: 'Cinco horas', 10: 'Diez horas de estudio', 25: 'Veinticinco horas', 50: 'Cincuenta horas', 100: 'Cien horas', 200: 'Erudito' }[n]),
    desc: (n) => `Acumula ${hours(n)} de estudio completadas.` }),
  one('study', 'study_streak_7', 'studyStreakBest', 'Semana de estudio', 'Estudia 7 días seguidos.', 'gold', 'flame', 7),
  one('study', 'study_all_subjects', 'allSubjectsWeek', 'Todo cubierto', 'Estudia todas tus asignaturas (al menos 2) en una misma semana.', 'silver', 'layers'),
  one('study', 'study_target', 'subjectTargetMet', 'Meta semanal', 'Cumple el objetivo semanal de horas de una asignatura.', 'silver', 'target'),

  // ---------- Para ti (9) ----------
  one('foryou', 'hobby_first', 'hobbySessions', 'Tiempo para ti', 'Dedica tu primer rato a un hobby o deporte.', 'bronze', 'palette'),
  ...series({ cat: 'foryou', metric: 'hobbyHours', icon: 'palette', goals: [5, 10, 25, 50, 100], id: (n) => `hobby_${n}h`,
    name: (n) => ({ 5: 'Cinco horas para ti', 10: 'Lo que te gusta', 25: 'Veinticinco horas', 50: 'Cincuenta horas', 100: 'Cien horas para ti' }[n]),
    desc: (n) => `Acumula ${hours(n)} de tiempo para ti.` }),
  one('foryou', 'hobby_weeks_4', 'hobbyWeekStreak', 'Un mes cuidándote', 'Reserva tiempo para ti 4 semanas seguidas.', 'silver', 'repeat', 4),
  one('foryou', 'hobby_weeks_12', 'hobbyWeekStreak', 'Cuidarte es un hábito', 'Reserva tiempo para ti 12 semanas seguidas.', 'gold', 'repeat', 12),
  one('foryou', 'hobby_variety', 'hobbyActivities', 'Variedad', 'Disfruta de 3 actividades distintas para ti.', 'silver', 'sparkle', 3),

  // ---------- Equilibrio (10) ----------
  one('balance', 'balance', 'balancedWeeks', 'Equilibrio', 'Completa tareas de 3 categorías distintas en una semana.', 'silver', 'leaf'),
  one('balance', 'first_week', 'constantWeeks', 'Semana constante', 'Una semana con al menos 5 días cumplidos.', 'silver', 'calendar'),
  one('balance', 'full_day', 'fullDays', 'Día completo', 'Un día con trabajo, estudio y tiempo para ti.', 'bronze', 'sun'),
  one('balance', 'balanced_week', 'balancedTotal', 'Semana equilibrada', 'Una semana con trabajo, estudio y tiempo para ti.', 'silver', 'leaf'),
  one('balance', 'balanced_week_10', 'balancedTotal', 'Diez semanas en equilibrio', '10 semanas con trabajo, estudio y tiempo para ti.', 'gold', 'leaf', 10),
  one('balance', 'balanced_streak_4', 'balancedStreak', 'Un mes en equilibrio', '4 semanas equilibradas seguidas.', 'gold', 'leaf', 4),
  one('balance', 'balanced_streak_12', 'balancedStreak', 'Trimestre en equilibrio', '12 semanas equilibradas seguidas.', 'special', 'leaf', 12),
  one('balance', 'rest_1', 'restDays', 'Desconectar', 'Tómate un día de descanso. Recargar también es avanzar.', 'bronze', 'moon'),
  one('balance', 'rest_10', 'restDays', 'Sabes parar', 'Disfruta de 10 días de descanso.', 'silver', 'moon', 10),
  one('balance', 'vacation', 'vacations', 'Vacaciones', 'Registra tus vacaciones. ¡Disfrútalas!', 'bronze', 'plane'),

  // ---------- Concentración (6) ----------
  ...series({ cat: 'focus', metric: 'focusBlocks', icon: 'clock', goals: [1, 10, 25, 50, 100], id: (n) => `focus_${n}`,
    name: (n) => ({ 1: 'Primer foco', 10: 'Diez focos', 25: 'Mente clara', 50: 'Cincuenta focos', 100: 'Maestro del foco' }[n]),
    desc: (n) => (n === 1 ? 'Completa tu primer bloque de concentración.' : `${n} bloques de concentración completados.`) }),
  one('focus', 'focus_10h', 'focusHours', 'Diez horas de foco', 'Acumula 10 horas de concentración.', 'gold', 'clock', 10),

  // ---------- Organización (12) ----------
  ...series({ cat: 'organize', metric: 'daysSinceInstall', icon: 'calendar', goals: [7, 30, 180, 365], id: (n) => `days_${n}`,
    name: (n) => ({ 7: 'Primera semana', 30: 'Un mes juntos', 180: 'Medio año', 365: 'Un año en Rumbo' }[n]),
    desc: (n) => ({ 7: 'Usa la app durante una semana.', 30: 'Usa la app durante un mes.', 180: 'Usa la app durante seis meses.', 365: 'Usa la app durante un año.' }[n]) }),
  one('organize', 'plan_ahead_1', 'planAhead', 'La noche antes', 'Planifica una tarea para mañana la noche anterior.', 'bronze', 'moon'),
  one('organize', 'plan_ahead_10', 'planAhead', 'Siempre un paso por delante', 'Planifica 10 tareas la noche anterior.', 'silver', 'moon', 10),
  one('organize', 'backup', 'backupDone', 'A salvo', 'Haz tu primera copia de seguridad.', 'bronze', 'download'),
  one('organize', 'calendar_export', 'calendarExported', 'Sincronizado', 'Añade algo a tu calendario del iPhone.', 'bronze', 'calendar'),
  one('organize', 'custom_category', 'customCategories', 'A tu manera', 'Crea una categoría propia.', 'bronze', 'tag'),
  one('organize', 'theme_changed', 'themeChanged', 'Con estilo', 'Elige el tema que más te guste.', 'bronze', 'contrast'),
  one('organize', 'drags_10', 'drags', 'Ajuste fino', 'Ajusta 10 bloques arrastrándolos en la agenda.', 'silver', 'layers', 10),
  one('organize', 'flexible', 'postpones', 'Flexible', 'Pospón 5 tareas en lugar de abandonarlas. Cambiar de plan también vale.', 'silver', 'arrowR', 5),

  // ---------- Secretos (8) ----------
  one('secret', 'early_bird', 'earlyBird', 'Madrugador', 'Completa una tarea antes de las 7:00.', 'special', 'sun', 1, { secret: true }),
  one('secret', 'night_owl', 'nightOwl', 'Noctámbulo', 'Completa una tarea pasadas las 23:00.', 'special', 'moon', 1, { secret: true }),
  one('secret', 'weekend_round', 'weekendRound', 'Fin de semana redondo', 'Sábado y domingo cumplidos en el mismo fin de semana.', 'special', 'sparkle', 1, { secret: true }),
  one('secret', 'monday_round', 'mondayRound', 'Lunes con fuerza', 'Completa todas las tareas de un lunes.', 'special', 'flame', 1, { secret: true }),
  one('secret', 'new_year', 'newYear', 'Año nuevo', 'Completa una tarea un 1 de enero.', 'special', 'star', 1, { secret: true }),
  one('secret', 'leap_day', 'leapDay', 'Día bisiesto', 'Completa una tarea un 29 de febrero.', 'special', 'star', 1, { secret: true }),
  one('secret', 'all_themes', 'allThemes', 'Coleccionista de temas', 'Prueba los tres temas de la app.', 'special', 'contrast', 1, { secret: true }),
  one('secret', 'look_back', 'weeklySummaries', 'Mirar atrás', 'Revisa tu resumen semanal.', 'special', 'chart', 1, { secret: true }),
];

const isoOf = (ms) => toISO(new Date(ms));

/** Máxima cantidad de elementos consecutivos (por días o semanas) de un conjunto de fechas ISO */
function maxConsecutive(sortedIsos, step) {
  let best = 0;
  let run = 0;
  let prev = null;
  for (const d of sortedIsos) {
    run = prev && addDays(prev, step) === d ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return best;
}

export function computeContext() {
  const todayIso = today();
  const completions = store.all('completions');
  const dates = [...new Set(completions.map((c) => c.date))].sort();
  const tasksById = store.data.tasks;
  const priorityOfCompletion = (c) => Number(c.priority || tasksById.get(c.taskId)?.priority || 4);

  let perfectDays = 0;
  let mondayRound = 0;
  const perfectSet = new Set();
  for (const d of dates) {
    const st = dayStats(d);
    if (st.total && st.done >= st.total) {
      perfectDays += 1;
      perfectSet.add(d);
      if (weekday(d) === 0) mondayRound = 1;
    }
  }

  // Semanas con ≥5 días cumplidos y semanas con 3+ categorías
  const weeks = new Map();
  for (const c of completions) {
    const w = startOfWeek(c.date);
    if (!weeks.has(w)) weeks.set(w, new Set());
    if (c.categoryId) weeks.get(w).add(c.categoryId);
  }
  let constantWeeks = 0;
  let balancedWeeks = 0;
  let weekendRound = 0;
  for (const [w, cats] of weeks) {
    if (cats.size >= 3) balancedWeeks += 1;
    let doneDays = 0;
    for (let i = 0; i < 7; i++) {
      const d = addDays(w, i);
      if (d <= todayIso && dayStatus(d, todayIso) === 'done') doneDays += 1;
    }
    if (doneDays >= 5) constantWeeks += 1;
    const sat = addDays(w, 5);
    const sun = addDays(w, 6);
    if (sun <= todayIso && dayStatus(sat, todayIso) === 'done' && dayStatus(sun, todayIso) === 'done') weekendRound = 1;
  }

  let comebacks = 0;
  for (let i = 1; i < dates.length; i++) if (daysBetween(dates[i - 1], dates[i]) >= 4) comebacks += 1;

  // Objetivos
  const goals = store.all('goals');
  const doneGoals = goals.filter((g) => g.done);
  const goalsByPeriod = (p) => doneGoals.filter((g) => g.period === p).length;
  const bigStepsGoal = doneGoals.some((g) => (g.steps || []).length >= 10) ? 1 : 0;
  const annualWithChildren = doneGoals.some((g) => g.period === 'year' && goals.some((k) => k.parentId === g.id)
    && goals.filter((k) => k.parentId === g.id).every((k) => k.done)) ? 1 : 0;

  // Trabajo
  const shifts = store.all('shifts');
  // Estudio y para ti
  const sessions = store.all('studySessions');
  const done = sessions.filter((s) => s.done);
  const doneOf = (kind) => done.filter((s) => kindOf(s) === kind);
  const minutesOf = (kind) => doneOf(kind).reduce((m, s) => m + sessionMinutes(s), 0);
  const studyDays = [...new Set(doneOf('study').map((s) => s.date))].sort();

  // Asignaturas: todas en una semana / meta semanal cumplida
  const studySubjects = subjects('study');
  let allSubjectsWeek = 0;
  let subjectTargetMet = 0;
  const studyByWeek = new Map();
  for (const s of doneOf('study')) {
    const w = startOfWeek(s.date);
    if (!studyByWeek.has(w)) studyByWeek.set(w, new Map());
    const m = studyByWeek.get(w);
    m.set(s.subjectId, (m.get(s.subjectId) || 0) + sessionMinutes(s));
  }
  for (const m of studyByWeek.values()) {
    if (studySubjects.length >= 2 && studySubjects.every((x) => m.has(x.id))) allSubjectsWeek = 1;
    if (studySubjects.some((x) => x.weeklyTargetMin && (m.get(x.id) || 0) >= x.weeklyTargetMin)) subjectTargetMet = 1;
  }

  const hobbyWeeks = [...new Set(doneOf('hobby').map((s) => startOfWeek(s.date)))].sort();

  // Equilibrio: días y semanas con trabajo + estudio + para ti (planificados)
  const shiftDates = new Set(shifts.map((s) => s.date));
  const studyDates = new Set(sessions.filter((s) => kindOf(s) === 'study').map((s) => s.date));
  const hobbyDates = new Set(sessions.filter((s) => kindOf(s) === 'hobby').map((s) => s.date));
  const fullDays = [...shiftDates].filter((d) => studyDates.has(d) && hobbyDates.has(d)).length;
  const weekKeys = (set) => new Set([...set].map((d) => startOfWeek(d)));
  const wWork = weekKeys(shiftDates);
  const wStudy = weekKeys(studyDates);
  const wHobby = weekKeys(hobbyDates);
  const balancedList = [...wWork].filter((w) => wStudy.has(w) && wHobby.has(w)).sort();

  const daysOff = store.all('daysOff');
  const settings = store.settings;
  const cnt = counters();
  const seeded = store.get('meta', 'seeded')?.at;
  const defaultNames = new Set(DEFAULT_CATEGORIES.map((c) => c.name.toLowerCase()));
  const hasExport = ['tasks', 'shifts', 'studySessions'].some((n) => store.all(n).some((r) => r.calendarExportedAt));
  const planAhead = store.all('tasks').filter((t) => t.date && t.createdAt
    && new Date(t.createdAt).getHours() >= 18 && addDays(isoOf(t.createdAt), 1) === t.date).length;

  const streaks = computeStreaks(todayIso);
  return {
    totalCompletions: completions.length,
    p1Done: completions.filter((c) => priorityOfCompletion(c) === 1).length,
    p2Done: completions.filter((c) => priorityOfCompletion(c) === 2).length,
    perfectDays,
    constantWeeks,
    balancedWeeks,
    comebacks,
    bestStreak: streaks.best,
    currentStreak: streaks.current,
    goalsWeek: goalsByPeriod('week'),
    goalsMonth: goalsByPeriod('month'),
    goalsYear: goalsByPeriod('year'),
    bigStepsGoal,
    annualWithChildren,
    shiftsCount: shifts.length,
    quickUsed: shifts.some((s) => s.source === 'quick') ? 1 : 0,
    habitualShifts: shifts.filter((s) => s.source === 'habitual').length,
    studySessions: doneOf('study').length,
    studyHours: minutesOf('study') / 60,
    studyMinutes: minutesOf('study'),
    studyStreakBest: maxConsecutive(studyDays, 1),
    allSubjectsWeek,
    subjectTargetMet,
    hobbySessions: doneOf('hobby').length,
    hobbyHours: minutesOf('hobby') / 60,
    hobbyMinutes: minutesOf('hobby'),
    hobbyWeekStreak: maxConsecutive(hobbyWeeks, 7),
    hobbyActivities: new Set(doneOf('hobby').map((s) => s.subjectId).filter(Boolean)).size,
    fullDays,
    balancedTotal: balancedList.length,
    balancedStreak: maxConsecutive(balancedList, 7),
    restDays: (settings.restDays || []).filter((d) => d <= todayIso).length + daysOff.filter((d) => d.kind === 'rest' && d.date <= todayIso).length,
    vacations: daysOff.some((d) => d.kind === 'vacation') ? 1 : 0,
    focusBlocks: Number(cnt.focusBlocks) || 0,
    focusHours: (Number(cnt.focusMinutes) || 0) / 60,
    daysSinceInstall: seeded ? daysBetween(isoOf(seeded), todayIso) : 0,
    planAhead,
    backupDone: settings.lastBackup ? 1 : 0,
    calendarExported: hasExport ? 1 : 0,
    customCategories: store.all('categories').filter((c) => !defaultNames.has(c.name.trim().toLowerCase())).length,
    themeChanged: settings.themeChosen ? 1 : 0,
    drags: Number(cnt.drags) || 0,
    postpones: Number(cnt.postpones) || 0,
    earlyBird: completions.some((c) => new Date(c.completedAt).getHours() < 7) ? 1 : 0,
    nightOwl: completions.some((c) => new Date(c.completedAt).getHours() >= 23) ? 1 : 0,
    weekendRound,
    mondayRound,
    newYear: completions.some((c) => c.date.endsWith('-01-01')) ? 1 : 0,
    leapDay: completions.some((c) => c.date.endsWith('-02-29')) ? 1 : 0,
    allThemes: (settings.themesUsed || []).length >= 3 ? 1 : 0,
    weeklySummaries: Number(cnt.weeklySummaries) || 0,
    shiftMinutesWeek: minutesInRange(startOfWeek(todayIso), addDays(startOfWeek(todayIso), 6)),
  };
}

/** Progreso de un logro (0..1) y texto «actual / meta» */
export function progressOf(def, ctx) {
  const value = Number(ctx[def.metric]) || 0;
  const ratio = Math.min(1, value / def.goal);
  const fmt = (v) => (Number.isInteger(v) ? v : Math.floor(v * 10) / 10).toLocaleString('es-ES');
  return { value, ratio, label: def.goal > 1 ? `${fmt(Math.min(value, def.goal))} / ${fmt(def.goal)}` : '' };
}

/** Evalúa todas las reglas y guarda las nuevas. Devuelve las recién desbloqueadas. */
export async function evaluateAchievements() {
  const ctx = computeContext();
  const fresh = [];
  for (const def of ACHIEVEMENTS) {
    if (!store.data.achievements.has(def.id) && (Number(ctx[def.metric]) || 0) >= def.goal) {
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
  const custom = store.all('achievements').filter((a) => a.custom).map((a) => ({ ...describe(a), cat: 'goals' }));
  return [...base, ...custom];
}

export function recentAchievements(n = 3) {
  return store.all('achievements').sort((a, b) => b.unlockedAt - a.unlockedAt).slice(0, n).map(describe)
    .filter((a) => a.name);
}
