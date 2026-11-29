/**
 * Pruebas de la lógica de negocio (sin navegador).
 * Ejecutar con:  node tests/domain.test.mjs
 */
import assert from 'node:assert/strict';
import { store } from '../js/core/store.js';
import { addDays, today, startOfWeek } from '../js/core/date.js';
import { parseSchedule } from '../js/domain/shiftParser.js';
import { newTask, saveTask, setDone, tasksForDate, postpone, isDone, tasklist, estimateTotal } from '../js/domain/tasks.js';
import { computeStreaks } from '../js/domain/streaks.js';
import { evaluateAchievements } from '../js/domain/achievements.js';
import { newGoal, saveGoal, progress, toggleStep, newStep } from '../js/domain/goals.js';
import { newShift, saveShift, shiftMinutes, copyWeek, shiftsForDate } from '../js/domain/shifts.js';
import { freeSlots, conflictsFor } from '../js/domain/planner.js';
import { buildCalendar, taskToEvent, shiftToEvent } from '../js/domain/ics.js';

class MemoryAdapter {
  constructor() { this.s = {}; }
  async open() { return this; }
  async getAll(n) { return Object.values(this.s[n] || {}); }
  async put(n, r) { (this.s[n] ||= {})[r.id] = r; }
  async putMany(n, rs) { rs.forEach((r) => this.put(n, r)); }
  async remove(n, id) { delete (this.s[n] || {})[id]; }
  async clear(n) { this.s[n] = {}; }
}

let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log('✓', name); };

await store.init(new MemoryAdapter());
const t0 = today();
const monday = startOfWeek(t0);

await test('parser: ejemplo del enunciado', () => {
  const { entries, unparsed } = parseSchedule('Lunes 9-17, martes 14-22, miércoles libre, jueves 10-18 y viernes 12-20', monday);
  assert.equal(unparsed.length, 0);
  assert.equal(entries.length, 5);
  assert.deepEqual(entries.map((e) => e.kind), ['shift', 'shift', 'rest', 'shift', 'shift']);
  assert.equal(entries[0].start, '09:00'); assert.equal(entries[0].end, '17:00'); assert.equal(entries[0].date, monday);
  assert.equal(entries[1].type, 'afternoon');
  assert.equal(entries[4].date, addDays(monday, 4));
});

await test('parser: rangos, partido, noche, minutos, varios días', () => {
  const r = parseSchedule('lunes a miércoles 9:30-17:30; jueves 10-14 y 17-21; viernes 22-6; sábado y domingo libre', monday);
  const shifts = r.entries.filter((e) => e.kind === 'shift');
  assert.equal(shifts.filter((e) => e.date <= addDays(monday, 2)).length, 3);
  assert.equal(shifts[0].start, '09:30');
  const jue = shifts.filter((e) => e.date === addDays(monday, 3));
  assert.equal(jue.length, 2); assert.ok(jue.every((e) => e.type === 'split'));
  assert.equal(shifts.find((e) => e.date === addDays(monday, 4)).type, 'night');
  assert.equal(r.entries.filter((e) => e.kind === 'rest').length, 2);
});

await test('parser: "de 8 a 15" y fechas dd/mm', () => {
  const r = parseSchedule('15/12 de 8 a 15, martes vacaciones', monday);
  assert.equal(r.entries.find((e) => e.kind === 'shift').start, '08:00');
  assert.ok(r.entries.some((e) => e.kind === 'vacation'));
  assert.ok(r.entries.find((e) => e.kind === 'shift').date.endsWith('-12-15'));
});

await test('turnos: noche cruza medianoche y horas con pausa', async () => {
  const s = await saveShift(newShift({ date: t0, start: '22:00', end: '06:00', breakMin: 30, type: 'night' }));
  assert.equal(shiftMinutes(s), 450);
  const ev = shiftToEvent(s);
  assert.equal(ev.end.slice(0, 8), addDays(t0, 1).replace(/-/g, ''));
  // El día siguiente tiene ocupado 00:00-06:00
  const slots = freeSlots(addDays(t0, 1));
  assert.ok(slots[0].start >= 8 * 60);
  await store.remove('shifts', s.id);
});

