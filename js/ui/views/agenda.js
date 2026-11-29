/**
 * Agenda unificada: un solo sitio para ver y planificar el día.
 *
 * - Vista «Día» (por defecto): tarjetas de turnos, estudio, tiempo para ti y tareas con hora
 *   sobre una línea de tiempo. Todas se pueden mover y estirar. Arriba, lo que no tiene hora
 *   (tareas sin hora y objetivos de la semana).
 * - Vista «Mes»: calendario con puntos de colores por tipo; al tocar un día se abre su vista de día.
 * - Menú «⋯»: gestión (semana de trabajo, entrada rápida, horario habitual, plantillas,
 *   asignaturas, actividades y exportar a Calendario).
 */
import { store } from '../../core/store.js';
import { esc, pct } from '../../core/utils.js';
import {
  today, addDays, monthDates, addMonths, weekday, formatPeriod, formatDuration, fromISO, toMin, fromMin, periodKey,
} from '../../core/date.js';
import { icon } from '../components/icons.js';
import { taskRow, empty, barLine } from '../components/components.js';
import { renderTimeline, bindTimeline, scrollTimelineIntoView } from '../components/timeline.js';
import { openSheet, choose, toast } from '../components/overlay.js';
import { sessionsForDate, sessionInterval, subjectById, subjectColor, saveSession, kindOf } from '../../domain/study.js';
import { tasksForDate, occurrencesInRange, priorityColor, saveTask, isDone } from '../../domain/tasks.js';
import { shiftsForDate, shiftInterval, dayOff, minutesInRange, saveShift, habitualShift, SHIFT_TYPES } from '../../domain/shifts.js';
import { freeMinutes, dayConflicts } from '../../domain/planner.js';
import { goalsFor, progress } from '../../domain/goals.js';
import { taskToEvent, shiftToEvent, studyToEvent, shareICS, markExported } from '../../domain/ics.js';
import { openTaskForm } from '../forms/taskForm.js';
import { openShiftForm, openTemplates, openQuickSchedule, openHabitualForm } from '../forms/shiftForm.js';
import { openStudyForm } from '../forms/studyForm.js';
import { openGoalForm } from '../forms/goalForm.js';
import { kindUI } from '../blockKinds.js';
import { bump } from '../../domain/counters.js';
import { dayNav, gestureHint } from './study.js';

const hh = (m) => fromMin(Math.min(Math.max(0, m), 1439));

// ---------- Tarjetas del día ----------
function dayItems(date) {
  const items = [];
  for (const s of shiftsForDate(date)) {
    const i = shiftInterval(s);
    items.push({ id: s.id, kind: 'shift', start: i.start, end: i.end, maxEnd: 2880, title: `Trabajo · ${SHIFT_TYPES[s.type]?.label || ''}`, color: SHIFT_TYPES[s.type]?.color || 'var(--work)' });
  }
  for (const s of shiftsForDate(addDays(date, -1))) {
    const i = shiftInterval(s);
    if (i.end > 1440) items.push({ id: s.id, kind: 'shift', start: 0, end: i.end - 1440, locked: true, title: 'Trabajo (desde ayer)', color: SHIFT_TYPES[s.type]?.color || 'var(--work)' });
  }
  for (const s of sessionsForDate(date)) {
    const i = sessionInterval(s);
    const ui = kindUI(kindOf(s));
    const subj = subjectById(s.subjectId);
    const name = kindOf(s) === 'hobby' ? (subj?.name || ui.session) : `Estudio${subj ? ` · ${subj.name}` : ''}`;
    items.push({ id: s.id, kind: 'study', start: i.start, end: i.end, maxEnd: 1440, title: `${name}${s.topic ? ` · ${s.topic}` : ''}`, color: subj?.color || ui.defaultColor, done: s.done });
  }
  for (const t of tasksForDate(date)) {
    if (!t.startTime) continue;
    const start = toMin(t.startTime);
    let end = t.endTime ? toMin(t.endTime) : start + (Number(t.estimateMin) || 30);
    if (end <= start) end = Math.min(start + 30, 1440);
    items.push({ id: t.id, kind: 'task', start, end: Math.min(end, 1440), maxEnd: 1440, title: t.title, color: priorityColor(t), done: isDone(t.id, date) });
  }
  return items;
}

