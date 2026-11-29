/**
 * Apartados «Estudio» y «Hobbies»: planificar bloques de tiempo arrastrándolos en la línea de tiempo.
 * Las dos vistas salen de la misma fábrica (makeBlocksView) con textos distintos (ui/blockKinds.js).
 */
import { store } from '../../core/store.js';
import { esc, pct } from '../../core/utils.js';
import { today, addDays, formatLong, formatShort, fromMin, toMin, formatDuration, weekDates, startOfWeek, DAY_NAMES } from '../../core/date.js';
import { icon } from '../components/icons.js';
import { segmented, barLine, empty, studyRow } from '../components/components.js';
import { renderTimeline, bindTimeline, scrollTimelineIntoView } from '../components/timeline.js';
import { toast } from '../components/overlay.js';
import {
  subjects, subjectById, sessionsForDate, sessionInterval, newSession, saveSession, deleteSession, weekSummary, sessionsInRange, copyStudyWeek, kindOf,
} from '../../domain/study.js';
import { kindUI } from '../blockKinds.js';
import { shiftsForDate, shiftInterval, SHIFT_TYPES } from '../../domain/shifts.js';
import { tasksForDate, priorityColor } from '../../domain/tasks.js';
import { freeMinutes } from '../../domain/planner.js';
import { openStudyForm, openSubjectForm, exportStudy } from '../forms/studyForm.js';

// Estado de la paleta «Colocar rápido», separado por tipo
const picker = { study: { subject: null, minutes: 60 }, hobby: { subject: null, minutes: 60 } };

