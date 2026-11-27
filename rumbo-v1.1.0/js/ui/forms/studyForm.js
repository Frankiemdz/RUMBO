/** Formularios del módulo «Estudio»: sesión y asignaturas. */
import { store } from '../../core/store.js';
import { esc } from '../../core/utils.js';
import { addDays, formatDuration } from '../../core/date.js';
import { ValidationError } from '../../core/validate.js';
import { icon } from '../components/icons.js';
import { openSheet, confirmAction, toast } from '../components/overlay.js';
import {
  subjects, saveSubject, deleteSubject, newSession, saveSession, deleteSession, sessionMinutes, subjectById, SUBJECT_PALETTE,
} from '../../domain/study.js';
import { conflictsFor } from '../../domain/planner.js';
import { studyToEvent, shareICS, markExported } from '../../domain/ics.js';

export function openStudyForm({ session, date, preset = {} } = {}) {
  const isNew = !session;
  const s = structuredClone(session || newSession({ date, ...preset }));
  const list = subjects();

  openSheet({
    title: isNew ? 'Nueva sesión de estudio' : 'Sesión de estudio',
    body: `
      <div class="field"><span>Asignatura</span>
        ${list.length ? `<div class="chips">${list.map((x) => `<button type="button" class="chip ${s.subjectId === x.id ? 'on' : ''}" style="--c:${x.color}" data-subj="${x.id}"><i class="dot"></i>${esc(x.name)}</button>`).join('')}</div>`
          : '<div class="hint">Aún no tienes asignaturas. Puedes crearlas en Estudio → Asignaturas.</div>'}
      </div>
      <input class="input" name="topic" placeholder="Tema (opcional): p. ej. UD2 · hilos" value="${esc(s.topic || '')}" maxlength="80">
      <label class="field"><span>Fecha</span><input type="date" name="date" value="${s.date}"></label>
      <div class="grid-2">
        <label class="field"><span>Empieza</span><input type="time" name="start" value="${s.start}"></label>
        <label class="field"><span>Termina</span><input type="time" name="end" value="${s.end}"></label>
      </div>
      <div class="hint" data-summary></div>
      <div data-conflicts></div>
      <label class="switch-row"><div><b>Completada</b><div class="hint">Suma a tus horas de estudio y a tu racha</div></div>
        <span class="switch"><input type="checkbox" name="done" ${s.done ? 'checked' : ''}><i></i></span></label>
      <label class="field"><span>Notas</span><textarea name="notes" rows="2" placeholder="Qué repasar, dudas…">${esc(s.notes || '')}</textarea></label>
      <div data-errors></div>
      ${isNew ? '' : `<div class="grid-2">
        <button type="button" class="btn" data-act="dup">${icon('copy')} Repetir mañana</button>
        <button type="button" class="btn" data-act="cal">${icon('calendar')} Al calendario</button></div>
        <button type="button" class="btn danger block" data-act="del">${icon('trash')} Eliminar sesión</button>`}
    `,
    foot: `<button class="btn accent" data-save>${isNew ? 'Añadir sesión' : 'Guardar'}</button>`,
    onMount(el, close) {
      const f = (n) => el.querySelector(`[name="${n}"]`);
      const read = () => ({ ...s, date: f('date').value, start: f('start').value, end: f('end').value, topic: f('topic').value, notes: f('notes').value, done: f('done').checked, doneAt: f('done').checked ? s.doneAt || Date.now() : null });
      const refresh = () => {
        const cur = read();
        el.querySelector('[data-summary]').textContent = cur.start && cur.end ? formatDuration(sessionMinutes(cur)) : '';
        const c = conflictsFor({ id: s.id, date: cur.date, startTime: cur.start, endTime: cur.end });
        el.querySelector('[data-conflicts]').innerHTML = c.length ? `<div class="notice">${icon('alert')}<div>Se solapa con: ${c.map((x) => esc(x.label)).join(', ')}</div></div>` : '';
      };
      ['date', 'start', 'end'].forEach((n) => f(n).addEventListener('change', refresh));
      refresh();
      el.querySelectorAll('[data-subj]').forEach((b) => b.addEventListener('click', () => {
        s.subjectId = s.subjectId === b.dataset.subj ? null : b.dataset.subj;
        el.querySelectorAll('[data-subj]').forEach((x) => x.classList.toggle('on', x.dataset.subj === s.subjectId));
      }));
      el.querySelector('[data-save]').addEventListener('click', async () => {
        try { await saveSession(read()); close(); toast(isNew ? 'Sesión añadida' : 'Sesión guardada'); } catch (err) {
          const msgs = err instanceof ValidationError ? err.errors : [err.message];
          el.querySelector('[data-errors]').innerHTML = `<div class="errors">${msgs.map(esc).join('<br>')}</div>`;
        }
      });
      el.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', async () => {
        const a = b.dataset.act;
        if (a === 'dup') { await saveSession({ ...read(), id: newSession().id, createdAt: null, date: addDays(f('date').value, 1), done: false, doneAt: null, calendarExportedAt: null }); close(); toast('Repetida mañana'); }
        if (a === 'cal') exportStudy([store.get('studySessions', s.id)]);
        if (a === 'del' && await confirmAction('¿Eliminar sesión?', '', 'Eliminar')) { await deleteSession(s.id); close(); toast('Sesión eliminada'); }
      }));
    },
  });
}

