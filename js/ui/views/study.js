/** Apartado «Estudio»: planificar sesiones arrastrándolas en la línea de tiempo. */
import { store } from '../../core/store.js';
import { esc, pct } from '../../core/utils.js';
import { today, addDays, formatLong, formatShort, fromMin, toMin, formatDuration, weekDates, startOfWeek, DAY_NAMES } from '../../core/date.js';
import { icon } from '../components/icons.js';
import { segmented, barLine, empty, studyRow } from '../components/components.js';
import { renderTimeline, bindTimeline, scrollTimelineIntoView } from '../components/timeline.js';
import { toast } from '../components/overlay.js';
import {
  subjects, subjectById, sessionsForDate, sessionInterval, newSession, saveSession, deleteSession, weekSummary, sessionsInRange, copyStudyWeek,
} from '../../domain/study.js';
import { shiftsForDate, shiftInterval, SHIFT_TYPES } from '../../domain/shifts.js';
import { tasksForDate, priorityColor } from '../../domain/tasks.js';
import { freeMinutes } from '../../domain/planner.js';
import { openStudyForm, openSubjectForm, exportStudy } from '../forms/studyForm.js';

let selectedSubject = null;  // asignatura elegida en la paleta para colocar rápido
let defaultMinutes = 60;     // duración al colocar tocando un hueco

/** Bloques de contexto (trabajo y actividades con hora) que se muestran atenuados */
export function contextBlocks(date, { includeShifts = true, includeStudy = false } = {}) {
  const out = [];
  if (includeShifts) {
    for (const s of shiftsForDate(date)) {
      const i = shiftInterval(s);
      out.push({ id: s.id, kind: 'shift', start: i.start, end: i.end, title: 'Trabajo', color: SHIFT_TYPES[s.type]?.color || '#F5A524' });
    }
    for (const s of shiftsForDate(addDays(date, -1))) {
      const i = shiftInterval(s);
      if (i.end > 1440) out.push({ id: s.id, kind: 'shift', start: 0, end: i.end - 1440, title: 'Trabajo', color: SHIFT_TYPES[s.type]?.color || '#F5A524' });
    }
  }
  if (includeStudy) {
    for (const s of sessionsForDate(date)) {
      const i = sessionInterval(s);
      out.push({ id: s.id, kind: 'study', start: i.start, end: i.end, title: subjectById(s.subjectId)?.name || 'Estudio', color: subjectById(s.subjectId)?.color || '#9B7BFF' });
    }
  }
  for (const t of tasksForDate(date)) {
    if (!t.startTime) continue;
    const start = toMin(t.startTime);
    let end = t.endTime ? toMin(t.endTime) : start + 30;
    if (end <= start) end += 1440;
    out.push({ id: t.id, kind: 'task', start, end, title: t.title, color: priorityColor(t) });
  }
  return out;
}

export function dayNav(date, action) {
  return `<div class="period-nav day-nav">
    <button class="icon-btn" data-action="${action}" data-d="-1" aria-label="Día anterior">${icon('chevronL')}</button>
    <div style="text-align:center"><div class="lbl">${esc(formatLong(date))}</div>
      ${date !== today() ? `<button class="hint" data-action="${action}" data-d="0" style="color:var(--blue)">Ir a hoy</button>` : '<span class="hint">Hoy</span>'}</div>
    <button class="icon-btn" data-action="${action}" data-d="1" aria-label="Día siguiente">${icon('chevronR')}</button>
  </div>`;
}

export const gestureHint = `<div class="gesture-hint">${icon('info')}<div>Mantén pulsado un bloque para moverlo · arrastra sus bordes para alargarlo o acortarlo · toca un hueco para crear · desliza para cambiar de día.</div></div>`;

