/** Pantalla de inicio (dashboard). */
import { store } from '../../core/store.js';
import { esc, pct } from '../../core/utils.js';
import { today, formatLong, weekDates, DAY_SHORT, addDays, formatShort, formatDuration } from '../../core/date.js';
import { icon } from '../components/icons.js';
import { ring, barLine, taskRow, shiftRow, medal, empty, studyRow } from '../components/components.js';
import { sessionsForDate } from '../../domain/study.js';
import { tasksForDate, dayStats, sortByPriority, estimateTotal, isDone, priorityColor } from '../../domain/tasks.js';
import { periodProgress } from '../../domain/goals.js';
import { computeStreaks, dayStatus, isRestDay } from '../../domain/streaks.js';
import { recentAchievements } from '../../domain/achievements.js';
import { weekStats } from '../../domain/stats.js';
import { shiftsForDate, dayOff } from '../../domain/shifts.js';
import { freeMinutes } from '../../domain/planner.js';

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
      <div class="row"><button class="icon-btn" data-nav="progress" data-tab="achievements" aria-label="Mis logros">${icon('trophy')}</button>
      <button class="icon-btn" data-nav="settings" aria-label="Ajustes">${icon('settings')}</button></div>`;
  },
  render() {
    const t = today();
    const st = dayStats(t);
    const rest = isRestDay(t);
    const week = weekStats(t);
    const month = periodProgress('month');
    const year = periodProgress('year');
    const streak = computeStreaks(t);
    const list = tasksForDate(t).sort((a, b) => (isDone(a.id, t) - isDone(b.id, t)) || sortByPriority(a, b));
    const pendingEstimate = estimateTotal(list.filter((x) => !isDone(x.id, t)));
    const shifts = shiftsForDate(t);
    const studies = sessionsForDate(t);
    const off = dayOff(t);
    const free = freeMinutes(t);
    const medals = recentAchievements(4);
    const totalDone = store.data.completions.size;

    // Próximas actividades: 7 días siguientes (tareas con fecha y turnos)
    const upcoming = [];
    for (let i = 1; i <= 7 && upcoming.length < 6; i++) {
      const d = addDays(t, i);
      shiftsForDate(d).forEach((s) => upcoming.push({ d, kind: 'shift', s }));
      tasksForDate(d).filter((x) => x.recurrence?.type !== 'weekly' || x.priority === 1).forEach((x) => upcoming.push({ d, kind: 'task', x }));
    }

    const weekDots = weekDates(t).map((d, i) => {
      const s = dayStatus(d, t);
      return `<div class="s-${s} ${d === t ? 'today' : ''}"><i>${s === 'done' ? icon('check') : s === 'rest' ? icon('moon') : ''}</i>${DAY_SHORT[i]}</div>`;
    }).join('');

    return `
      <div class="card hero">
        ${ring(st.total ? st.done / st.total : 0, { size: 96, stroke: 10, color: 'url(#g1)', font: 22, label: 'hoy' })}
        <div class="grow">
          <div class="title">${st.done} de ${st.total} ${st.total === 1 ? 'tarea' : 'tareas'}</div>
          <div class="msg">${esc(encouragement(st, rest))}</div>
          ${pendingEstimate ? `<div class="hint" style="margin-top:6px">Pendiente ≈ ${formatDuration(pendingEstimate)} · libre ${formatDuration(free)}</div>` : ''}
        </div>
      </div>
      <svg width="0" height="0" style="position:absolute"><defs><linearGradient id="g1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4C8DFF"/><stop offset="1" stop-color="#9B7BFF"/></linearGradient></defs></svg>

      <div class="grid-2 lg-4" style="margin-top:12px">
        <button class="card stat-card" data-nav="progress" style="text-align:left">
          <span class="label">Esta semana</span>
          <div class="row">${ring(week.percent, { size: 54, stroke: 6, color: 'var(--violet)', font: 13 })}
            <div class="hint">${week.done}/${week.total}<br>tareas</div></div>
        </button>
        <button class="card stat-card" data-nav="progress" style="text-align:left">
          <span class="label">Racha</span>
          <div class="streak"><div class="flame">${icon('flame')}</div><div><div class="big tnum">${streak.current}</div><div class="hint">mejor: ${streak.best}</div></div></div>
        </button>
        <button class="card stat-card" data-nav="goals" data-tab="month" style="text-align:left">
          <span class="label">Objetivos del mes</span>
          <div class="big tnum">${pct(month.percent)}%</div>
          ${barLine(month.percent, 'var(--green)', 'thin')}
          <span class="hint">${month.count ? `${month.done} de ${month.count} conseguidos` : 'Sin objetivos aún'}</span>
        </button>
        <button class="card stat-card" data-nav="goals" data-tab="year" style="text-align:left">
          <span class="label">Objetivos del año</span>
          <div class="big tnum">${pct(year.percent)}%</div>
          ${barLine(year.percent, 'var(--gold)', 'thin')}
          <span class="hint">${year.count ? `${year.done} de ${year.count} conseguidos` : 'Sin objetivos aún'}</span>
        </button>
      </div>

      <div class="card tight" style="margin-top:12px">
        <div class="row between"><span class="label">Tu semana</span><span class="hint">${totalDone} ${totalDone === 1 ? 'tarea completada' : 'tareas completadas'} en total</span></div>
        <div class="week-dots">${weekDots}</div>
      </div>

      <div class="section-title"><span>Hoy</span>
        <button data-action="toggle-rest">${rest && !off ? 'Quitar descanso' : rest ? '' : 'Hoy descanso'}</button></div>
      <div class="stack">
        ${off ? `<div class="shift-row" style="--c:var(--violet)"><div class="ico">${icon(off.kind === 'vacation' ? 'plane' : 'moon')}</div><div class="grow"><div class="t">${off.kind === 'vacation' ? 'Vacaciones' : 'Día libre en el trabajo'}</div></div></div>` : ''}
        ${shifts.map((s) => shiftRow(s)).join('')}
        ${studies.map(studyRow).join('')}
        ${list.map((x) => taskRow(x, t, { showPriority: true })).join('') || (shifts.length || studies.length ? '' : empty('sun', 'Nada para hoy', 'Pulsa «+» para añadir una actividad.'))}
      </div>

      ${upcoming.length ? `<div class="section-title"><span>Próximos días</span><button data-nav="agenda">Ver agenda</button></div>
      <div class="list">${upcoming.slice(0, 6).map((u) => u.kind === 'shift'
        ? `<div class="list-row" style="--c:var(--work)" data-action="open-shift" data-id="${u.s.id}"><div class="ico">${icon('briefcase')}</div><div class="grow"><b>Trabajo ${u.s.start}–${u.s.end}</b><div class="hint">${formatShort(u.d)}</div></div></div>`
        : `<div class="list-row" style="--c:${priorityColor(u.x)}" data-action="open-task" data-id="${u.x.id}" data-date="${u.d}"><div class="ico">${icon('calendar')}</div><div class="grow"><b>${esc(u.x.title)}</b><div class="hint">${formatShort(u.d)}${u.x.startTime ? ` · ${u.x.startTime}` : ''}</div></div></div>`).join('')}</div>` : ''}

      ${medals.length ? `<div class="section-title"><span>Últimos logros</span><button data-nav="progress" data-tab="achievements">Ver todos</button></div>
      <div class="medal-strip">${medals.map((m) => `<div class="item">${medal(m, 'sm')}<div><div class="n">${esc(m.name)}</div><div class="d">${new Date(m.unlockedAt).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}</div></div></div>`).join('')}</div>` : ''}

      ${installTip()}
    `;
  },
  actions: {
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
