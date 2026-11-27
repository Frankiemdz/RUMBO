/** Pantalla de inicio (dashboard). */
import { store } from '../../core/store.js';
import { esc } from '../../core/utils.js';
import { today, formatLong, addDays, formatShort, formatDuration, startOfWeek } from '../../core/date.js';
import { icon } from '../components/icons.js';
import { ring, taskRow, shiftRow, empty, studyRow } from '../components/components.js';
import { sessionsForDate, sessionsInRange } from '../../domain/study.js';
import { tasksForDate, dayStats, sortByPriority, estimateTotal, isDone, priorityColor } from '../../domain/tasks.js';
import { computeStreaks, isRestDay } from '../../domain/streaks.js';
import { shiftsForDate, dayOff } from '../../domain/shifts.js';
import { freeMinutes } from '../../domain/planner.js';
import { openTaskForm } from '../forms/taskForm.js';
import { openShiftForm } from '../forms/shiftForm.js';
import { openStudyForm } from '../forms/studyForm.js';

/** localStorage puede fallar en algunos modos del navegador: nunca debe romper la pantalla */
function safeGet(key) { try { return localStorage.getItem(key); } catch { return null; } }
function safeSet(key, value) { try { localStorage.setItem(key, value); } catch { /* sin almacenamiento */ } }

function greeting() {
  const h = new Date().getHours();
  const name = store.settings.name ? `, ${store.settings.name}` : '';
  if (h < 6) return `Buenas noches${name}`;
  if (h < 14) return `Buenos días${name}`;
  if (h < 21) return `Buenas tardes${name}`;
  return `Buenas noches${name}`;
}

/** Mensajes siempre en positivo: reconocen el avance, nunca reprochan */
function encouragement(st, rest) {
  if (rest) return 'Hoy es día de descanso. Recargar también es avanzar.';
  if (!st.total) return 'Día despejado. Añade algo con «+» si te apetece.';
  const p = st.done / st.total;
  if (p >= 1) return '¡Día completado! Disfruta del resto del día.';
  if (p >= 0.5) return 'Vas muy bien, ya llevas más de la mitad.';
  if (st.done > 0) return 'Buen comienzo. Paso a paso.';
  return 'Empieza por lo más importante, sin prisa.';
}

