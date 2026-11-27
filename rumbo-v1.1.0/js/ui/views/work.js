/** Módulo «Mi trabajo»: semana de turnos, horas, acciones rápidas y selección múltiple. */
import { store } from '../../core/store.js';
import { esc } from '../../core/utils.js';
import { today, addDays, weekDates, startOfWeek, DAY_NAMES, fromISO, formatDuration, formatLong, monthDates, formatShort } from '../../core/date.js';
import { icon } from '../components/icons.js';
import { barLine, segmented } from '../components/components.js';
import { renderTimeline, bindTimeline, scrollTimelineIntoView } from '../components/timeline.js';
import { contextBlocks, dayNav, gestureHint } from './study.js';
import { freeMinutes } from '../../domain/planner.js';
import { fromMin, toMin } from '../../core/date.js';
import { SHIFT_TYPES, shiftsForDate, dayOff, minutesInRange, copyWeek, assignToDates, setDaysOff, clearDates, templates, previousWeeksWithShifts, isOvernight, shiftInterval, saveShift, newShift, deleteShift, inferType, shiftMinutes } from '../../domain/shifts.js';
import { openShiftForm, openTemplates, openQuickSchedule, exportShifts } from '../forms/shiftForm.js';
import { choose, confirmAction, toast } from '../components/overlay.js';
import { dayConflicts } from '../../domain/planner.js';

const selection = new Set();
let selecting = false;
let selectedTemplate = null; // plantilla elegida para colocar tocando un hueco

/** Duración por defecto al crear tocando un hueco: la del último turno guardado, o 8 h */
function lastShiftMinutes() {
  const last = store.all('shifts').sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
  return last ? shiftMinutes(last) + (Number(last.breakMin) || 0) : 480;
}

function dayView(date) {
  const items = shiftsForDate(date).map((s) => {
    const i = shiftInterval(s);
    return { id: s.id, kind: 'shift', start: i.start, end: i.end, maxEnd: 2880, title: `Trabajo · ${SHIFT_TYPES[s.type]?.label || ''}`, color: SHIFT_TYPES[s.type]?.color || '#F5A524' };
  });
  for (const s of shiftsForDate(addDays(date, -1))) {
    const i = shiftInterval(s);
    if (i.end > 1440) items.push({ id: s.id, kind: 'shift', start: 0, end: i.end - 1440, locked: true, title: 'Trabajo (desde ayer)', color: SHIFT_TYPES[s.type]?.color || '#F5A524' });
  }
  const off = dayOff(date);
  const tpls = templates();
  return `
    ${dayNav(date, 'dnav')}
    <div class="grid-2">
      <div class="card tight"><span class="label">Trabajo</span><div class="big tnum" style="font-size:20px">${minutesInRange(date, date) ? formatDuration(minutesInRange(date, date)) : off ? (off.kind === 'vacation' ? 'Vacaciones' : 'Libre') : '—'}</div></div>
      <div class="card tight"><span class="label">Tiempo libre</span><div class="big tnum" style="font-size:20px">${formatDuration(freeMinutes(date))}</div></div>
    </div>
    ${tpls.length ? `<div class="section-title" style="margin-top:16px"><span>Colocar rápido</span><button data-action="templates">Plantillas</button></div>
      <div class="palette">${tpls.map((t) => `<button class="chip ${selectedTemplate === t.id ? 'on' : ''}" style="--c:${SHIFT_TYPES[t.type]?.color}" data-action="pick-tpl" data-id="${t.id}"><i class="dot"></i>${esc(t.name)} · ${formatDuration(shiftMinutes(t) + (t.breakMin || 0))}</button>`).join('')}</div>
      <div class="hint">${selectedTemplate ? 'Toca la hora de entrada en la línea de tiempo.' : 'Sin plantilla elegida, al tocar un hueco se crea un turno con la duración del último.'}</div>` : ''}
    ${gestureHint}
    ${renderTimeline({ items, context: contextBlocks(date, { includeShifts: false, includeStudy: true }), showNow: date === today() })}
  `;
}