function dayView(date) {
  const list = subjects();
  const sessions = sessionsForDate(date);
  const items = sessions.map((s) => {
    const i = sessionInterval(s);
    const subj = subjectById(s.subjectId);
    return { id: s.id, kind: 'study', start: i.start, end: i.end, maxEnd: 1440, title: `${subj?.name || 'Estudio'}${s.topic ? ` · ${s.topic}` : ''}`, color: subj?.color || '#9B7BFF', done: s.done };
  });
  const planned = sessions.reduce((m, s) => m + (sessionInterval(s).end - sessionInterval(s).start), 0);
  return `
    ${dayNav(date, 'day')}
    <div class="grid-2">
      <div class="card tight"><span class="label">Estudio planificado</span><div class="big tnum" style="font-size:20px">${planned ? formatDuration(planned) : '—'}</div></div>
      <div class="card tight"><span class="label">Tiempo libre</span><div class="big tnum" style="font-size:20px">${formatDuration(freeMinutes(date))}</div></div>
    </div>
    <div class="section-title" style="margin-top:16px"><span>Colocar rápido</span><button data-action="subjects">Asignaturas</button></div>
    ${list.length ? `<div class="palette">${list.map((s) => `<button class="chip ${selectedSubject === s.id ? 'on' : ''}" style="--c:${s.color}" data-action="pick-subject" data-id="${s.id}"><i class="dot"></i>${esc(s.name)}</button>`).join('')}</div>
      <div class="palette" style="align-items:center"><span class="hint" style="flex:none">Duración:</span>${[30, 45, 60, 90, 120].map((m) => `<button class="chip ${defaultMinutes === m ? 'on' : ''}" data-action="duration" data-m="${m}" style="padding:4px 10px;font-size:13px">${formatDuration(m)}</button>`).join('')}</div>
      <div class="hint" style="margin-top:6px">${selectedSubject ? `Toca un hueco para colocar ${esc(subjectById(selectedSubject)?.name)}.` : 'Elige una asignatura y toca un hueco de la línea de tiempo.'}</div>`
      : `<button class="btn block" data-action="new-subject">${icon('plus')} Añade tus asignaturas</button>`}
    ${sessions.length ? `<div class="stack" style="margin-top:12px">${sessions.map(studyRow).join('')}</div>` : ''}
    ${gestureHint}
    ${renderTimeline({ items, context: contextBlocks(date), showNow: date === today() })}
  `;
}

function weekView(ref) {
  const monday = startOfWeek(ref);
  const sum = weekSummary(monday);
  const list = subjects();
  const days = weekDates(monday);
  const rows = list.map((s) => {
    const r = sum.bySubject.get(s.id) || { planned: 0, done: 0 };
    const target = s.weeklyTargetMin || 0;
    return `<div class="stack" style="gap:6px">
      <div class="row between"><b style="color:${s.color}">${esc(s.name)}</b><span class="hint tnum">${formatDuration(r.done)} hechas · ${formatDuration(r.planned)} planificadas${target ? ` · objetivo ${formatDuration(target)}` : ''}</span></div>
      ${barLine(target ? r.done / target : (r.planned ? r.done / r.planned : 0), s.color, 'thin')}</div>`;
  }).join('');
  return `
    <div class="period-nav">
      <button class="icon-btn" data-action="wk" data-d="-1">${icon('chevronL')}</button>
      <div style="text-align:center"><div class="lbl">Semana del ${formatShort(monday)}</div>${monday !== startOfWeek(today()) ? '<button class="hint" data-action="wk" data-d="0" style="color:var(--blue)">Ir a esta semana</button>' : ''}</div>
      <button class="icon-btn" data-action="wk" data-d="1">${icon('chevronR')}</button>
    </div>
    <div class="grid-2">
      <div class="card tight"><span class="label">Horas estudiadas</span><div class="big tnum" style="font-size:22px">${formatDuration(sum.done)}</div></div>
      <div class="card tight"><span class="label">Planificadas</span><div class="big tnum" style="font-size:22px">${formatDuration(sum.planned)}</div>
        <div style="margin-top:6px">${barLine(sum.planned ? sum.done / sum.planned : 0, 'var(--violet)', 'thin')}</div></div>
    </div>
    ${list.length ? `<div class="section-title"><span>Por asignatura</span></div><div class="card stack">${rows}</div>` : ''}
    <div class="chips" style="margin-top:12px">
      <button class="chip" data-action="copy-week">${icon('copy')} Copiar a la semana siguiente</button>
      <button class="chip" data-action="export-week">${icon('calendar')} Exportar semana</button>
    </div>
    ${days.map((d, i) => {
      const ss = sessionsForDate(d);
      return `<div class="section-title"><span>${DAY_NAMES[i]} ${Number(d.slice(8))}</span><button data-action="open-day" data-d="${d}">Planificar</button></div>
        ${ss.length ? `<div class="stack">${ss.map(studyRow).join('')}</div>` : '<div class="hint" style="margin:0 4px">Sin sesiones</div>'}`;
    }).join('')}
  `;
}