function dayView(date) {
  const t = today();
  const work = minutesInRange(date, date);
  const sessions = sessionsForDate(date);
  const studyMin = sessions.filter((s) => kindOf(s) === 'study').reduce((m, s) => m + (sessionInterval(s).end - sessionInterval(s).start), 0);
  const forYouMin = sessions.filter((s) => kindOf(s) === 'hobby').reduce((m, s) => m + (sessionInterval(s).end - sessionInterval(s).start), 0);
  const untimed = tasksForDate(date).filter((x) => !x.startTime);
  const weekGoals = goalsFor('week', periodKey('week', date)).filter((g) => !g.done);
  const off = dayOff(date);
  const conflicts = dayConflicts(date);
  const chip = (label, min, color) => (min ? `<span class="hero-chip" style="--c:${color}">${label} ${formatDuration(min)}</span>` : '');

  return `
    ${dayNav(date, 'day')}
    <div class="hero-chips" style="margin:2px 0 4px">
      ${off ? `<span class="hero-chip" style="--c:var(--violet)">${icon(off.kind === 'vacation' ? 'plane' : 'moon')} ${off.kind === 'vacation' ? 'Vacaciones' : 'Día libre'}</span>` : ''}
      ${chip('Trabajo', work, 'var(--work)')}${chip('Estudio', studyMin, 'var(--violet)')}${chip('Para ti', forYouMin, 'var(--teal)')}
      <span class="hero-chip" style="--c:var(--green)">Libre ${formatDuration(freeMinutes(date))}</span>
    </div>
    ${conflicts.length ? `<div class="notice" style="margin-top:8px">${icon('alert')}<div>Coincide con el trabajo: ${conflicts.map((c) => esc(c.task.title)).join(', ')}</div></div>` : ''}

    ${untimed.length || weekGoals.length ? `<div class="section-title" style="margin-top:14px"><span>Sin hora</span></div>
      <div class="stack">${untimed.map((x) => taskRow(x, date, { showPriority: true })).join('')}</div>
      ${weekGoals.length ? `<div class="goal-strip">${weekGoals.map((g) => `<button class="goal-chip" data-action="edit-goal" data-id="${g.id}">
        <span class="t">${icon('target')} ${esc(g.title)}</span>${barLine(progress(g), 'var(--green)', 'thin')}<small class="tnum">${pct(progress(g))}% · semana</small></button>`).join('')}</div>` : ''}` : ''}

    ${gestureHint}
    ${renderTimeline({ items: dayItems(date), showNow: date === t })}
  `;
}

// ---------- Mes ----------
function monthView(sel) {
  const days = monthDates(sel);
  const t = today();
  const cells = [...Array(weekday(days[0])).fill(null), ...days].map((d) => {
    if (!d) return '<div class="d out"></div>';
    const tasks = tasksForDate(d);
    const sessions = sessionsForDate(d);
    const shifts = shiftsForDate(d);
    const off = dayOff(d);
    return `<button class="d ${d === t ? 'today' : ''} ${d === sel ? 'sel' : ''}" data-action="open-day" data-d="${d}">
      ${fromISO(d).getDate()}
      <span class="dots">${tasks.slice(0, 3).map((x) => `<i style="--c:${priorityColor(x)}"></i>`).join('')}${sessions.slice(0, 2).map((s) => `<i class="sq" style="--c:${subjectColor(s.subjectId)}"></i>`).join('')}</span>
      ${shifts.length ? '<span class="work"></span>' : off ? '<span class="work off"></span>' : ''}
    </button>`;
  }).join('');
  const first = days[0];
  const last = days[days.length - 1];
  return `
    <div class="period-nav" style="margin-top:18px">
      <button class="icon-btn" data-action="month" data-d="-1" aria-label="Mes anterior">${icon('chevronL')}</button>
      <span class="lbl">${formatPeriod('month', sel.slice(0, 7))}</span>
      <button class="icon-btn" data-action="month" data-d="1" aria-label="Mes siguiente">${icon('chevronR')}</button>
    </div>
    <div class="cal">${['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((x) => `<div class="wd">${x}</div>`).join('')}${cells}</div>
    <div class="legend"><span><i style="--c:var(--p1)"></i>Tareas (color = prioridad)</span><span><i style="--c:var(--work)"></i>Trabajo</span><span><i style="--c:var(--violet);border-radius:2px"></i>Estudio y para ti</span><span><i style="--c:var(--violet);opacity:.6"></i>Libre / vacaciones</span></div>
    <div class="grid-3" style="margin-top:14px">
      <div class="card tight"><span class="label" style="color:var(--work)">Trabajo</span><div class="big tnum" style="font-size:18px">${formatDuration(minutesInRange(first, last))}</div></div>
      <div class="card tight"><span class="label">Tareas</span><div class="big tnum" style="font-size:18px">${occurrencesInRange(first, last).length}</div></div>
      <div class="card tight"><span class="label">Días libres</span><div class="big tnum" style="font-size:18px">${days.filter((d) => dayOff(d)).length}</div></div>
    </div>
    <p class="hint" style="margin:10px 4px">Toca un día para ver y planificar sus horas.</p>
  `;
}

