/**
 * Bloques de tiempo personales: «Estudio» y «Hobbies» comparten este módulo.
 * El campo `kind` distingue el tipo ('study' por defecto, 'hobby').
 *
 * Subject (asignatura o hobby): { id, kind, name, color, weeklyTargetMin, order }
 * StudySession (sesión / rato):  { id, kind, date, start, end, subjectId, topic, notes, done, doneAt, calendarExportedAt }
 *   - end '00:00' significa hasta medianoche.
 *
 * Las sesiones completadas suman como progreso (cuentan a favor en las rachas),
 * pero las no completadas nunca penalizan.
 */
import { store } from '../core/store.js';
import { uid } from '../core/utils.js';
import { toMin, addDays, startOfWeek } from '../core/date.js';
import { assertValid, HHMM, ISO_DATE } from '../core/validate.js';

export const SUBJECT_PALETTE = ['#9B7BFF', '#4C8DFF', '#2EC4C4', '#2ECC8F', '#E8C25A', '#FF7A59', '#FF5C8A', '#8A94A6'];

export const KINDS = ['study', 'hobby'];
export const kindOf = (x) => x?.kind || 'study';
const ofKind = (kind) => (x) => !kind || kindOf(x) === kind;

// ---------- Asignaturas / hobbies ----------
export const subjects = (kind) => store.all('subjects').filter(ofKind(kind)).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
export const subjectById = (id) => (id ? store.get('subjects', id) : null);
export const subjectColor = (id) => subjectById(id)?.color || '#9B7BFF';

export async function saveSubject(s) {
  const clean = {
    id: s.id || uid('subj'),
    order: s.order ?? store.data.subjects.size,
    ...s,
    kind: kindOf(s),
    name: (s.name || '').trim(),
    weeklyTargetMin: s.weeklyTargetMin ? Math.max(0, Math.round(Number(s.weeklyTargetMin))) : 0,
  };
  if (!clean.name) throw new Error('Ponle un nombre.');
  return store.put('subjects', clean);
}

export async function deleteSubject(id) {
  for (const s of store.all('studySessions').filter((x) => x.subjectId === id)) {
    await store.put('studySessions', { ...s, subjectId: null }, { silent: true });
  }
  await store.remove('subjects', id);
}

// ---------- Sesiones ----------
export function sessionInterval(s) {
  const start = toMin(s.start);
  let end = toMin(s.end);
  if (end <= start) end += 1440; // '00:00' = medianoche
  return { start, end };
}

export const sessionMinutes = (s) => {
  const { start, end } = sessionInterval(s);
  return end - start;
};

export function validateSession(s) {
  const e = [];
  if (!ISO_DATE.test(s.date || '')) e.push('Fecha no válida.');
  if (!HHMM.test(s.start || '') || !HHMM.test(s.end || '')) e.push('Horas no válidas.');
  else {
    const { start, end } = sessionInterval(s);
    if (end - start < 5) e.push('La sesión es demasiado corta.');
    if (end > 1440) e.push('La sesión debe terminar como tarde a medianoche.');
  }
  return e;
}

export function newSession(partial = {}) {
  return { id: uid('study'), kind: 'study', date: partial.date, start: '18:00', end: '19:00', subjectId: null, topic: '', notes: '', done: false, doneAt: null, ...partial };
}

export async function saveSession(s) {
  const clean = { ...s, kind: kindOf(s), topic: (s.topic || '').trim(), notes: (s.notes || '').trim() };
  assertValid(validateSession(clean));
  return store.put('studySessions', clean);
}

export const deleteSession = (id) => store.remove('studySessions', id);

export function sessionsForDate(iso, kind) {
  return store.all('studySessions').filter((s) => s.date === iso && ofKind(kind)(s)).sort((a, b) => toMin(a.start) - toMin(b.start));
}

export function sessionsInRange(from, to, kind) {
  return store.all('studySessions').filter((s) => s.date >= from && s.date <= to && ofKind(kind)(s));
}

export function setSessionDone(s, done) {
  return store.put('studySessions', { ...s, done, doneAt: done ? Date.now() : null });
}

/** Minutos estudiados (completados) y planificados por asignatura en una semana */
export function weekSummary(iso, kind = 'study') {
  const monday = startOfWeek(iso);
  const list = sessionsInRange(monday, addDays(monday, 6), kind);
  const bySubject = new Map();
  for (const s of list) {
    const key = s.subjectId || '_none';
    if (!bySubject.has(key)) bySubject.set(key, { planned: 0, done: 0 });
    const row = bySubject.get(key);
    row.planned += sessionMinutes(s);
    if (s.done) row.done += sessionMinutes(s);
  }
  return {
    planned: list.reduce((m, s) => m + sessionMinutes(s), 0),
    done: list.filter((s) => s.done).reduce((m, s) => m + sessionMinutes(s), 0),
    bySubject,
  };
}

export const totalStudiedMinutes = (kind = 'study') => store.all('studySessions').filter((s) => s.done && kindOf(s) === kind).reduce((m, s) => m + sessionMinutes(s), 0);

/** Copia las sesiones de una semana a otra (sin marcar como hechas) */
export async function copyStudyWeek(fromIso, toIso, kind = 'study') {
  const src = startOfWeek(fromIso);
  const dst = startOfWeek(toIso);
  const list = sessionsInRange(src, addDays(src, 6), kind);
  const copies = list.map((s) => newSession({
    kind,
    date: addDays(dst, Math.round((new Date(s.date) - new Date(src)) / 86400000)),
    start: s.start, end: s.end, subjectId: s.subjectId, topic: s.topic,
  }));
  if (copies.length) await store.putMany('studySessions', copies);
  return copies.length;
}
