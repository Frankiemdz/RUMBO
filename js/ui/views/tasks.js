/** Apartado «Tareas»: lista ordenada por prioridad (matriz de Eisenhower). */
import { esc } from '../../core/utils.js';
import { today, formatDuration } from '../../core/date.js';
import { taskRow, segmented, empty, ring } from '../components/components.js';
import { icon } from '../components/icons.js';
import { openTaskForm } from '../forms/taskForm.js';
import { tasklist, PRIORITIES, priorityOf, estimateTotal, dayStats } from '../../domain/tasks.js';
import { freeMinutes } from '../../domain/planner.js';

const FILTERS = [['pending', 'Pendientes'], ['today', 'Hoy'], ['done', 'Hechas']];

export const tasks = {
  id: 'tasks',
  header: () => `<div><h1>Tareas</h1><div class="sub">Ordenadas por prioridad</div></div>
    <button class="icon-btn" data-action="new-task" aria-label="Nueva tarea">${icon('plus')}</button>`,
  render(params) {
    const filter = params.f || 'pending';
    const items = tasklist(filter);
    const t = today();
    const pendingEst = estimateTotal(items.filter((i) => filter !== 'done'));
    const groups = [1, 2, 3, 4].map((p) => ({ p, items: items.filter((i) => priorityOf(i.task) === p) }));

    const st = dayStats(t);
    const todayCard = `<div class="card hero" style="margin-top:12px">
      ${ring(st.total ? st.done / st.total : 0, { size: 84, stroke: 9, color: 'var(--green)', font: 20, label: 'hoy' })}
      <div class="grow"><div class="title">${st.done} de ${st.total} ${st.total === 1 ? 'tarea' : 'tareas'} hoy</div>
        <div class="msg">${st.total && st.done >= st.total ? '¡Día completado!' : st.done ? 'Paso a paso, vas avanzando.' : 'Empieza por lo más importante.'}</div></div>
    </div>`;
    const summary = filter === 'done' ? '' : `<div class="time-summary" style="margin-top:12px">
      <div class="card tight"><span class="label">Tiempo estimado</span><div class="big tnum" style="font-size:20px">${pendingEst ? formatDuration(pendingEst) : '—'}</div></div>
      <div class="card tight"><span class="label">Libre hoy</span><div class="big tnum" style="font-size:20px">${formatDuration(freeMinutes(t))}</div></div>
    </div>`;

    const body = items.length
      ? groups.filter((g) => g.items.length).map((g) => {
        const info = PRIORITIES[g.p];
        const est = estimateTotal(g.items);
        return `<div class="prio-head" style="--c:${info.color}"><i></i><span class="grow">${esc(info.label)}</span>
            <span>${g.items.length}${est && filter !== 'done' ? ` · ≈ ${formatDuration(est)}` : ''}</span></div>
          <div class="stack">${g.items.map((i) => taskRow(i.task, i.date, { showDate: true })).join('')}</div>`;
      }).join('')
      : empty('list', filter === 'done' ? 'Aún no hay tareas hechas' : 'Todo despejado', filter === 'done' ? 'Aquí verás lo completado en los últimos 14 días.' : 'Pulsa «+» para añadir una tarea.');

    return `${todayCard}<div style="margin-top:12px">${segmented(FILTERS, filter, 'filter')}</div>${summary}${body}`;
  },
  actions: {
    filter(el, e, ctx) { ctx.go('tasks', { f: el.dataset.value }); },
    'new-task'(el, e, ctx) { openTaskForm(ctx.params.f === 'pending' || !ctx.params.f ? { preset: { date: null } } : {}); },
  },
};