// ---------- Añadir en un hueco (o desde el +) ----------
export function openAddMenu(date, minute = null) {
  const at = minute == null ? '' : ` a las ${fromMin(minute)}`;
  const options = [
    ['task', 'Tarea', 'list', 'var(--blue)'],
    ['shift', 'Turno', 'briefcase', 'var(--work)'],
    ['study', 'Estudio', 'book', 'var(--violet)'],
    ['hobby', 'Para ti', 'palette', 'var(--teal)'],
  ];
  openSheet({
    title: `Añadir${at}`,
    body: `<div class="quick-add" style="margin-top:0">${options.map(([k, l, ic, c]) => `<button data-add="${k}" style="--c:${c}">${icon(ic)}<span>${l}</span></button>`).join('')}</div>`,
    onMount(el, close) {
      el.querySelectorAll('[data-add]').forEach((b) => b.addEventListener('click', () => {
        close();
        const k = b.dataset.add;
        const start = minute == null ? null : hh(minute);
        setTimeout(() => {
          if (k === 'task') openTaskForm({ date, preset: start ? { date, startTime: start, endTime: hh(minute + 60) } : { date } });
          if (k === 'shift') {
            const p = start ? habitualShift(date, start) : null;
            openShiftForm({ date, preset: p ? { start: p.start, end: p.end, breakMin: p.breakMin, type: p.type } : {} });
          }
          if (k === 'study' || k === 'hobby') openStudyForm({ date, kind: k, preset: start ? { start, end: hh(Math.min(minute + 60, 1439)) } : {} });
        }, 250);
      }));
    },
  });
}

// ---------- Menú de gestión ----------
async function manageMenu(ctx) {
  const v = await choose('Gestionar', [
    { label: 'Semana de trabajo', value: 'week' },
    { label: 'Entrada rápida de turnos', value: 'quick' },
    { label: 'Mi horario habitual', value: 'habitual' },
    { label: 'Plantillas de turnos', value: 'templates' },
    { label: 'Mis asignaturas', value: 'subjects' },
    { label: 'Mis actividades para ti', value: 'activities' },
    { label: 'Exportar el mes a Calendario', value: 'export' },
  ]);
  const d = ctx.params.d || today();
  if (v === 'week') ctx.go('work', { w: d });
  if (v === 'quick') openQuickSchedule(d);
  if (v === 'habitual') openHabitualForm();
  if (v === 'templates') openTemplates();
  if (v === 'subjects') ctx.go('study', { v: 'subjects' });
  if (v === 'activities') ctx.go('hobbies', { v: 'subjects' });
  if (v === 'export') exportMonth(d);
}

