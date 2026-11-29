/** Datos: porcentajes, horas, rachas, historial y «Mis logros». */
import { store } from '../../core/store.js';
import { esc, pct } from '../../core/utils.js';
import { today, monthDates, weekday, fromISO, addMonths, formatPeriod, formatShort, formatLong } from '../../core/date.js';
import { icon } from '../components/icons.js';
import { segmented, medal, empty, ring, barLine } from '../components/components.js';
import { weeklySeries, monthlySeries, monthHeatmap, habitEvolution, completionHistory, monthLabelShort, weekStats, monthStats } from '../../domain/stats.js';
import { computeStreaks } from '../../domain/streaks.js';
import { allAchievements, TIERS, recentAchievements } from '../../domain/achievements.js';
import { completedGoals, PERIODS, periodProgress } from '../../domain/goals.js';
import { minutesInRange } from '../../domain/shifts.js';
import { categoryColor } from '../../domain/categories.js';
import { weekSummary } from '../../domain/study.js';
import { formatDuration, weekDates } from '../../core/date.js';

const bars = (series, labelFn, color) => `<div class="bars">${series.map((s) =>
  `<div class="b"><i style="height:${Math.max(3, s.percent * 100)}%;--c:${color}" data-v="${s.total ? pct(s.percent) + '%' : ''}"></i><span>${labelFn(s)}</span></div>`).join('')}</div>`;

function statsView(params) {
  const ref = params.m || today();
  const days = monthDates(ref);
  const heat = monthHeatmap(ref);
  const streak = computeStreaks();
  const habits = habitEvolution(6);
  const history = completionHistory(14);
  const goalsDone = completedGoals();
  const unlocked = store.data.achievements.size;
  const w = weekStats();
  const m = monthStats();
  const wk = weekDates(today());
  const study = weekSummary(today(), 'study');
  const hobby = weekSummary(today(), 'hobby');
  const recent = recentAchievements(4);

  const cells = [...Array(weekday(days[0])).fill(null), ...heat].map((d) => d
    ? `<div class="d s-${d.status} ${d.date === today() ? 'today' : ''}" style="--p:${d.total ? d.done / d.total : 0}" title="${d.done}/${d.total}">${fromISO(d.date).getDate()}</div>`
    : '<div class="d out"></div>').join('');

  return `
    <div class="grid-2" style="margin-top:12px">
      <div class="card tight row">${ring(w.percent, { size: 56, stroke: 6, color: 'var(--violet)', font: 13 })}<div><span class="label">Esta semana</span><div class="hint">${w.done} de ${w.total} tareas</div></div></div>
      <div class="card tight row">${ring(m.percent, { size: 56, stroke: 6, color: 'var(--blue)', font: 13 })}<div><span class="label">Este mes</span><div class="hint">${m.done} de ${m.total} tareas</div></div></div>
      <div class="card tight"><span class="label">Racha</span><div class="big tnum">${streak.current} <small class="faint" style="font-size:14px">días</small></div><div class="hint">Mejor: ${streak.best} · comodines: ${streak.freezesLeft}</div></div>
      <div class="card tight"><span class="label">Tareas completadas</span><div class="big tnum">${store.data.completions.size}</div><div class="hint">${unlocked} medallas · ${goalsDone.length} objetivos</div></div>
    </div>

    <div class="section-title"><span>Objetivos</span><button data-nav="goals" data-tab="month">Ver objetivos</button></div>
    <div class="card stack">
      ${[['month', 'Del mes', 'var(--green)'], ['year', 'Del año', 'var(--gold)']].map(([per, label, color]) => {
        const pp = periodProgress(per);
        return `<div class="stack" style="gap:6px"><div class="row between"><span class="label">${label}</span><b class="tnum">${pct(pp.percent)}%</b></div>
          ${barLine(pp.percent, color, 'thin')}<span class="hint">${pp.count ? `${pp.done} de ${pp.count} conseguidos` : 'Sin objetivos todavía'}</span></div>`;
      }).join('')}
    </div>

    <div class="section-title"><span>Horas esta semana</span></div>
    <div class="grid-3">
      <div class="card tight"><span class="label" style="color:var(--work)">Trabajo</span><div class="big tnum" style="font-size:19px">${formatDuration(minutesInRange(wk[0], wk[6]))}</div></div>
      <div class="card tight"><span class="label" style="color:var(--violet)">Estudio</span><div class="big tnum" style="font-size:19px">${formatDuration(study.done)}</div><div class="hint">de ${formatDuration(study.planned)}</div></div>
      <div class="card tight"><span class="label" style="color:var(--teal)">Para ti</span><div class="big tnum" style="font-size:19px">${formatDuration(hobby.done)}</div><div class="hint">de ${formatDuration(hobby.planned)}</div></div>
    </div>
    <div class="hint" style="margin:6px 4px 0">Estudio y hobbies cuentan las sesiones marcadas como hechas.</div>

    ${recent.length ? `<div class="section-title"><span>Últimos logros</span><button data-action="tab" data-value="achievements">Ver todos</button></div>
      <div class="medal-strip">${recent.map((x) => `<div class="item">${medal(x, 'sm')}<div><div class="n">${esc(x.name)}</div><div class="d">${new Date(x.unlockedAt).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}</div></div></div>`).join('')}</div>` : ''}

    <div class="section-title"><span>Calendario de cumplimiento</span></div>
    <div class="card">
      <div class="period-nav" style="margin-top:0"><button class="icon-btn" data-action="month" data-d="-1">${icon('chevronL')}</button>
        <span class="lbl">${formatPeriod('month', ref.slice(0, 7))}</span><button class="icon-btn" data-action="month" data-d="1">${icon('chevronR')}</button></div>
      <div class="cal heat">${['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((x) => `<div class="wd">${x}</div>`).join('')}${cells}</div>
      <div class="legend"><span><i style="--c:var(--green)"></i>Cumplido</span><span><i style="--c:rgba(155,123,255,.5)"></i>Descanso</span><span><i style="--c:var(--s2)"></i>Sin completar / sin tareas</span></div>
    </div>

    <div class="section-title"><span>Cumplimiento por semana</span></div>
    <div class="card">${bars(weeklySeries(8), (s) => `${fromISO(s.start).getDate()}/${fromISO(s.start).getMonth() + 1}`, 'var(--violet)')}</div>

    <div class="section-title"><span>Cumplimiento por mes</span></div>
    <div class="card">${bars(monthlySeries(6), (s) => monthLabelShort(s.month), 'var(--blue)')}</div>

    <div class="section-title"><span>Evolución de hábitos · 6 semanas</span></div>
    ${habits.length ? `<div class="card stack">${habits.map((h) => `<div class="habit-row">
        <div><b style="font-size:14.5px">${esc(h.task.title)}</b><div class="hint">media ${pct(h.average)}%</div></div>
        <div class="cells">${h.weeks.map((v) => `<i class="${v != null ? 'v' : ''}" style="--p:${v ?? 0}" title="${v == null ? '—' : pct(v) + '%'}"></i>`).join('')}</div></div>`).join('')}</div>`
      : `<div class="card">${empty('repeat', 'Aún no hay hábitos', 'Las actividades que se repiten aparecerán aquí.')}</div>`}

    <div class="section-title"><span>Rachas</span></div>
    <div class="card">${streak.history.length ? `<div class="stack">${streak.history.slice(-6).reverse().map((r) => `<div class="row between">
        <span>${formatShort(r.start)} → ${formatShort(r.end)}</span><b class="tnum">${r.length} días</b></div>`).join('')}</div>` : '<span class="hint">Tus rachas aparecerán aquí.</span>'}</div>

    <div class="section-title"><span>Objetivos alcanzados</span></div>
    ${goalsDone.length ? `<div class="list">${goalsDone.slice(0, 10).map((g) => `<div class="list-row" style="--c:var(--green)"><div class="ico">${icon('target')}</div>
      <div class="grow"><b>${esc(g.title)}</b><div class="hint">${PERIODS[g.period].label} · ${new Date(g.doneAt).toLocaleDateString('es-ES')}</div></div></div>`).join('')}</div>`
      : `<div class="card">${empty('target', 'Todavía ninguno', 'Cada objetivo conseguido quedará registrado aquí.')}</div>`}

    <div class="section-title"><span>Historial de tareas · 14 días</span></div>
    ${history.length ? history.map((g) => `<div class="hint cap" style="margin:10px 4px 6px">${formatLong(g.date)} · ${g.items.length}</div>
      <div class="list">${g.items.map((c) => `<div class="list-row"><span class="dot" style="width:8px;height:8px;border-radius:50%;background:${categoryColor(c.categoryId)}"></span><span class="grow">${esc(c.title)}</span>${icon('check', 'chev')}</div>`).join('')}</div>`).join('')
      : `<div class="card">${empty('list', 'Sin historial aún')}</div>`}
  `;
}

