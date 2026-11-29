/**
 * Formulario rápido para crear / editar actividades y tareas.
 * Se abre desde el botón «+» y al pulsar cualquier tarea.
 */
import { store } from '../../core/store.js';
import { esc } from '../../core/utils.js';
import { today, addDays, DAY_SHORT, formatLong, formatDuration, startOfWeek, weekday } from '../../core/date.js';
import { ValidationError } from '../../core/validate.js';
import { icon } from '../components/icons.js';
import { openSheet, choose, confirmAction, toast } from '../components/overlay.js';
import { categories } from '../../domain/categories.js';
import { newTask, saveTask, deleteTask, postpone, skipOccurrence, PRIORITIES, slotMinutes, isDone, setDone } from '../../domain/tasks.js';
import { PERIODS } from '../../domain/goals.js';
import { conflictsFor, freeSlots } from '../../domain/planner.js';
import { taskToEvent, shareICS, markExported } from '../../domain/ics.js';
import { periodKey } from '../../core/date.js';

// Duraciones rápidas: 0,5 h · 1 h · 2 h · 8 h (y un valor libre en minutos)
const ESTIMATES = [30, 60, 120, 480];

const PRIORITY_HINT = {
  1: 'Hazla cuanto antes',
  2: 'Planifícala',
  3: 'Rápida o delegable',
  4: 'Cuando te apetezca',
};

function goalOptions(selected) {
  const groups = ['week', 'month', 'year'].map((p) => {
    const list = store.all('goals').filter((g) => g.period === p && !g.done && g.periodKey >= periodKey(p));
    if (!list.length) return '';
    return `<optgroup label="Objetivos ${PERIODS[p].plural.toLowerCase()}">${list.map((g) =>
      `<option value="${g.id}" ${g.id === selected ? 'selected' : ''}>${esc(g.title)}</option>`).join('')}</optgroup>`;
  }).join('');
  return `<option value="">Ninguno</option>${groups}`;
}

/**
 * @param {{task?:object, date?:string, preset?:object}} opts
 *   date: ocurrencia concreta en la que se ha pulsado (para posponer/saltar)
 */