async function exportMonth(ref) {
  const days = monthDates(ref);
  const from = days[0];
  const to = days[days.length - 1];
  const tasks = [...new Map(occurrencesInRange(from, to).map((o) => [o.task.id, o.task])).values()];
  const shifts = store.all('shifts').filter((s) => s.date >= from && s.date <= to);
  const sessions = store.all('studySessions').filter((s) => s.date >= from && s.date <= to);
  if (!tasks.length && !shifts.length && !sessions.length) { toast('No hay nada este mes'); return; }
  const events = [...tasks.map((x) => taskToEvent(x)), ...shifts.map(shiftToEvent), ...sessions.map((s) => studyToEvent(s, subjectById(s.subjectId)?.name))];
  const res = await shareICS(`rumbo-${from.slice(0, 7)}.ics`, events, 'Rumbo');
  if (res !== 'cancelled') {
    if (tasks.length) await markExported('tasks', tasks);
    if (shifts.length) await markExported('shifts', shifts);
    if (sessions.length) await markExported('studySessions', sessions);
  }
}

export const agenda = {
  id: 'agenda',
  header: (params) => `<div><h1>Agenda</h1><div class="sub">Tu día de un vistazo</div></div>
    <div class="row">
      <button class="icon-btn" data-action="add" aria-label="Añadir">${icon('plus')}</button>
      <button class="btn small" data-action="toggle-view">${icon('calendar')} ${params.v === 'month' ? 'Día' : 'Mes'}</button>
      <button class="icon-btn" data-action="manage" aria-label="Gestionar">${icon('more')}</button>
    </div>`,
  render(params) {
    const d = params.d || today();
    return params.v === 'month' ? monthView(d) : dayView(d);
  },
  mount(root, ctx) {
    if (ctx.params.v === 'month') return;
    const date = ctx.params.d || today();
    bindTimeline(root, {
      async onChange(id, kind, start, end) {
        bump('drags');
        if (kind === 'shift') {
          const s = store.get('shifts', id);
          if (s) await saveShift({ ...s, start: fromMin(start), end: fromMin(end) });
        } else if (kind === 'study') {
          const s = store.get('studySessions', id);
          if (s) await saveSession({ ...s, start: fromMin(start), end: fromMin(end) });
        } else if (kind === 'task') {
          const t = store.get('tasks', id);
          if (!t) return;
          await saveTask({ ...t, startTime: fromMin(start), endTime: fromMin(Math.min(end, 1439)), estimateMin: end - start });
          if (t.recurrence?.type === 'weekly') toast('Hora cambiada para todos los días en que se repite');
        }
      },
      onTap(id, kind) {
        if (kind === 'shift') { const s = store.get('shifts', id); if (s) openShiftForm({ shift: s }); }
        if (kind === 'study') { const s = store.get('studySessions', id); if (s) openStudyForm({ session: s }); }
        if (kind === 'task') { const t = store.get('tasks', id); if (t) openTaskForm({ task: t, date }); }
      },
      onEmptyTap(minute) { openAddMenu(date, minute); },
      onSwipe(dir) { ctx.go('agenda', { d: addDays(date, dir) }); },
    });
    if (ctx.fresh) {
      const items = dayItems(date).filter((x) => !x.locked).sort((a, b) => a.start - b.start);
      const now = new Date();
      scrollTimelineIntoView(root, items[0] ? items[0].start : date === today() ? now.getHours() * 60 : 8 * 60);
    }
  },
  actions: {
    'toggle-view'(el, e, ctx) { ctx.go('agenda', ctx.params.v === 'month' ? { d: ctx.params.d || today() } : { v: 'month', d: ctx.params.d || today() }); },
    day(el, e, ctx) { const n = Number(el.dataset.d); ctx.go('agenda', { d: n ? addDays(ctx.params.d || today(), n) : today() }); },
    month(el, e, ctx) { ctx.go('agenda', { v: 'month', d: addMonths(ctx.params.d || today(), Number(el.dataset.d)) }); },
    'open-day'(el, e, ctx) { ctx.go('agenda', { d: el.dataset.d }); },
    'edit-goal'(el) { openGoalForm({ goal: store.get('goals', el.dataset.id) }); },
    manage(el, e, ctx) { return manageMenu(ctx); },
    add(el, e, ctx) { openAddMenu(ctx.params.d || today()); },
  },
};