export async function exportStudy(list, filename = 'estudio.ics') {
  const sessions = list.filter(Boolean);
  if (!sessions.length) { toast('No hay sesiones que exportar'); return; }
  const already = sessions.filter((x) => x.calendarExportedAt).length;
  if (already && !(await confirmAction('Algunas sesiones ya se exportaron', `${already} de ${sessions.length} podrían duplicarse en el calendario.`, 'Exportar igualmente', 'primary'))) return;
  const res = await shareICS(filename, sessions.map((x) => studyToEvent(x, subjectById(x.subjectId)?.name)), 'Estudio');
  if (res !== 'cancelled') await markExported('studySessions', sessions);
}

export function openSubjectForm(subject) {
  const s = subject ? { ...subject } : { name: '', color: SUBJECT_PALETTE[subjects().length % SUBJECT_PALETTE.length], weeklyTargetMin: 0 };
  openSheet({
    title: subject ? 'Editar asignatura' : 'Nueva asignatura',
    body: `<input class="input" name="name" value="${esc(s.name)}" placeholder="Nombre (p. ej. Acceso a Datos)" maxlength="60">
      <div class="chips">${SUBJECT_PALETTE.map((p) => `<button type="button" class="chip ${s.color === p ? 'on' : ''}" style="--c:${p}" data-color="${p}"><i class="dot"></i></button>`).join('')}</div>
      <label class="field"><span>Objetivo semanal (horas, opcional)</span>
        <input type="number" inputmode="decimal" name="hours" min="0" step="0.5" value="${s.weeklyTargetMin ? s.weeklyTargetMin / 60 : ''}" placeholder="Ej. 3"></label>
      <div data-errors></div>
      ${subject ? `<button type="button" class="btn danger" data-del>${icon('trash')} Eliminar asignatura</button>` : ''}`,
    foot: '<button class="btn accent" data-save>Guardar</button>',
    onMount(el, close) {
      el.querySelectorAll('[data-color]').forEach((b) => b.addEventListener('click', () => {
        s.color = b.dataset.color;
        el.querySelectorAll('[data-color]').forEach((x) => x.classList.toggle('on', x === b));
      }));
      el.querySelector('[data-save]').addEventListener('click', async () => {
        try {
          await saveSubject({ ...s, name: el.querySelector('[name="name"]').value, weeklyTargetMin: (Number(el.querySelector('[name="hours"]').value) || 0) * 60 });
          close();
        } catch (err) { el.querySelector('[data-errors]').innerHTML = `<div class="errors">${esc(err.message)}</div>`; }
      });
      el.querySelector('[data-del]')?.addEventListener('click', async () => {
        if (await confirmAction('¿Eliminar asignatura?', 'Sus sesiones se conservan, sin asignatura.', 'Eliminar')) { await deleteSubject(subject.id); close(); }
      });
      if (!subject) setTimeout(() => el.querySelector('[name="name"]').focus(), 350);
    },
  });
}