export function openTaskForm({ task, date, preset = {} } = {}) {
  const isNew = !task;
  const t = structuredClone(task || newTask({ date: date || today(), ...preset }));
  const occurrence = date || t.date;

  const body = `
    <input class="input title-input" name="title" placeholder="¿Qué quieres hacer?" value="${esc(t.title)}" maxlength="120" autocomplete="off" enterkeyhint="done">

    <div class="field" data-field="priority">
      <span>Prioridad</span>
      <div class="prio-grid">${Object.entries(PRIORITIES).map(([k, p]) => `
        <button type="button" class="prio ${Number(t.priority) === Number(k) ? 'on' : ''}" style="--c:${p.color}" data-prio="${k}">
          <b><i></i>${esc(p.label)}</b><small>${PRIORITY_HINT[k]}</small>
        </button>`).join('')}
      </div>
    </div>

    <div class="field">
      <span>Duración</span>
      <div class="chips" data-estimates>
        ${ESTIMATES.map((m) => `<button type="button" class="chip ${Number(t.estimateMin) === m ? 'on' : ''}" data-est="${m}">${formatDuration(m)}</button>`).join('')}
        <input class="input" name="estimateCustom" type="number" inputmode="numeric" min="1" max="1440" placeholder="min" style="width:86px;min-height:36px;padding:6px 10px" value="${t.estimateMin && !ESTIMATES.includes(Number(t.estimateMin)) ? t.estimateMin : ''}">
      </div>
    </div>

    <div class="field">
      <span>Fecha</span>
      <div class="chips" data-dates>
        <button type="button" class="chip" data-quick="today">Hoy</button>
        <button type="button" class="chip" data-quick="tomorrow">Mañana</button>
        <button type="button" class="chip" data-quick="none">Sin fecha</button>
      </div>
      <input type="date" name="date" value="${t.date || ''}">
    </div>

    <div class="grid-2" data-timefields>
      <label class="field"><span>Empieza</span><input type="time" name="startTime" value="${t.startTime || ''}"></label>
      <label class="field"><span>Termina</span><input type="time" name="endTime" value="${t.endTime || ''}"></label>
    </div>
    <div data-planner></div>

    <div class="field">
      <span>Categoría</span>
      <div class="chips" data-cats>
        ${categories().map((c) => `<button type="button" class="chip ${t.categoryId === c.id ? 'on' : ''}" style="--c:${c.color}" data-cat="${c.id}"><i class="dot"></i>${esc(c.name)}</button>`).join('')}
      </div>
    </div>

    <div class="field" data-repeat-field>
      <span>Repetición</span>
      <div class="seg" data-rec>
        <button type="button" data-rec-type="none" class="${t.recurrence.type !== 'weekly' ? 'on' : ''}">Puntual</button>
        <button type="button" data-rec-type="weekly" class="${t.recurrence.type === 'weekly' ? 'on' : ''}">Se repite</button>
      </div>
      <div class="days ${t.recurrence.type === 'weekly' ? '' : 'hidden'}" data-days>
        ${DAY_SHORT.map((d, i) => `<button type="button" data-day="${i}" class="${t.recurrence.days.includes(i) ? 'on' : ''}" aria-label="${d}">${d}</button>`).join('')}
      </div>
    </div>

    <label class="field"><span>Asociar a un objetivo (opcional)</span>
      <select name="goalId">${goalOptions(t.goalId)}</select></label>

    <label class="switch-row"><div><b>Opcional</b><div class="hint">No cuenta en el porcentaje si no la haces</div></div>
      <span class="switch"><input type="checkbox" name="optional" ${t.optional ? 'checked' : ''}><i></i></span></label>

    <label class="field"><span>Descripción (opcional)</span>
      <textarea name="description" rows="2" placeholder="Notas, detalles…">${esc(t.description)}</textarea></label>

    <div data-errors></div>

    ${isNew ? '' : `<div class="stack">
      <button type="button" class="btn primary block" data-act="done">${icon('check')} ${isDone(t.id, occurrence) ? 'Marcar como pendiente' : 'Marcar como hecha'}</button>
      <button type="button" class="btn block" data-act="calendar">${icon('calendar')} Añadir al calendario</button>
      <div class="grid-2">
        <button type="button" class="btn" data-act="postpone">${icon('arrowR')} Posponer</button>
        ${t.recurrence.type === 'weekly' ? `<button type="button" class="btn" data-act="skip">${icon('coffee')} Hoy no</button>` : `<button type="button" class="btn" data-act="duplicate">${icon('copy')} Duplicar</button>`}
      </div>
      <button type="button" class="btn danger block" data-act="delete">${icon('trash')} Eliminar</button>
    </div>`}
  `;

  openSheet({
    title: isNew ? 'Nueva actividad' : 'Editar actividad',
    body,
    foot: `<button class="btn accent" data-save>${isNew ? 'Añadir' : 'Guardar'}</button>`,
    onMount(el, close) {
      const $ = (s) => el.querySelector(s);
      const $$ = (s) => [...el.querySelectorAll(s)];
      const f = (n) => el.querySelector(`[name="${n}"]`);

      const refreshDates = () => {
        const d = f('date').value;
        $$('[data-quick]').forEach((b) => b.classList.toggle('on',
          (b.dataset.quick === 'today' && d === today()) || (b.dataset.quick === 'tomorrow' && d === addDays(today(), 1)) || (b.dataset.quick === 'none' && !d)));
        $('[data-timefields]').classList.toggle('hidden', !d);
        $('[data-repeat-field]').classList.toggle('hidden', !d);
        refreshPlanner();
      };

      const refreshPlanner = () => {
        const d = f('date').value;
        const box = $('[data-planner]');
        if (!d) { box.innerHTML = ''; return; }
        const draft = { id: t.id, date: d, startTime: f('startTime').value, endTime: f('endTime').value };
        const conflicts = conflictsFor(draft);
        const slots = freeSlots(d, { excludeTaskId: t.id }).slice(0, 4);
        box.innerHTML = `${conflicts.length ? `<div class="notice">${icon('alert')}<div>Se solapa con: ${conflicts.map((c) => esc(c.label)).join(', ')}</div></div>` : ''}
          ${slots.length ? `<div class="hint" style="margin:2px 2px 6px">Huecos libres ${d === today() ? 'hoy' : formatLong(d)}:</div>
          <div class="chips">${slots.map((s) => `<button type="button" class="chip" data-slot="${s.start}">${s.label}</button>`).join('')}</div>` : ''}`;
        box.querySelectorAll('[data-slot]').forEach((b) => b.addEventListener('click', () => {
          const s = Number(b.dataset.slot);
          const dur = Number(t.estimateMin) || 60;
          const hh = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
          f('startTime').value = hh(s);
          f('endTime').value = hh(s + dur);
          refreshPlanner();
        }));
      };

      // Prioridad
      $$('[data-prio]').forEach((b) => b.addEventListener('click', () => {
        t.priority = Number(b.dataset.prio);
        $$('[data-prio]').forEach((x) => x.classList.toggle('on', x === b));
        $('[data-field="priority"]').classList.remove('invalid');
      }));

      // Tiempo estimado
      $$('[data-est]').forEach((b) => b.addEventListener('click', () => {
        const m = Number(b.dataset.est);
        t.estimateMin = Number(t.estimateMin) === m ? null : m;
        $$('[data-est]').forEach((x) => x.classList.toggle('on', Number(x.dataset.est) === Number(t.estimateMin)));
        f('estimateCustom').value = '';
        // Si ya hay hora de inicio, la de fin se calcula sola
        if (t.estimateMin && f('startTime').value) {
          const [h, mm] = f('startTime').value.split(':').map(Number);
          const end = Math.min(h * 60 + mm + t.estimateMin, 24 * 60 - 1);
          f('endTime').value = `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`;
          refreshPlanner();
        }
      }));
      f('estimateCustom').addEventListener('input', (e) => {
        t.estimateMin = e.target.value ? Number(e.target.value) : null;
        $$('[data-est]').forEach((x) => x.classList.toggle('on', Number(x.dataset.est) === Number(t.estimateMin)));
      });

      // Fechas
      $$('[data-quick]').forEach((b) => b.addEventListener('click', () => {
        const q = b.dataset.quick;
        f('date').value = q === 'today' ? today() : q === 'tomorrow' ? addDays(today(), 1) : '';
        if (q === 'none') { f('startTime').value = ''; f('endTime').value = ''; t.recurrence = { type: 'none', days: [] }; syncRec(); }
        refreshDates();
      }));
      f('date').addEventListener('change', refreshDates);
      const syncEstimateFromTimes = () => {
        const m = slotMinutes({ startTime: f('startTime').value, endTime: f('endTime').value });
        if (m && !t.estimateMin) {
          t.estimateMin = m;
          $$('[data-est]').forEach((x) => x.classList.toggle('on', Number(x.dataset.est) === m));
          if (!ESTIMATES.includes(m)) f('estimateCustom').value = m;
        }
        refreshPlanner();
      };
      f('startTime').addEventListener('change', syncEstimateFromTimes);
      f('endTime').addEventListener('change', syncEstimateFromTimes);

      // Categoría
      $$('[data-cat]').forEach((b) => b.addEventListener('click', () => {
        t.categoryId = t.categoryId === b.dataset.cat ? null : b.dataset.cat;
        $$('[data-cat]').forEach((x) => x.classList.toggle('on', x.dataset.cat === t.categoryId));
      }));

      // Repetición
      const syncRec = () => {
        $$('[data-rec-type]').forEach((x) => x.classList.toggle('on', x.dataset.recType === t.recurrence.type));
        $('[data-days]').classList.toggle('hidden', t.recurrence.type !== 'weekly');
        $$('[data-day]').forEach((x) => x.classList.toggle('on', t.recurrence.days.includes(Number(x.dataset.day))));
      };
      $$('[data-rec-type]').forEach((b) => b.addEventListener('click', () => {
        t.recurrence.type = b.dataset.recType;
        if (t.recurrence.type === 'weekly' && !t.recurrence.days.length) t.recurrence.days = [weekday(f('date').value || today())];
        syncRec();
      }));
      $$('[data-day]').forEach((b) => b.addEventListener('click', () => {
        const d = Number(b.dataset.day);
        const days = new Set(t.recurrence.days);
        days.has(d) ? days.delete(d) : days.add(d);
        t.recurrence.days = [...days];
        syncRec();
      }));

      const collect = () => ({
        ...t,
        title: f('title').value,
        date: f('date').value || null,
        startTime: f('startTime').value,
        endTime: f('endTime').value,
        goalId: f('goalId').value || null,
        optional: f('optional').checked,
        description: f('description').value,
      });

      const save = async () => {
        try {
          const saved = await saveTask(collect());
          close();
          toast(isNew ? 'Actividad añadida' : 'Cambios guardados', isNew && saved.date ? {
            action: 'Al calendario', onAction: () => exportTask(saved),
          } : {});
        } catch (err) {
          const msgs = err instanceof ValidationError ? err.errors : [err.message];
          $('[data-errors]').innerHTML = `<div class="errors">${msgs.map(esc).join('<br>')}</div>`;
          if (msgs.some((m) => m.includes('prioridad'))) {
            const pf = $('[data-field="priority"]');
            pf.classList.remove('invalid'); void pf.offsetWidth; pf.classList.add('invalid');
            pf.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        }
      };
      $('[data-save]').addEventListener('click', save);
      f('title').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); f('title').blur(); } });

      // Acciones de edición
      el.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', async () => {
        const act = b.dataset.act;
        if (act === 'calendar') exportTask(task);
        if (act === 'done') {
          const willBeDone = !isDone(task.id, occurrence);
          await setDone(store.get('tasks', task.id) || task, occurrence, willBeDone);
          close();
          toast(willBeDone ? '¡Hecha!' : 'Marcada como pendiente');
        }
        if (act === 'duplicate') { await saveTask({ ...collect(), id: newTask().id, calendarExportedAt: null, doneAt: null, createdAt: null }); close(); toast('Duplicada'); }
        if (act === 'skip') { await skipOccurrence(task, occurrence); close(); toast('Saltada por hoy. ¡Descansa!'); }
        if (act === 'postpone') {
          const base = occurrence || today();
          const nextMonday = addDays(startOfWeek(base), 7);
          const opts = [
            { label: 'Mañana', value: addDays(base, 1) },
            { label: 'En 2 días', value: addDays(base, 2) },
            { label: 'El próximo lunes', value: nextMonday },
          ];
          if (task.recurrence?.type !== 'weekly') opts.push({ label: 'Sin fecha (lista de tareas)', value: 'none' });
          const to = await choose('Posponer', opts);
          if (!to) return;
          if (to === 'none') await saveTask({ ...task, date: null, startTime: '', endTime: '' });
          else await postpone(task, occurrence, to);
          close();
          toast('Pospuesta, sin problema');
        }
        if (act === 'delete') {
          let mode = 'all';
          if (task.recurrence?.type === 'weekly') {
            mode = await choose('Eliminar actividad repetida', [
              { label: 'Dejar de repetir desde hoy', value: 'future' },
              { label: 'Eliminar por completo', value: 'all', style: 'danger' },
            ], 'El historial de días completados se conserva en ambos casos.');
            if (!mode) return;
          } else if (!(await confirmAction('¿Eliminar actividad?', 'Esta acción no se puede deshacer.', 'Eliminar'))) return;
          await deleteTask(task, mode, today());
          close();
          toast('Eliminada');
        }
      }));

      refreshDates();
      if (isNew) setTimeout(() => f('title').focus(), 350);
    },
  });
}

/** Exporta una tarea a Apple Calendar, avisando si ya se exportó antes */
export async function exportTask(task) {
  const fresh = store.get('tasks', task.id) || task;
  if (!fresh.date) { toast('Ponle una fecha para añadirla al calendario'); return; }
  if (fresh.calendarExportedAt) {
    const ok = await confirmAction('Ya la añadiste al calendario',
      'Si vuelves a añadirla puede aparecer duplicada en Apple Calendar. ¿Continuar?', 'Añadir de nuevo', 'primary');
    if (!ok) return;
  }
  const res = await shareICS(`${slug(fresh.title)}.ics`, [taskToEvent(fresh)], fresh.title);
  if (res !== 'cancelled') await markExported('tasks', [fresh]);
}

export const slug = (s) => (s || 'evento').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'evento';
