/** Objetivos: diarios (hábitos), semanales, mensuales y anuales. */
import { store } from '../../core/store.js';
import { esc, pct } from '../../core/utils.js';
import { today, addDays, periodKey, formatPeriod, shiftPeriod, DAY_SHORT, weekday } from '../../core/date.js';
import { icon } from '../components/icons.js';
import { segmented, barLine, checkbox, empty, categoryTag, taskRow, ring } from '../components/components.js';
import { goalsFor, progress, periodProgress, childrenOf, goalValue, toggleSimple, toggleStep, addToNumeric, completedGoals, PERIODS, linkedTasks } from '../../domain/goals.js';
import { tasksForDate, isDone, occursOn, sortByPriority, priorityColor, dayStats } from '../../domain/tasks.js';
import { categoryColor } from '../../domain/categories.js';
import { openGoalForm } from '../forms/goalForm.js';
import { openTaskForm } from '../forms/taskForm.js';

const TABS = [['day', 'Diarios'], ['week', 'Semanales'], ['month', 'Mensuales'], ['year', 'Anuales']];

function goalCard(g, { nested = false } = {}) {
  const p = progress(g);
  const color = g.categoryId ? categoryColor(g.categoryId) : 'var(--blue)';
  const kids = childrenOf(g.id);
  const parent = g.parentId ? store.get('goals', g.parentId) : null;
  const linked = linkedTasks(g.id).length;
  let control = '';
  if (g.kind === 'simple' && !kids.length) {
    control = checkbox({ on: g.done, color: 'var(--green)', action: 'goal-simple', attrs: `data-id="${g.id}"`, round: true, label: g.title });
  }
  let body = '';
  if (g.kind === 'numeric') {
    body = `<div class="row between"><span class="tnum"><b>${goalValue(g)}</b> / ${g.target} ${esc(g.unit || '')}</span>
      <div class="stepper"><button data-action="goal-num" data-id="${g.id}" data-d="-1" aria-label="Restar">−</button><button data-action="goal-num" data-id="${g.id}" data-d="1" aria-label="Sumar">+</button></div></div>`;
  }
  if (g.kind === 'steps' && g.steps?.length) {
    body = `<div class="steps">${g.steps.map((s) => `<div class="step ${s.done ? 'done' : ''}">
      ${checkbox({ on: s.done, color, action: 'goal-step', attrs: `data-id="${g.id}" data-step="${s.id}"`, label: s.title })}<span>${esc(s.title)}</span></div>`).join('')}</div>`;
  }
  return `<div class="goal ${p >= 1 ? 'complete' : ''}" ${nested ? 'style="margin-left:14px;background:var(--bg-elev)"' : ''}>
    <div class="head">
      ${control}
      <div class="grow" data-action="edit-goal" data-id="${g.id}">
        <div class="t">${esc(g.title)}</div>
        <div class="sub">${categoryTag(g.categoryId)}${g.milestone ? `<span class="tag" style="--c:var(--violet)">${icon('star')}Hito</span>` : ''}
          ${g.optional ? '<span>sin presión</span>' : ''}${g.deadline ? `<span>hasta ${g.deadline.slice(8)}/${g.deadline.slice(5, 7)}</span>` : ''}
          ${parent && !nested ? `<span>↳ ${esc(parent.title)}</span>` : ''}${kids.length ? `<span>${kids.length} subobjetivo(s)</span>` : ''}${linked ? `<span>${linked} actividad(es)</span>` : ''}</div>
      </div>
      <span class="tnum" style="font-weight:700;color:${p >= 1 ? 'var(--green)' : 'var(--text-2)'}">${pct(p)}%</span>
    </div>
    ${g.kind !== 'simple' || kids.length ? barLine(p, p >= 1 ? 'var(--green)' : color, 'thin') : ''}
    ${body}
    ${PERIODS[g.period].child && !nested ? `<button class="btn ghost small" style="align-self:flex-start;padding:0" data-action="add-child" data-id="${g.id}">${icon('plus')} Dividir en objetivos ${PERIODS[PERIODS[g.period].child].plural.toLowerCase()}</button>` : ''}
  </div>`;
}

function dailyView() {
  const t = today();
  const habits = store.all('tasks').filter((x) => x.recurrence?.type === 'weekly' && !x.archived && (!x.endDate || x.endDate >= t)).sort(sortByPriority);
  const days = Array.from({ length: 7 }, (_, i) => addDays(t, i - 6));
  const st = dayStats(t);
  const todayList = tasksForDate(t);
  return `
    <div class="card hero" style="margin-top:12px">${ring(st.total ? st.done / st.total : 0, { size: 70, stroke: 8, color: 'var(--green)', font: 16 })}
      <div><div class="title">Hábitos y tareas de hoy</div><div class="msg">${st.done} de ${st.total} completadas</div></div></div>
    <div class="section-title"><span>Checklist de hoy</span></div>
    <div class="stack">${todayList.map((x) => taskRow(x, t, { showPriority: true })).join('') || empty('sun', 'Nada programado hoy')}</div>
    <div class="section-title"><span>Mis hábitos · últimos 7 días</span><button data-action="new-habit">+ Hábito</button></div>
    ${habits.length ? `<div class="card stack">${habits.map((h) => `<div class="habit-row" data-action="open-task" data-id="${h.id}" data-date="${t}">
        <div><b style="font-size:14.5px">${esc(h.title)}</b><div class="hint">${h.recurrence.days.map((d) => DAY_SHORT[d]).join(' ')}${h.startTime ? ` · ${h.startTime}` : ''}</div></div>
        <div class="cells">${days.map((d) => {
          if (!occursOn(h, d)) return '<i style="opacity:.3"></i>';
          return `<i class="${isDone(h.id, d) ? 'v' : ''}" style="--p:1;${isDone(h.id, d) ? `background:${priorityColor(h)}` : ''}" title="${d}"></i>`;
        }).join('')}</div></div>`).join('')}
      <div class="hint">Cada casilla es un día (hoy a la derecha, ${DAY_SHORT[weekday(t)]}).</div></div>`
      : empty('repeat', 'Sin hábitos todavía', 'Crea una actividad que se repita ciertos días.')}`;
}