await test('tareas recurrentes, completar y posponer', async () => {
  const habit = await saveTask(newTask({ title: 'Leer', priority: 2, estimateMin: 30, date: addDays(t0, -10), recurrence: { type: 'weekly', days: [0, 1, 2, 3, 4, 5, 6] } }));
  assert.ok(tasksForDate(t0).some((t) => t.id === habit.id));
  await setDone(habit, t0, true);
  assert.ok(isDone(habit.id, t0));
  const tomorrow = addDays(t0, 1);
  await postpone(habit, tomorrow, addDays(t0, 2));
  assert.equal(tasksForDate(tomorrow).filter((t) => t.title === 'Leer').length, 0);
  assert.equal(tasksForDate(addDays(t0, 2)).filter((t) => t.title === 'Leer').length, 2);
});

await test('rachas flexibles con comodín y descanso', async () => {
  const habit = store.all('tasks').find((t) => t.title === 'Leer');
  for (let i = 1; i <= 9; i++) if (i !== 4) await setDone(habit, addDays(t0, -i), true); // falla 1 día
  const st = computeStreaks();
  assert.ok(st.current >= 9, `racha actual ${st.current}`); // el comodín cubre el fallo
  const fresh = await evaluateAchievements();
  const ids = fresh.map((a) => a.id);
  assert.ok(ids.includes('first_task') && ids.includes('streak_3') && ids.includes('streak_7'));
});

await test('objetivos: pasos y numérico vinculado a tareas', async () => {
  const g = await saveGoal(newGoal({ title: 'Proyecto', period: 'week', periodKey: '2026-W48', kind: 'steps', steps: [newStep('a'), newStep('b')] }));
  const g2 = await toggleStep(store.get('goals', g.id), g.steps[0].id);
  assert.equal(progress(g2), 0.5);
  const num = await saveGoal(newGoal({ title: 'Gym 3 veces', period: 'month', kind: 'numeric', target: 3 }));
  const gym = await saveTask(newTask({ title: 'Gym', priority: 1, date: t0, goalId: num.id }));
  await setDone(gym, t0, true);
  assert.ok(Math.abs(progress(store.get('goals', num.id)) - 1 / 3) < 0.01);
});

await test('prioridad obligatoria, sin fecha y orden por prioridad', async () => {
  await assert.rejects(() => saveTask(newTask({ title: 'Sin prioridad' })));
  const a = await saveTask(newTask({ title: 'Llamar banco', priority: 3, date: null, estimateMin: 15 }));
  await saveTask(newTask({ title: 'Entregar práctica', priority: 1, date: t0, estimateMin: 90 }));
  const list = tasklist('pending');
  assert.equal(list[0].task.title, 'Entregar práctica');
  assert.ok(list.findIndex((i) => i.task.id === a.id) > 0);
  assert.equal(estimateTotal(list.filter((i) => i.task.title !== 'Leer')), 105);
  await setDone(a, null, true);
  assert.ok(isDone(a.id, null));
  assert.ok(!tasklist('pending').some((i) => i.task.id === a.id));
});

await test('solapamientos con turnos', async () => {
  await saveShift(newShift({ date: t0, start: '09:00', end: '17:00' }));
  const c = conflictsFor({ id: 'x', date: t0, startTime: '16:00', endTime: '18:00' });
  assert.ok(c.some((x) => x.kind === 'shift'));
});

await test('copiar semana', async () => {
  const n = await copyWeek(t0, addDays(t0, 7));
  assert.ok(n >= 1);
  assert.equal(shiftsForDate(addDays(t0, 7)).length, 1);
});

await test('ICS válido con RRULE, UID y plegado', () => {
  const habit = store.all('tasks').find((t) => t.title === 'Leer');
  const ics = buildCalendar([taskToEvent({ ...habit, startTime: '07:30', endTime: '08:00', description: 'Una descripción larga, con comas; y punto y coma '.repeat(4) })]);
  assert.match(ics, /BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR,SA,SU/);
  assert.match(ics, /UID:task_.*@rumbo\.app/);
  assert.match(ics, /EXDATE:\d{8}T073000/);
  assert.ok(ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75));
});

