/** Formulario de objetivos semanales, mensuales y anuales. */
import { esc } from '../../core/utils.js';
import { periodKey, formatPeriod } from '../../core/date.js';
import { ValidationError } from '../../core/validate.js';
import { icon } from '../components/icons.js';
import { openSheet, confirmAction, toast } from '../components/overlay.js';
import { categories } from '../../domain/categories.js';
import { newGoal, saveGoal, deleteGoal, moveToNext, newStep, parentCandidates, PERIODS } from '../../domain/goals.js';

export function openGoalForm({ goal, period = 'month', key, parentId = null } = {}) {
  const isNew = !goal;
  const g = structuredClone(goal || newGoal({ period, periodKey: key || periodKey(period), parentId }));

  const parentSelect = () => {
    const list = parentCandidates(g.period);
    if (!list.length) return '';
    return `<label class="field"><span>Forma parte de (opcional)</span>
      <select name="parentId"><option value="">Ninguno</option>${list.map((p) =>
        `<option value="${p.id}" ${p.id === g.parentId ? 'selected' : ''}>${esc(p.title)} · ${esc(formatPeriod(p.period, p.periodKey))}</option>`).join('')}</select></label>`;
  };

  const stepsHtml = () => (g.steps || []).map((s) => `<div class="row" data-step="${s.id}">
      <input class="input grow" value="${esc(s.title)}" data-step-title="${s.id}" style="min-height:40px;padding:8px 12px">
      <button type="button" class="icon-btn" data-step-del="${s.id}" aria-label="Quitar">${icon('x')}</button></div>`).join('');

  openSheet({
    title: isNew ? 'Nuevo objetivo' : 'Editar objetivo',
    body: `
      <input class="input title-input" name="title" placeholder="¿Qué quieres conseguir?" value="${esc(g.title)}" maxlength="120">
      <div class="field"><span>Periodo</span>
        <div class="seg" data-period>${Object.entries(PERIODS).map(([p, info]) => `<button type="button" data-p="${p}" class="${g.period === p ? 'on' : ''}">${info.label}</button>`).join('')}</div>
        <div class="hint" data-period-label>${esc(formatPeriod(g.period, g.periodKey))}</div>
      </div>
      <div data-parent>${parentSelect()}</div>
      <div class="field"><span>Tipo de seguimiento</span>
        <div class="seg" data-kind>
          <button type="button" data-k="simple" class="${g.kind === 'simple' ? 'on' : ''}">Conseguido / no</button>
          <button type="button" data-k="numeric" class="${g.kind === 'numeric' ? 'on' : ''}">Cuantificable</button>
          <button type="button" data-k="steps" class="${g.kind === 'steps' ? 'on' : ''}">Por pasos</button>
        </div>
      </div>
      <div data-kind-numeric class="${g.kind === 'numeric' ? '' : 'hidden'}">
        <div class="grid-2">
          <label class="field"><span>Meta</span><input type="number" inputmode="decimal" name="target" min="1" value="${g.target ?? ''}" placeholder="Ej. 12"></label>
          <label class="field"><span>Unidad</span><input name="unit" value="${esc(g.unit || '')}" placeholder="libros, km, sesiones…"></label>
        </div>
        <div class="hint" style="margin-top:6px">Las actividades asociadas a este objetivo suman automáticamente al completarlas.</div>
      </div>
      <div data-kind-steps class="field ${g.kind === 'steps' ? '' : 'hidden'}"><span>Pasos</span>
        <div class="stack" data-steps>${stepsHtml()}</div>
        <div class="row"><input class="input grow" name="newStep" placeholder="Añadir paso…" enterkeyhint="done"><button type="button" class="btn small" data-add-step>${icon('plus')}</button></div>
      </div>
      <div class="field"><span>Categoría</span>
        <div class="chips">${categories().map((c) => `<button type="button" class="chip ${g.categoryId === c.id ? 'on' : ''}" style="--c:${c.color}" data-cat="${c.id}"><i class="dot"></i>${esc(c.name)}</button>`).join('')}</div>
      </div>
      <label class="field"><span>Fecha límite (opcional)</span><input type="date" name="deadline" value="${g.deadline || ''}"></label>
      <label class="switch-row"><div><b>Hito personal</b><div class="hint">Al conseguirlo ganarás una medalla con su nombre</div></div>
        <span class="switch"><input type="checkbox" name="milestone" ${g.milestone ? 'checked' : ''}><i></i></span></label>
      <label class="switch-row"><div><b>Sin presión</b><div class="hint">Objetivo opcional, solo si surge</div></div>
        <span class="switch"><input type="checkbox" name="optional" ${g.optional ? 'checked' : ''}><i></i></span></label>
      <label class="field"><span>Descripción</span><textarea name="description" rows="2">${esc(g.description || '')}</textarea></label>
      <div data-errors></div>
      ${isNew ? '' : `<div class="grid-2">
        <button type="button" class="btn" data-act="next">${icon('arrowR')} Al siguiente periodo</button>
        <button type="button" class="btn danger" data-act="delete">${icon('trash')} Eliminar</button></div>`}
    `,
    foot: `<button class="btn accent" data-save>${isNew ? 'Crear objetivo' : 'Guardar'}</button>`,
    onMount(el, close) {
      const $ = (s) => el.querySelector(s);
      const $$ = (s) => [...el.querySelectorAll(s)];
      const f = (n) => el.querySelector(`[name="${n}"]`);

      const readSteps = () => {
        g.steps = (g.steps || []).map((s) => ({ ...s, title: el.querySelector(`[data-step-title="${s.id}"]`)?.value ?? s.title })).filter((s) => s.title.trim());
      };
      const renderSteps = () => {
        $('[data-steps]').innerHTML = stepsHtml();
        $$('[data-step-del]').forEach((b) => b.addEventListener('click', () => { readSteps(); g.steps = g.steps.filter((s) => s.id !== b.dataset.stepDel); renderSteps(); }));
      };
      const addStep = () => {
        const v = f('newStep').value.trim();
        if (!v) return;
        readSteps();
        g.steps = [...(g.steps || []), newStep(v)];
        f('newStep').value = '';
        renderSteps();
        f('newStep').focus();
      };
      renderSteps();
      $('[data-add-step]').addEventListener('click', addStep);
      f('newStep').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addStep(); } });

      $$('[data-p]').forEach((b) => b.addEventListener('click', () => {
        if (g.period !== b.dataset.p) { g.period = b.dataset.p; g.periodKey = periodKey(g.period); g.parentId = null; }
        $$('[data-p]').forEach((x) => x.classList.toggle('on', x === b));
        $('[data-period-label]').textContent = formatPeriod(g.period, g.periodKey);
        $('[data-parent]').innerHTML = parentSelect();
      }));
      $$('[data-k]').forEach((b) => b.addEventListener('click', () => {
        g.kind = b.dataset.k;
        $$('[data-k]').forEach((x) => x.classList.toggle('on', x === b));
        $('[data-kind-numeric]').classList.toggle('hidden', g.kind !== 'numeric');
        $('[data-kind-steps]').classList.toggle('hidden', g.kind !== 'steps');
      }));
      $$('[data-cat]').forEach((b) => b.addEventListener('click', () => {
        g.categoryId = g.categoryId === b.dataset.cat ? null : b.dataset.cat;
        $$('[data-cat]').forEach((x) => x.classList.toggle('on', x.dataset.cat === g.categoryId));
      }));

      $('[data-save]').addEventListener('click', async () => {
        readSteps();
        try {
          await saveGoal({
            ...g,
            title: f('title').value,
            target: f('target').value,
            unit: f('unit').value,
            parentId: f('parentId')?.value || null,
            deadline: f('deadline').value || null,
            milestone: f('milestone').checked,
            optional: f('optional').checked,
            description: f('description').value,
          });
          close();
          toast(isNew ? 'Objetivo creado' : 'Objetivo guardado');
        } catch (err) {
          const msgs = err instanceof ValidationError ? err.errors : [err.message];
          $('[data-errors]').innerHTML = `<div class="errors">${msgs.map(esc).join('<br>')}</div>`;
        }
      });

      el.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', async () => {
        if (b.dataset.act === 'next') { await moveToNext(goal); close(); toast('Movido al siguiente periodo'); }
        if (b.dataset.act === 'delete' && await confirmAction('¿Eliminar objetivo?', 'Las actividades y subobjetivos vinculados se conservan.', 'Eliminar')) {
          await deleteGoal(goal); close(); toast('Objetivo eliminado');
        }
      }));
      if (isNew) setTimeout(() => f('title').focus(), 350);
    },
  });
}