function subjectsView() {
  const list = subjects();
  return `<div class="section-title"><span>Mis asignaturas</span><button data-action="new-subject">+ Nueva</button></div>
    ${list.length ? `<div class="list">${list.map((s) => `<button class="list-row button" style="--c:${s.color}" data-action="edit-subject" data-id="${s.id}">
      <div class="ico">${icon('book')}</div><div class="grow"><b>${esc(s.name)}</b><div class="hint">${s.weeklyTargetMin ? `Objetivo: ${formatDuration(s.weeklyTargetMin)} por semana` : 'Sin objetivo semanal'}</div></div>${icon('chevronR', 'chev')}</button>`).join('')}</div>`
      : `<div class="card">${empty('book', 'Sin asignaturas', 'Añade las asignaturas o temas que estudias para colocarlos rápido en tu día.')}</div>`}`;
}

export const study = {
  id: 'study',
  header: () => '<div><h1>Estudio</h1><div class="sub">Planifica tus sesiones</div></div>',
  render(params) {
    const v = params.v || 'day';
    const date = params.d || today();
    const body = v === 'day' ? dayView(date) : v === 'week' ? weekView(date) : subjectsView();
    return `${segmented([['day', 'Día'], ['week', 'Semana'], ['subjects', 'Asignaturas']], v, 'view')}${body}`;
  },
  mount(root, ctx) {
    if ((ctx.params.v || 'day') !== 'day') return;
    const date = ctx.params.d || today();
    bindTimeline(root, {
      async onChange(id, kind, start, end) {
        const s = store.get('studySessions', id);
        if (s) await saveSession({ ...s, start: fromMin(start), end: fromMin(end) });
      },
      onTap(id) { const s = store.get('studySessions', id); if (s) openStudyForm({ session: s }); },
      async onEmptyTap(minute) {
        const end = Math.min(1440, minute + defaultMinutes);
        if (!selectedSubject) { openStudyForm({ date, preset: { start: fromMin(minute), end: fromMin(end) } }); return; }
        const s = await saveSession(newSession({ date, subjectId: selectedSubject, start: fromMin(minute), end: fromMin(end) }));
        toast(`${subjectById(selectedSubject)?.name || 'Sesión'} ${fromMin(minute)}–${fromMin(end)}`, { action: 'Deshacer', onAction: () => deleteSession(s.id) });
      },
      onSwipe(dir) { ctx.go('study', { v: 'day', d: addDays(date, dir) }); },
    });
    // Al entrar en un día, situar la vista en la primera sesión (o en la hora actual / 8:00)
    if (ctx.fresh) {
      const first = sessionsForDate(date)[0];
      const now = new Date();
      scrollTimelineIntoView(root, first ? toMin(first.start) : date === today() ? now.getHours() * 60 : 8 * 60);
    }
  },
  actions: {
    view(el, e, ctx) { ctx.go('study', { v: el.dataset.value, d: ctx.params.d || today() }); },
    day(el, e, ctx) { const d = Number(el.dataset.d); ctx.go('study', { v: 'day', d: d ? addDays(ctx.params.d || today(), d) : today() }); },
    wk(el, e, ctx) { const d = Number(el.dataset.d); ctx.go('study', { v: 'week', d: d ? addDays(startOfWeek(ctx.params.d || today()), 7 * d) : today() }); },
    'open-day'(el, e, ctx) { ctx.go('study', { v: 'day', d: el.dataset.d }); },
    'pick-subject'(el, e, ctx) { selectedSubject = selectedSubject === el.dataset.id ? null : el.dataset.id; ctx.refresh(); },
    duration(el, e, ctx) { defaultMinutes = Number(el.dataset.m); ctx.refresh(); },
    subjects(el, e, ctx) { ctx.go('study', { v: 'subjects' }); },
    'new-subject'() { openSubjectForm(); },
    'edit-subject'(el) { openSubjectForm(store.get('subjects', el.dataset.id)); },
    async 'copy-week'(el, e, ctx) {
      const from = startOfWeek(ctx.params.d || today());
      const n = await copyStudyWeek(from, addDays(from, 7));
      toast(n ? `${n} sesión(es) copiadas a la semana siguiente` : 'Esta semana no tiene sesiones');
    },
    'export-week'(el, e, ctx) {
      const m = startOfWeek(ctx.params.d || today());
      exportStudy(sessionsInRange(m, addDays(m, 6)), `estudio-${m}.ics`);
    },
  },
};