function achievementsView() {
  const list = allAchievements();
  const unlocked = list.filter((a) => a.unlocked);
  const locked = list.filter((a) => !a.unlocked);
  const card = (a) => `<div class="medal-card ${a.unlocked ? '' : 'locked'}">${medal(a)}
    <div class="n">${esc(a.name)}</div><div class="d">${esc(a.description || '')}</div>
    <div class="d" style="color:${a.unlocked ? TIERS[a.tier]?.color : 'var(--text-3)'}">${a.unlocked ? new Date(a.unlockedAt).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }) : TIERS[a.tier]?.label}</div></div>`;
  return `
    <div class="card hero" style="margin-top:12px">${ring(unlocked.length / Math.max(1, list.length), { size: 78, stroke: 8, color: 'var(--gold)', font: 17 })}
      <div><div class="title">${unlocked.length} de ${list.length} medallas</div><div class="msg">Cada paso cuenta. Las medallas no se pierden nunca.</div></div></div>
    <div class="section-title"><span>Conseguidas</span></div>
    ${unlocked.length ? `<div class="medal-grid">${unlocked.sort((a, b) => b.unlockedAt - a.unlockedAt).map(card).join('')}</div>` : `<div class="card">${empty('trophy', 'Tu primera medalla está a una tarea de distancia')}</div>`}
    <div class="section-title"><span>Por desbloquear</span></div>
    <div class="medal-grid">${locked.map(card).join('')}</div>`;
}

export const progress = {
  id: 'progress',
  back: 'home',
  header: () => `<div class="row"><button class="icon-btn" data-action="back" aria-label="Volver">${icon('chevronL')}</button><div><h1>Datos</h1></div></div>`,
  render(params) {
    const tab = params.tab || 'stats';
    return `${segmented([['stats', 'Datos'], ['achievements', 'Mis logros']], tab, 'tab')}
      ${tab === 'stats' ? statsView(params) : achievementsView()}`;
  },
  actions: {
    tab(el, e, ctx) { ctx.go('progress', { tab: el.dataset.value }); },
    month(el, e, ctx) { ctx.go('progress', { tab: 'stats', m: addMonths(ctx.params.m || today(), Number(el.dataset.d)) }); },
  },
};