export const work = {
  id: 'work',
  header: () => `<div><h1>Mi trabajo</h1><div class="sub">Turnos y horas</div></div>
    <button class="icon-btn" data-action="select-mode" aria-label="Seleccionar días">${icon('list')}</button>`,
  render(params) {
    const seg = segmented([['week', 'Semana'], ['day', 'Día']], params.v === 'day' ? 'day' : 'week', 'mode');
    if (params.v === 'day') return seg + dayView(params.d || today());
    return seg + this.weekView(params);
  },
  mount(root, ctx) {
    if (ctx.params.v !== 'day') return;
    const date = ctx.params.d || today();
    bindTimeline(root, {
      async onChange(id, kind, start, end) {
        const s = store.get('shifts', id);
        if (s) await saveShift({ ...s, start: fromMin(start), end: fromMin(end) });
      },
      onTap(id) { const s = store.get('shifts', id); if (s) openShiftForm({ shift: s }); },
      async onEmptyTap(minute) {
        const tpl = selectedTemplate ? store.get('shiftTemplates', selectedTemplate) : null;
        const dur = tpl ? shiftMinutes(tpl) + (Number(tpl.breakMin) || 0) : lastShiftMinutes();
        const start = fromMin(minute);
        const end = fromMin(minute + dur);
        const s = await saveShift(newShift({ date, start, end, breakMin: tpl?.breakMin || 0, type: tpl?.type || inferType(start, end) }));
        toast(`Turno ${start}–${end}`, { action: 'Deshacer', onAction: () => deleteShift(s.id) });
      },
      onSwipe(dir) { ctx.go('work', { v: 'day', d: addDays(date, dir) }); },
    });
    if (ctx.fresh) {
      const first = shiftsForDate(date)[0];
      scrollTimelineIntoView(root, first ? toMin(first.start) : 8 * 60);
    }
  },
  weekView(params) {
    const ref = params.w || today();
    const monday = startOfWeek(ref);
    const days = weekDates(monday);
    const t = today();
    const weekMin = minutesInRange(days[0], days[6]);
    const md = monthDates(ref);
    const monthMin = minutesInRange(md[0], md[md.length - 1]);
    const target = (Number(store.settings.workHoursTarget) || 40) * 60;

    const rows = days.map((d, i) => {
      const shifts = shiftsForDate(d);
      const off = dayOff(d);
      const conflicts = dayConflicts(d);
      const slots = shifts.map((s) => `<div class="slot" style="--c:${SHIFT_TYPES[s.type]?.color}"><span class="bar"></span>
          <span class="tnum">${s.start}–${s.end}${isOvernight(s) ? '<small class="faint"> +1</small>' : ''}</span>
          <span class="tag" style="--c:${SHIFT_TYPES[s.type]?.color}">${SHIFT_TYPES[s.type]?.label}</span></div>`).join('');
      const label = off ? `<div class="slot free">${icon(off.kind === 'vacation' ? 'plane' : 'moon', '')}${off.kind === 'vacation' ? 'Vacaciones' : 'Libre'}</div>` : '<div class="free">Sin turno</div>';
      return `<div class="work-day ${d === t ? 'today' : ''} ${selection.has(d) ? 'selected' : ''}" data-action="day" data-d="${d}">
        ${selecting ? `<span class="sel-box">${selection.has(d) ? icon('check') : ''}</span>` : ''}
        <div class="date"><small>${DAY_NAMES[i].slice(0, 3)}</small><b>${fromISO(d).getDate()}</b></div>
        <div class="slots">${slots || label}
          ${shifts.some((s) => s.notes) ? `<div class="hint">${esc(shifts.map((s) => s.notes).filter(Boolean).join(' · '))}</div>` : ''}
          ${conflicts.length ? `<div class="hint" style="color:#FFC56B">⚠ Coincide con: ${conflicts.map((c) => esc(c.task.title)).join(', ')}</div>` : ''}</div>
        <div class="faint tnum" style="font-size:13px">${shifts.length ? formatDuration(minutesInRange(d, d)) : ''}</div>
      </div>`;
    }).join('');

    return `
      <div class="period-nav">
        <button class="icon-btn" data-action="week" data-d="-1" aria-label="Semana anterior">${icon('chevronL')}</button>
        <div style="text-align:center"><div class="lbl">Semana del ${fromISO(monday).getDate()} ${formatShort(monday).split(' ')[2]}</div>
          ${monday !== startOfWeek(t) ? '<button class="hint" data-action="week-now" style="color:var(--blue)">Ir a esta semana</button>' : ''}</div>
        <button class="icon-btn" data-action="week" data-d="1" aria-label="Semana siguiente">${icon('chevronR')}</button>
      </div>
      <div class="grid-2">
        <div class="card tight"><span class="label">Horas esta semana</span><div class="big tnum" style="font-size:22px">${formatDuration(weekMin) || '0 h'}</div>
          <div style="margin-top:8px">${barLine(weekMin / target, 'var(--work)', 'thin')}</div><div class="hint" style="margin-top:4px">de ${target / 60} h de referencia</div></div>
        <div class="card tight"><span class="label">Horas este mes</span><div class="big tnum" style="font-size:22px">${formatDuration(monthMin)}</div>
          <div class="hint" style="margin-top:8px">${md[0].slice(5, 7)}/${md[0].slice(0, 4)}</div></div>
      </div>
      <div class="chips" style="margin-top:12px">
        <button class="chip" data-action="quick">${icon('wand')} Entrada rápida</button>
        <button class="chip" data-action="copy-next">${icon('copy')} Copiar a la semana siguiente</button>
        <button class="chip" data-action="reuse">${icon('repeat')} Reutilizar semana anterior</button>
        <button class="chip" data-action="templates">${icon('layers')} Plantillas</button>
        <button class="chip" data-action="export-week">${icon('calendar')} Exportar semana</button>
        <button class="chip" data-action="export-month">${icon('calendar')} Exportar mes</button>
      </div>
      <div class="stack" style="margin-top:14px">${rows}</div>
      <p class="hint" style="margin-top:14px">Los turnos no cuentan como objetivos ni afectan a tus rachas. Los días libres y vacaciones cuentan como descanso.</p>
      ${selecting ? `<div class="select-bar">
        <button class="btn small primary" data-action="sel-assign" ${selection.size ? '' : 'disabled'}>Asignar horario (${selection.size})</button>
        <button class="btn small" data-action="sel-off" data-kind="rest" ${selection.size ? '' : 'disabled'}>Libre</button>
        <button class="btn small" data-action="sel-off" data-kind="vacation" ${selection.size ? '' : 'disabled'}>Vacaciones</button>
        <button class="btn small danger" data-action="sel-clear" ${selection.size ? '' : 'disabled'}>Borrar</button>
        <button class="btn small" data-action="select-mode">Hecho</button>
      </div>` : ''}
    `;
  },
  actions: {
    mode(el, e, ctx) { ctx.go('work', el.dataset.value === 'day' ? { v: 'day', d: ctx.params.d || today() } : {}); },
    dnav(el, e, ctx) {
      const d = Number(el.dataset.d);
      ctx.go('work', { v: 'day', d: d ? addDays(ctx.params.d || today(), d) : today() });
    },
    'pick-tpl'(el, e, ctx) { selectedTemplate = selectedTemplate === el.dataset.id ? null : el.dataset.id; ctx.refresh(); },
    'open-day'(el, e, ctx) { ctx.go('work', { v: 'day', d: el.dataset.d }); },
    week(el, e, ctx) { ctx.go('work', { w: addDays(startOfWeek(ctx.params.w || today()), 7 * Number(el.dataset.d)) }); },
    'week-now'(el, e, ctx) { ctx.go('work'); },
    'select-mode'(el, e, ctx) { selecting = !selecting; selection.clear(); ctx.refresh(); },
    day(el, e, ctx) {
      const d = el.dataset.d;
      if (selecting) { selection.has(d) ? selection.delete(d) : selection.add(d); ctx.refresh(); return; }
      const shifts = shiftsForDate(d);
      if (shifts.length === 1) {
        choose(formatLong(d), [{ label: `Editar turno ${shifts[0].start}–${shifts[0].end}`, value: 'edit', style: 'primary' }, { label: 'Ajustar en la línea de tiempo', value: 'tl' }])
          .then((v) => { if (v === 'edit') openShiftForm({ shift: shifts[0] }); if (v === 'tl') ctx.go('work', { v: 'day', d }); });
        return;
      }
      if (shifts.length > 1) {
        choose(formatLong(d), [...shifts.map((s) => ({ label: `Editar ${s.start}–${s.end}`, value: s.id })), { label: 'Añadir otro turno', value: 'new' }, { label: 'Ajustar en la línea de tiempo', value: 'tl' }])
          .then((v) => { if (v === 'tl') ctx.go('work', { v: 'day', d }); else if (v === 'new') openShiftForm({ date: d }); else if (v) openShiftForm({ shift: store.get('shifts', v) }); });
        return;
      }
      choose(formatLong(d), [
        { label: 'Añadir turno', value: 'new', style: 'primary' },
        { label: 'Colocar en la línea de tiempo', value: 'tl' },
        ...templates().map((tp) => ({ label: `${tp.name} · ${tp.start}–${tp.end}`, value: `tpl:${tp.id}` })),
        { label: dayOff(d)?.kind === 'rest' ? 'Quitar «Libre»' : 'Marcar como libre', value: 'rest' },
        { label: dayOff(d)?.kind === 'vacation' ? 'Quitar vacaciones' : 'Marcar vacaciones', value: 'vacation' },
      ]).then(async (v) => {
        if (v === 'new') openShiftForm({ date: d });
        else if (v === 'tl') ctx.go('work', { v: 'day', d });
        else if (v?.startsWith('tpl:')) { await assignToDates(store.get('shiftTemplates', v.slice(4)), [d]); toast('Turno asignado'); }
        else if (v) await setDaysOff([d], dayOff(d)?.kind === v ? null : v);
      });
    },
    quick(el, e, ctx) { openQuickSchedule(ctx.params.w || today()); },
    templates() { openTemplates(); },
    async 'copy-next'(el, e, ctx) {
      const from = startOfWeek(ctx.params.w || today());
      const to = addDays(from, 7);
      const has = weekDates(to).some((d) => shiftsForDate(d).length);
      if (has && !(await confirmAction('Copiar semana', 'La semana siguiente ya tiene turnos. Se sustituirán.', 'Sustituir', 'primary'))) return;
      const n = await copyWeek(from, to);
      toast(`${n} turno(s) copiados`, { action: 'Ver', onAction: () => ctx.go('work', { w: to }) });
    },
    async reuse(el, e, ctx) {
      const cur = startOfWeek(ctx.params.w || today());
      const weeks = previousWeeksWithShifts(cur);
      if (!weeks.length) { toast('No hay semanas anteriores con turnos'); return; }
      const from = await choose('Reutilizar una semana', weeks.map((w) => ({ label: `Semana del ${formatShort(w)} · ${formatDuration(minutesInRange(w, addDays(w, 6)))}`, value: w })),
        'Se copiará a la semana que estás viendo, sustituyendo sus turnos.');
      if (!from) return;
      const n = await copyWeek(from, cur);
      toast(`${n} turno(s) copiados`);
    },
    'export-week'(el, e, ctx) {
      const days = weekDates(ctx.params.w || today());
      exportShifts(days.flatMap(shiftsForDate), `turnos-${days[0]}.ics`);
    },
    'export-month'(el, e, ctx) {
      const days = monthDates(ctx.params.w || today());
      exportShifts(days.flatMap(shiftsForDate), `turnos-${days[0].slice(0, 7)}.ics`);
    },
    async 'sel-assign'(el, e, ctx) {
      const tpls = templates();
      const v = await choose('Asignar a los días elegidos', [
        ...tpls.map((tp) => ({ label: `${tp.name} · ${tp.start}–${tp.end}`, value: tp.id })),
        { label: 'Horario personalizado…', value: 'custom', style: 'primary' },
      ]);
      if (!v) return;
      let tpl = store.get('shiftTemplates', v);
      if (v === 'custom') {
        const txt = prompt('Horario (por ejemplo 9-17 o 14:30-22)', '9-17');
        const m = txt?.match(/(\d{1,2})(?::(\d{2}))?\s*-\s*(\d{1,2})(?::(\d{2}))?/);
        if (!m) return;
        const p = (h, mm) => `${String(Number(h) % 24).padStart(2, '0')}:${mm || '00'}`;
        const { inferType } = await import('../../domain/shifts.js');
        tpl = { start: p(m[1], m[2]), end: p(m[3], m[4]), breakMin: 0 };
        tpl.type = inferType(tpl.start, tpl.end);
      }
      await assignToDates(tpl, [...selection]);
      toast(`Horario asignado a ${selection.size} día(s)`);
      selection.clear(); ctx.refresh();
    },
    async 'sel-off'(el, e, ctx) { await setDaysOff([...selection], el.dataset.kind); selection.clear(); ctx.refresh(); },
    async 'sel-clear'(el, e, ctx) {
      if (!(await confirmAction('Borrar turnos', `Se borrarán los turnos de ${selection.size} día(s).`, 'Borrar'))) return;
      await clearDates([...selection]); await setDaysOff([...selection], null); selection.clear(); ctx.refresh();
    },
  },
};