export const home = {
  id: 'home',
  header() {
    return `<div><h1>${esc(greeting())}</h1><div class="sub">${formatLong(today())}</div></div>
      <div class="row"><button class="icon-btn" data-nav="progress" aria-label="Mis datos">${icon('chart')}</button>
      <button class="icon-btn" data-nav="settings" aria-label="Ajustes">${icon('settings')}</button></div>`;
  },
  render() {
    const t = today();
    const st = dayStats(t);
    const rest = isRestDay(t);
    const streak = computeStreaks(t);
    const list = tasksForDate(t).sort((a, b) => (isDone(a.id, t) - isDone(b.id, t)) || sortByPriority(a, b));
    const pendingEstimate = estimateTotal(list.filter((x) => !isDone(x.id, t)));
    const shifts = shiftsForDate(t);
    const studies = sessionsForDate(t);
    const off = dayOff(t);
    const free = freeMinutes(t);
    // Equilibrio: si esta semana no hay ningún rato de hobby, se invita (sin presionar) a reservar uno
    const monday = startOfWeek(t);
    const noHobbyThisWeek = !sessionsInRange(monday, addDays(monday, 6), 'hobby').length;
    const hintHidden = safeGet(`rumbo:hobbyHint:${monday}`) === '1';

    // Próximas actividades: 7 días siguientes (tareas con fecha y turnos)
    const upcoming = [];
    for (let i = 1; i <= 7 && upcoming.length < 3; i++) {
      const d = addDays(t, i);
      shiftsForDate(d).forEach((s) => upcoming.push({ d, kind: 'shift', s }));
      tasksForDate(d).filter((x) => x.recurrence?.type !== 'weekly' || x.priority === 1).forEach((x) => upcoming.push({ d, kind: 'task', x }));
    }

    return `
      <button class="card hero" data-nav="progress" aria-label="Ver mis datos">
        ${ring(st.total ? st.done / st.total : 0, { size: 92, stroke: 10, color: 'url(#g1)', font: 22, label: 'hoy' })}
        <div class="grow">
          <div class="title">${st.done} de ${st.total} ${st.total === 1 ? 'tarea' : 'tareas'}</div>
          <div class="msg">${esc(encouragement(st, rest))}</div>
          <div class="hero-chips">
            <span class="hero-chip" style="--c:var(--orange)">${icon('flame')} ${streak.current ? `${streak.current} ${streak.current === 1 ? 'día' : 'días'} de racha` : 'Empieza tu racha'}</span>
            ${pendingEstimate ? `<span class="hero-chip" style="--c:var(--blue)">${icon('clock')} ≈ ${formatDuration(pendingEstimate)} pendiente</span>` : `<span class="hero-chip" style="--c:var(--green)">${icon('clock')} ${formatDuration(free)} libre</span>`}
          </div>
        </div>
        ${icon('chevronR', 'hero-go')}
      </button>
      <svg width="0" height="0" style="position:absolute"><defs><linearGradient id="g1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4C8DFF"/><stop offset="1" stop-color="#9B7BFF"/></linearGradient></defs></svg>

      <div class="quick-add" role="group" aria-label="Añadir">
        <button data-action="quick-task" style="--c:var(--blue)">${icon('list')}<span>Tarea</span></button>
        <button data-action="quick-shift" style="--c:var(--work)">${icon('briefcase')}<span>Turno</span></button>
        <button data-action="quick-study" style="--c:var(--violet)">${icon('book')}<span>Estudio</span></button>
        <button data-action="quick-hobby" class="${noHobbyThisWeek ? 'nudge' : ''}" style="--c:#2EC4C4">${icon('palette')}<span>Hobby</span></button>
      </div>
      ${noHobbyThisWeek && !hintHidden ? `<div class="balance-hint">
        <span class="ico">${icon('leaf')}</span>
        <div class="grow"><b>¿Un rato para ti esta semana?</b><div class="hint">Aún no has reservado tiempo para ningún hobby. Desconectar también es avanzar.</div></div>
        <button class="btn small" data-action="quick-hobby">Reservar</button>
        <button class="icon-btn" data-action="hide-hobby-hint" aria-label="Ahora no">${icon('x')}</button>
      </div>` : ''}

      <div class="section-title"><span>Hoy</span>
        <button data-action="toggle-rest">${rest && !off ? 'Quitar descanso' : rest ? '' : 'Hoy descanso'}</button></div>
      <div class="stack">
        ${off ? `<div class="shift-row" style="--c:var(--violet)"><div class="ico">${icon(off.kind === 'vacation' ? 'plane' : 'moon')}</div><div class="grow"><div class="t">${off.kind === 'vacation' ? 'Vacaciones' : 'Día libre en el trabajo'}</div></div></div>` : ''}
        ${shifts.map((s) => shiftRow(s)).join('')}
        ${studies.map(studyRow).join('')}
        ${list.map((x) => taskRow(x, t, { showPriority: true })).join('') || (shifts.length || studies.length ? '' : empty('sun', 'Nada para hoy', 'Pulsa «+» para añadir una actividad.'))}
      </div>

      ${upcoming.length ? `<div class="section-title"><span>Próximos días</span><button data-nav="agenda">Ver agenda</button></div>
      <div class="list">${upcoming.slice(0, 3).map((u) => u.kind === 'shift'
        ? `<div class="list-row" style="--c:var(--work)" data-action="open-shift" data-id="${u.s.id}"><div class="ico">${icon('briefcase')}</div><div class="grow"><b>Trabajo ${u.s.start}–${u.s.end}</b><div class="hint">${formatShort(u.d)}</div></div></div>`
        : `<div class="list-row" style="--c:${priorityColor(u.x)}" data-action="open-task" data-id="${u.x.id}" data-date="${u.d}"><div class="ico">${icon('calendar')}</div><div class="grow"><b>${esc(u.x.title)}</b><div class="hint">${formatShort(u.d)}${u.x.startTime ? ` · ${u.x.startTime}` : ''}</div></div></div>`).join('')}</div>` : ''}

      ${installTip()}
    `;
  },
  actions: {
    'quick-task'() { openTaskForm(); },
    'quick-shift'() { openShiftForm({ date: today() }); },
    'quick-study'() { openStudyForm({ date: today(), kind: 'study' }); },
    'quick-hobby'() { openStudyForm({ date: today(), kind: 'hobby' }); },
    'hide-hobby-hint'(el, e, ctx) { safeSet(`rumbo:hobbyHint:${startOfWeek(today())}`, '1'); ctx.refresh(); },
    async 'toggle-rest'() {
      const t = today();
      const days = new Set(store.settings.restDays || []);
      days.has(t) ? days.delete(t) : days.add(t);
      await store.updateSettings({ restDays: [...days].filter((d) => d >= addDays(t, -400)) });
    },
  },
};

function installTip() {
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if (standalone || !ios || localStorage.getItem('rumbo:hideInstall')) return '';
  return `<div class="card tight install-tip" style="margin-top:18px">${icon('share')}
    <div class="grow"><b>Instálala en tu iPhone</b><div class="hint">Pulsa Compartir en Safari y después «Añadir a pantalla de inicio».</div></div>
    <button class="icon-btn" data-action="hide-install" aria-label="Ocultar">${icon('x')}</button></div>`;
}
home.actions['hide-install'] = () => { localStorage.setItem('rumbo:hideInstall', '1'); document.querySelector('.install-tip')?.remove(); };