await test('estudio: sesiones, horas por asignatura, racha y logro', async () => {
  const { saveSubject, saveSession, newSession, weekSummary, setSessionDone, copyStudyWeek, sessionsForDate } = await import('../js/domain/study.js');
  const subj = await saveSubject({ name: 'Acceso a Datos', color: '#4C8DFF', weeklyTargetMin: 180 });
  const day = addDays(t0, 3);
  const s1 = await saveSession(newSession({ date: day, start: '18:00', end: '19:30', subjectId: subj.id }));
  await assert.rejects(() => saveSession(newSession({ date: day, start: '23:00', end: '01:00' })));
  let w = weekSummary(day);
  assert.equal(w.bySubject.get(subj.id).planned, 90);
  await setSessionDone(s1, true);
  w = weekSummary(day);
  assert.equal(w.done, 90);
  // El estudio ocupa tiempo: el hueco libre lo respeta
  assert.ok(!freeSlots(day).some((x) => x.start < 18 * 60 + 30 && x.end > 18 * 60 + 30));
  const n = await copyStudyWeek(day, addDays(day, 7));
  assert.equal(n, 1);
  assert.equal(sessionsForDate(addDays(day, 7))[0].done, false);
  const fresh = await evaluateAchievements();
  assert.ok(fresh.some((a) => a.id === 'study_first'));
});

await test('hobbies: separados del estudio y categoría Hobbies', async () => {
  const { saveSubject, saveSession, newSession, subjects, sessionsForDate, totalStudiedMinutes, setSessionDone } = await import('../js/domain/study.js');
  const guitar = await saveSubject({ kind: 'hobby', name: 'Guitarra', color: '#2EC4C4' });
  assert.ok(subjects('hobby').some((x) => x.id === guitar.id));
  assert.ok(!subjects('study').some((x) => x.id === guitar.id));
  const day = addDays(t0, 5);
  const r = await saveSession(newSession({ kind: 'hobby', date: day, start: '21:00', end: '22:00', subjectId: guitar.id }));
  assert.equal(sessionsForDate(day, 'hobby').length, 1);
  assert.equal(sessionsForDate(day, 'study').length, 0);
  await setSessionDone(r, true);
  assert.equal(totalStudiedMinutes('hobby'), 60);
  assert.ok(store.all('categories').some((c) => c.name === 'Hobbies'));
  const fresh = await evaluateAchievements();
  assert.ok(fresh.some((a) => a.id === 'hobby_first'));
});

await test('horario habitual: entradas sugeridas y turno en un toque', async () => {
  const { habitualStarts, habitualShift, saveHabitual } = await import('../js/domain/shifts.js');
  assert.ok(habitualStarts().suggested); // sin configurar: sugiere desde el historial
  await saveHabitual({ starts: ['14:00', '09:00'], hours: 8, breakMin: 30 });
  assert.deepEqual(habitualStarts(), { starts: ['09:00', '14:00'], suggested: false });
  const s = habitualShift(t0, '14:00');
  assert.equal(s.end, '22:30'); assert.equal(s.breakMin, 30); assert.equal(s.type, 'afternoon');
  const night = habitualShift(t0, '22:00');
  assert.equal(night.end, '06:30'); assert.equal(night.type, 'night');
});

await test('migración v3 añade «Hobbies» a categorías existentes', async () => {
  const old = new MemoryAdapter();
  old.s.categories = { c1: { id: 'c1', name: 'Estudios', color: '#000', order: 0 } };
  old.s.meta = { schema: { id: 'schema', version: 2 }, seeded: { id: 'seeded', at: 1 } };
  const { store: s2 } = await import('../js/core/store.js?v3');
  await s2.init(old);
  assert.ok(s2.all('categories').some((c) => c.name === 'Hobbies'));
  assert.equal(s2.get('meta', 'schema').version, 4);
});

console.log(`\n${passed} pruebas superadas`);