/** Bloques de contexto (trabajo y actividades con hora) que se muestran atenuados */
export function contextBlocks(date, { includeShifts = true, includeStudy = false, excludeKind = null } = {}) {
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
    for (const s of sessionsForDate(date).filter((x) => kindOf(x) !== excludeKind)) {
      const i = sessionInterval(s);
      const ui = kindUI(kindOf(s));
      out.push({ id: s.id, kind: 'study', start: i.start, end: i.end, title: subjectById(s.subjectId)?.name || ui.session, color: subjectById(s.subjectId)?.color || ui.defaultColor });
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

function dayView(kind, date) {
  const ui = kindUI(kind);
  const st = picker[kind];
  const list = subjects(kind);
  const sessions = sessionsForDate(date, kind);
  const items = sessions.map((s) => {
    const i = sessionInterval(s);
    const subj = subjectById(s.subjectId);
    return { id: s.id, kind: 'study', start: i.start, end: i.end, maxEnd: 1440, title: `${subj?.name || ui.session}${s.topic ? ` · ${s.topic}` : ''}`, color: subj?.color || ui.defaultColor, done: s.done };
  });
  const planned = sessions.reduce((m, s) => m + (sessionInterval(s).end - sessionInterval(s).start), 0);
  const selected = st.subject && subjectById(st.subject) ? st.subject : null;
  return `
    ${dayNav(date, 'day')}
    <div class="grid-2">
      <div class="card tight"><span class="label">${ui.planned}</span><div class="big tnum" style="font-size:20px">${planned ? formatDuration(planned) : '—'}</div></div>
      <div class="card tight"><span class="label">Tiempo libre</span><div class="big tnum" style="font-size:20px">${formatDuration(freeMinutes(date))}</div></div>
    </div>
    <div class="section-title" style="margin-top:16px"><span>Colocar rápido</span><button data-action="subjects">${ui.groups}</button></div>
    ${list.length ? `<div class="palette">${list.map((s) => `<button class="chip ${selected === s.id ? 'on' : ''}" style="--c:${s.color}" data-action="pick-subject" data-id="${s.id}"><i class="dot"></i>${esc(s.name)}</button>`).join('')}</div>
      <div class="palette" style="align-items:center"><span class="hint" style="flex:none">Duración:</span>${[30, 45, 60, 90, 120].map((m) => `<button class="chip ${st.minutes === m ? 'on' : ''}" data-action="duration" data-m="${m}" style="padding:4px 10px;font-size:13px">${formatDuration(m)}</button>`).join('')}</div>
      <div class="hint" style="margin-top:6px">${selected ? `Toca un hueco para colocar ${esc(subjectById(selected)?.name)}.` : `Elige ${kind === 'hobby' ? 'una actividad' : 'una asignatura'} y toca un hueco de la línea de tiempo.`}</div>`
      : `<button class="btn block" data-action="new-subject">${icon('plus')} ${ui.addGroups}</button>`}
    ${sessions.length ? `<div class="stack" style="margin-top:12px">${sessions.map(studyRow).join('')}</div>` : ''}
    ${gestureHint}
    ${renderTimeline({ items, context: contextBlocks(date, { includeStudy: true, excludeKind: kind }), showNow: date === today() })}
  `;
}

function weekView(kind, ref) {
  const ui = kindUI(kind);
  const monday = startOfWeek(ref);
  const sum = weekSummary(monday, kind);
  const list = subjects(kind);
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
      <div class="card tight"><span class="label">${ui.hoursDone}</span><div class="big tnum" style="font-size:22px">${formatDuration(sum.done)}</div></div>
      <div class="card tight"><span class="label">Planificadas</span><div class="big tnum" style="font-size:22px">${formatDuration(sum.planned)}</div>
        <div style="margin-top:6px">${barLine(sum.planned ? sum.done / sum.planned : 0, ui.defaultColor, 'thin')}</div></div>
    </div>
    ${list.length ? `<div class="section-title"><span>Por ${kind === 'hobby' ? 'actividad' : 'asignatura'}</span></div><div class="card stack">${rows}</div>` : ''}
    <div class="chips" style="margin-top:12px">
      <button class="chip" data-action="copy-week">${icon('copy')} Copiar a la semana siguiente</button>
      <button class="chip" data-action="export-week">${icon('calendar')} Exportar semana</button>
    </div>
    ${days.map((d, i) => {
      const ss = sessionsForDate(d, kind);
      return `<div class="section-title"><span>${DAY_NAMES[i]} ${Number(d.slice(8))}</span><button data-action="open-day" data-d="${d}">Planificar</button></div>
        ${ss.length ? `<div class="stack">${ss.map(studyRow).join('')}</div>` : '<div class="hint" style="margin:0 4px">Nada planificado</div>'}`;
    }).join('')}
  `;
}

function subjectsView(kind) {
  const ui = kindUI(kind);
  const list = subjects(kind);
  return `<div class="section-title"><span>${ui.groups}</span><button data-action="new-subject">+ Nuevo</button></div>
    ${list.length ? `<div class="list">${list.map((s) => `<button class="list-row button" style="--c:${s.color}" data-action="edit-subject" data-id="${s.id}">
      <div class="ico">${icon(ui.icon)}</div><div class="grow"><b>${esc(s.name)}</b><div class="hint">${s.weeklyTargetMin ? `Objetivo: ${formatDuration(s.weeklyTargetMin)} por semana` : 'Sin objetivo semanal'}</div></div>${icon('chevronR', 'chev')}</button>`).join('')}</div>`
      : `<div class="card">${empty(ui.icon, `Sin ${ui.groupsLower}`, ui.emptyGroups)}</div>`}`;
}

/** Crea la vista de un tipo de bloque ('study' o 'hobby') */
export function makeBlocksView(kind) {
  const ui = kindUI(kind);
  const route = ui.route;
  return {
    id: route,
    back: 'agenda',
    header: () => `<div class="row"><button class="icon-btn" data-nav="agenda" aria-label="Volver a la agenda">${icon('chevronL')}</button><div><h1>${ui.title}</h1><div class="sub">${ui.sub}</div></div></div>`,
    render(params) {
      // La vista de día ahora está en la Agenda unificada; aquí quedan la semana y la lista
      const v = params.v === 'week' ? 'week' : 'subjects';
      const date = params.d || today();
      const body = v === 'day' ? dayView(kind, date) : v === 'week' ? weekView(kind, date) : subjectsView(kind);
      return `${segmented([['subjects', ui.groups], ['week', 'Semana']], v, 'view')}${body}`;
    },
    mount(root, ctx) {
      if (ctx.params.v !== 'day') return;
      const date = ctx.params.d || today();
      const st = picker[kind];
      bindTimeline(root, {
        async onChange(id, _kind, start, end) {
          const s = store.get('studySessions', id);
          if (s) await saveSession({ ...s, start: fromMin(start), end: fromMin(end) });
        },
        onTap(id) { const s = store.get('studySessions', id); if (s) openStudyForm({ session: s }); },
        async onEmptyTap(minute) {
          const end = Math.min(1440, minute + st.minutes);
          const subject = st.subject && subjectById(st.subject) ? st.subject : null;
          if (!subject) { openStudyForm({ date, kind, preset: { start: fromMin(minute), end: fromMin(end) } }); return; }
          const s = await saveSession(newSession({ kind, date, subjectId: subject, start: fromMin(minute), end: fromMin(end) }));
          toast(`${subjectById(subject)?.name || ui.session} ${fromMin(minute)}–${fromMin(end)}`, { action: 'Deshacer', onAction: () => deleteSession(s.id) });
        },
        onSwipe(dir) { ctx.go(route, { v: 'day', d: addDays(date, dir) }); },
      });
      // Al entrar en un día, situar la vista en el primer bloque (o en la hora actual / 8:00)
      if (ctx.fresh) {
        const first = sessionsForDate(date, kind)[0];
        const now = new Date();
        scrollTimelineIntoView(root, first ? toMin(first.start) : date === today() ? now.getHours() * 60 : 8 * 60);
      }
    },
    actions: {
      view(el, e, ctx) { ctx.go(route, { v: el.dataset.value, d: ctx.params.d || today() }); },
      day(el, e, ctx) { const d = Number(el.dataset.d); ctx.go(route, { v: 'day', d: d ? addDays(ctx.params.d || today(), d) : today() }); },
      wk(el, e, ctx) { const d = Number(el.dataset.d); ctx.go(route, { v: 'week', d: d ? addDays(startOfWeek(ctx.params.d || today()), 7 * d) : today() }); },
      'open-day'(el, e, ctx) { ctx.go('agenda', { d: el.dataset.d }); },
      'pick-subject'(el, e, ctx) { picker[kind].subject = picker[kind].subject === el.dataset.id ? null : el.dataset.id; ctx.refresh(); },
      duration(el, e, ctx) { picker[kind].minutes = Number(el.dataset.m); ctx.refresh(); },
      subjects(el, e, ctx) { ctx.go(route, { v: 'subjects' }); },
      'new-subject'() { openSubjectForm(null, kind); },
      'edit-subject'(el) { openSubjectForm(store.get('subjects', el.dataset.id)); },
      async 'copy-week'(el, e, ctx) {
        const from = startOfWeek(ctx.params.d || today());
        const n = await copyStudyWeek(from, addDays(from, 7), kind);
        toast(n ? `${n} bloque(s) copiados a la semana siguiente` : 'Esta semana no tiene nada planificado');
      },
      'export-week'(el, e, ctx) {
        const m = startOfWeek(ctx.params.d || today());
        exportStudy(sessionsInRange(m, addDays(m, 6), kind), `${ui.file}-${m}.ics`);
      },
    },
  };
}

export const study = makeBlocksView('study');
export const hobbies = makeBlocksView('hobby');
