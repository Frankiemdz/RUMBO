/** Agenda: calendario general con tareas y turnos, y detalle del día. */
import { esc } from '../../core/utils.js';
import { today, monthDates, addMonths, weekday, formatLong, formatPeriod, formatDuration, fromISO } from '../../core/date.js';
import { icon } from '../components/icons.js';
import { taskRow, shiftRow, empty, studyRow } from '../components/components.js';
import { sessionsForDate, subjectColor } from '../../domain/study.js';
import { tasksForDate, occurrencesInRange, priorityColor } from '../../domain/tasks.js';
import { shiftsForDate, dayOff, minutesInRange } from '../../domain/shifts.js';
import { freeSlots, dayConflicts } from '../../domain/planner.js';
import { taskToEvent, shareICS, markExported } from '../../domain/ics.js';
import { openTaskForm } from '../forms/taskForm.js';
import { toast } from '../components/overlay.js';

export const agenda = {
  id: 'agenda',
  header: () => '<div><h1>Agenda</h1><div class="sub">Tareas y trabajo en un vistazo</div></div>',
  render(params) {
    const sel = params.d || today();
    const days = monthDates(sel);
    const lead = weekday(days[0]);
    const t = today();
    const cells = [...Array(lead).fill(null), ...days].map((d) => {
      if (!d) return '<div class="d out"></div>';
      const tasks = tasksForDate(d);
      const shifts = shiftsForDate(d);
      const off = dayOff(d);
      return `<button class="d ${d === t ? 'today' : ''} ${d === sel ? 'sel' : ''}" data-action="pick" data-d="${d}">
        ${fromISO(d).getDate()}
        <span class="dots">${tasks.slice(0, 3).map((x) => `<i style="--c:${priorityColor(x)}"></i>`).join('')}${sessionsForDate(d).slice(0, 2).map((s) => `<i class="sq" style="--c:${subjectColor(s.subjectId)}"></i>`).join('')}</span>
        ${shifts.length ? '<span class="work"></span>' : off ? '<span class="work off"></span>' : ''}
      </button>`;
    }).join('');

    const shifts = shiftsForDate(sel);
    const off = dayOff(sel);
    const tasks = tasksForDate(sel);
    const slots = freeSlots(sel);
    const conflicts = dayConflicts(sel);
    const work = minutesInRange(sel, sel);

    return `
      <div class="period-nav">
        <button class="icon-btn" data-action="month" data-d="-1" aria-label="Mes anterior">${icon('chevronL')}</button>
        <span class="lbl">${formatPeriod('month', sel.slice(0, 7))}</span>
        <button class="icon-btn" data-action="month" data-d="1" aria-label="Mes siguiente">${icon('chevronR')}</button>
      </div>
      <div class="cal">${['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((x) => `<div class="wd">${x}</div>`).join('')}${cells}</div>
      <div class="legend"><span><i style="--c:var(--p1)"></i>Tareas (color = prioridad)</span><span><i style="--c:var(--work)"></i>Trabajo</span><span><i style="--c:var(--violet);border-radius:2px"></i>Estudio y para ti</span><span><i style="--c:var(--violet)"></i>Libre / vacaciones</span></div>

      <div class="section-title"><span>${esc(formatLong(sel))}</span>${sel !== t ? '<button data-action="pick" data-d="' + t + '">Hoy</button>' : ''}</div>
      <div class="grid-2">
        <div class="card tight"><span class="label">Trabajo</span><div class="big tnum" style="font-size:20px">${work ? formatDuration(work) : '—'}</div></div>
        <div class="card tight"><span class="label">Tiempo libre</span><div class="big tnum" style="font-size:20px">${formatDuration(slots.reduce((m, s) => m + s.minutes, 0))}</div></div>
      </div>
      ${conflicts.length ? `<div class="notice" style="margin-top:10px">${icon('alert')}<div>Coincide con el trabajo: ${conflicts.map((c) => esc(c.task.title)).join(', ')}</div></div>` : ''}
      <div class="stack" style="margin-top:10px">
        ${off ? `<div class="shift-row" style="--c:var(--violet)"><div class="ico">${icon(off.kind === 'vacation' ? 'plane' : 'moon')}</div><div class="t">${off.kind === 'vacation' ? 'Vacaciones' : 'Día libre'}</div></div>` : ''}
        ${shifts.map((s) => shiftRow(s)).join('')}
        ${sessionsForDate(sel).map(studyRow).join('')}
        ${tasks.map((x) => taskRow(x, sel, { showPriority: true })).join('')}
        ${!tasks.length && !shifts.length && !off && !sessionsForDate(sel).length ? empty('calendar', 'Día libre de planes') : ''}
      </div>
      ${slots.length ? `<div class="section-title"><span>Huecos libres</span></div>
        <div class="chips">${slots.map((s) => `<button class="chip" data-action="slot" data-d="${sel}" data-start="${s.start}">${s.label} · ${formatDuration(s.minutes)}</button>`).join('')}</div>
        <div class="hint" style="margin-top:6px">Pulsa un hueco para planificar algo en él.</div>` : ''}
      <button class="btn block" style="margin-top:18px" data-action="export-month">${icon('calendar')} Exportar actividades del mes a Calendario</button>
    `;
  },
  actions: {
    pick(el, e, ctx) { ctx.go('agenda', { d: el.dataset.d }); },
    month(el, e, ctx) { ctx.go('agenda', { d: addMonths(ctx.params.d || today(), Number(el.dataset.d)) }); },
    slot(el) {
      const s = Number(el.dataset.start);
      const hh = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
      openTaskForm({ date: el.dataset.d, preset: { date: el.dataset.d, startTime: hh(s), endTime: hh(s + 60) } });
    },
    async 'export-month'(el, e, ctx) {
      const days = monthDates(ctx.params.d || today());
      const occ = occurrencesInRange(days[0], days[days.length - 1]);
      // Una entrada por tarea (las repetidas se exportan con su regla de repetición)
      const unique = [...new Map(occ.map((o) => [o.task.id, o.task])).values()];
      if (!unique.length) { toast('No hay actividades este mes'); return; }
      const res = await shareICS(`rumbo-${days[0].slice(0, 7)}.ics`, unique.map((x) => taskToEvent(x)), 'Rumbo');
      if (res !== 'cancelled') await markExported('tasks', unique);
    },
  },
};