export const goals = {
  id: 'goals',
  back: 'sections',
  header: () => `<div class="row"><button class="icon-btn" data-action="back" aria-label="Volver">${icon('chevronL')}</button><div><h1>Objetivos</h1><div class="sub">Avanza a tu ritmo</div></div></div>`,
  render(params) {
    const tab = params.tab || 'day';
    if (tab === 'day') return `${segmented(TABS, tab, 'tab')}${dailyView()}`;
    const key = params.k || periodKey(tab);
    const list = goalsFor(tab, key);
    const topLevel = list.filter((g) => !g.parentId || !list.some((p) => p.id === g.parentId));
    const pp = periodProgress(tab, key);
    const achieved = tab === 'year' ? completedGoals().slice(0, 12) : [];
    return `${segmented(TABS, tab, 'tab')}
      <div class="period-nav">
        <button class="icon-btn" data-action="period" data-d="-1" aria-label="Anterior">${icon('chevronL')}</button>
        <div style="text-align:center"><div class="lbl">${esc(formatPeriod(tab, key))}</div>${key !== periodKey(tab) ? '<button class="hint" data-action="period-now" style="color:var(--blue)">Volver al actual</button>' : ''}</div>
        <button class="icon-btn" data-action="period" data-d="1" aria-label="Siguiente">${icon('chevronR')}</button>
      </div>
      ${list.length ? `<div class="card tight"><div class="row between"><span class="label">Progreso ${PERIODS[tab].label.toLowerCase()}</span><b class="tnum">${pct(pp.percent)}%</b></div>
        <div style="margin-top:8px">${barLine(pp.percent, 'linear-gradient(90deg,var(--blue),var(--violet))')}</div>
        <div class="hint" style="margin-top:6px">${pp.done} de ${pp.count} conseguidos</div></div>` : ''}
      <div class="stack" style="margin-top:12px">
        ${topLevel.map((g) => goalCard(g) + childrenOf(g.id).filter((k) => k.periodKey === key && k.period === tab).map((k) => goalCard(k, { nested: true })).join('')).join('')
          || empty('target', `Sin objetivos ${PERIODS[tab].plural.toLowerCase()}`, 'No todos los periodos necesitan objetivos. Añade uno si te apetece.')}
      </div>
      <button class="btn block" style="margin-top:12px" data-action="new-goal">${icon('plus')} Nuevo objetivo ${PERIODS[tab].label.toLowerCase()}</button>
      ${achieved.length ? `<div class="section-title"><span>Registro de objetivos alcanzados</span></div>
        <div class="list">${achieved.map((g) => `<div class="list-row" style="--c:var(--green)"><div class="ico">${icon('check')}</div><div class="grow"><b>${esc(g.title)}</b><div class="hint">${PERIODS[g.period].label} · ${new Date(g.doneAt).toLocaleDateString('es-ES')}</div></div></div>`).join('')}</div>` : ''}`;
  },
  actions: {
    tab(el, e, ctx) { ctx.go('goals', { tab: el.dataset.value }); },
    period(el, e, ctx) {
      const tab = ctx.params.tab;
      ctx.go('goals', { tab, k: shiftPeriod(tab, ctx.params.k || periodKey(tab), Number(el.dataset.d)) });
    },
    'period-now'(el, e, ctx) { ctx.go('goals', { tab: ctx.params.tab }); },
    'new-goal'(el, e, ctx) { openGoalForm({ period: ctx.params.tab, key: ctx.params.k || periodKey(ctx.params.tab) }); },
    'edit-goal'(el) { openGoalForm({ goal: store.get('goals', el.dataset.id) }); },
    'add-child'(el) {
      const parent = store.get('goals', el.dataset.id);
      const child = PERIODS[parent.period].child;
      openGoalForm({ period: child, key: periodKey(child), parentId: parent.id });
    },
    async 'goal-simple'(el) { await ctxAnimate(el); return toggleSimple(store.get('goals', el.dataset.id)); },
    async 'goal-step'(el) { await ctxAnimate(el); return toggleStep(store.get('goals', el.dataset.id), el.dataset.step); },
    'goal-num'(el) { return addToNumeric(store.get('goals', el.dataset.id), Number(el.dataset.d)); },
    'new-habit'() { openTaskForm({ preset: { recurrence: { type: 'weekly', days: [0, 1, 2, 3, 4] } } }); },
  },
};

function ctxAnimate(el) {
  el.classList.toggle('on');
  el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
  return new Promise((r) => setTimeout(r, 320));
}
