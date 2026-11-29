/** Formularios de Estudio y Hobbies: sesión (o rato) y asignaturas (o hobbies). */
import { store } from '../../core/store.js';
import { esc } from '../../core/utils.js';
import { addDays, formatDuration, today as todayIso } from '../../core/date.js';
import { ValidationError } from '../../core/validate.js';
import { icon } from '../components/icons.js';
import { openSheet, confirmAction, toast } from '../components/overlay.js';
import {
  subjects, saveSubject, deleteSubject, newSession, saveSession, deleteSession, sessionMinutes, subjectById, SUBJECT_PALETTE,
} from '../../domain/study.js';
import { conflictsFor } from '../../domain/planner.js';
import { studyToEvent, shareICS, markExported } from '../../domain/ics.js';
import { kindUI } from '../blockKinds.js';
import { openFocus } from '../focus.js';
import { kindOf } from '../../domain/study.js';

export function openStudyForm({ session, date, preset = {}, kind } = {}) {
  const isNew = !session;
  const k = session ? kindOf(session) : kind || preset.kind || 'study';
  const ui = kindUI(k);
  // Para hoy, la hora de inicio propuesta es la próxima media hora (luego basta con elegir la duración)
  const base = {};
  if (!session && !preset.start && (date || preset.date) === todayIso()) {
    const now = new Date();
    const m = Math.min(Math.ceil((now.getHours() * 60 + now.getMinutes()) / 30) * 30, 23 * 60);
    const hh = (x) => `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;
    base.start = hh(m); base.end = hh(Math.min(m + 60, 1439));
  }
  const s = structuredClone(session || newSession({ date, ...base, ...preset, kind: k }));
  const list = subjects(k);

  openSheet({
    title: isNew ? ui.newSession : ui.editSession,
    body: `
      <div class="field"><span>${ui.group}</span>
        ${list.length ? `<div class="chips">${list.map((x) => `<button type="button" class="chip ${s.subjectId === x.id ? 'on' : ''}" style="--c:${x.color}" data-subj="${x.id}"><i class="dot"></i>${esc(x.name)}</button>`).join('')}</div>`
          : `<div class="hint">${ui.noGroups}</div>`}
      </div>
      <input class="input" name="topic" placeholder="${ui.topicPlaceholder}" value="${esc(s.topic || '')}" maxlength="80">
      <label class="field"><span>Fecha</span><input type="date" name="date" value="${s.date}"></label>
      <div class="grid-2">
        <label class="field"><span>Empieza</span><input type="time" name="start" value="${s.start}"></label>
        <label class="field"><span>Termina</span><input type="time" name="end" value="${s.end}"></label>
      </div>
      <div class="chips" data-durs>${[30, 60, 120, 480].map((m) => `<button type="button" class="chip" data-dur="${m}">${formatDuration(m)}</button>`).join('')}</div>
      <div class="hint" data-summary></div>
      <div data-conflicts></div>
      <label class="switch-row"><div><b>Completada</b><div class="hint">${ui.doneHint}</div></div>
        <span class="switch"><input type="checkbox" name="done" ${s.done ? 'checked' : ''}><i></i></span></label>
      <label class="field"><span>Notas</span><textarea name="notes" rows="2" placeholder="Qué repasar, dudas…">${esc(s.notes || '')}</textarea></label>
      <div data-errors></div>
      ${isNew ? '' : `<button type="button" class="btn primary block" data-act="focus">${icon('clock')} Empezar concentración</button>
      <div class="grid-2">
        <button type="button" class="btn" data-act="dup">${icon('copy')} Repetir mañana</button>
        <button type="button" class="btn" data-act="cal">${icon('calendar')} Al calendario</button></div>
        <button type="button" class="btn danger block" data-act="del">${icon('trash')} Eliminar</button>`}
    `,
    foot: `<button class="btn accent" data-save>${isNew ? ui.addSession : 'Guardar'}</button>`,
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
      // Duraciones rápidas: la hora de fin se calcula desde la de inicio (como mucho hasta medianoche)
      const markDur = () => {
        const cur = read();
        const mins = cur.start && cur.end ? sessionMinutes(cur) : 0;
        el.querySelectorAll('[data-dur]').forEach((x) => x.classList.toggle('on', Number(x.dataset.dur) === mins));
      };
      el.querySelectorAll('[data-dur]').forEach((b) => b.addEventListener('click', () => {
        const [h, mm] = f('start').value.split(':').map(Number);
        const end = Math.min(h * 60 + mm + Number(b.dataset.dur), 24 * 60);
        f('end').value = end >= 1440 ? '00:00' : `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`;
        refresh(); markDur();
      }));
      ['start', 'end'].forEach((n) => f(n).addEventListener('change', markDur));
      markDur();
      el.querySelectorAll('[data-subj]').forEach((b) => b.addEventListener('click', () => {
        s.subjectId = s.subjectId === b.dataset.subj ? null : b.dataset.subj;
        el.querySelectorAll('[data-subj]').forEach((x) => x.classList.toggle('on', x.dataset.subj === s.subjectId));
      }));
      el.querySelector('[data-save]').addEventListener('click', async () => {
        try { await saveSession(read()); close(); toast(isNew ? 'Añadido a tu día' : 'Guardado'); } catch (err) {
          const msgs = err instanceof ValidationError ? err.errors : [err.message];
          el.querySelector('[data-errors]').innerHTML = `<div class="errors">${msgs.map(esc).join('<br>')}</div>`;
        }
      });
      el.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', async () => {
        const a = b.dataset.act;
        if (a === 'dup') { await saveSession({ ...read(), id: newSession().id, createdAt: null, date: addDays(f('date').value, 1), done: false, doneAt: null, calendarExportedAt: null }); close(); toast('Repetida mañana'); }
        if (a === 'cal') exportStudy([store.get('studySessions', s.id)]);
        if (a === 'focus') { close(); setTimeout(() => openFocus({ session: store.get('studySessions', s.id) || s }), 300); }
        if (a === 'del' && await confirmAction('¿Eliminar?', '', 'Eliminar')) { await deleteSession(s.id); close(); toast('Eliminado'); }
      }));
    },
  });
}

export async function exportStudy(list, filename = 'estudio.ics') {
  const sessions = list.filter(Boolean);
  if (!sessions.length) { toast('No hay nada que exportar'); return; }
  const already = sessions.filter((x) => x.calendarExportedAt).length;
  if (already && !(await confirmAction('Algunos ya se exportaron', `${already} de ${sessions.length} podrían duplicarse en el calendario.`, 'Exportar igualmente', 'primary'))) return;
  const res = await shareICS(filename, sessions.map((x) => studyToEvent(x, subjectById(x.subjectId)?.name)), kindUI(kindOf(sessions[0])).calendarName);
  if (res !== 'cancelled') await markExported('studySessions', sessions);
}

const HOBBY_PALETTE = ['#2EC4C4', '#2ECC8F', '#FF7A59', '#E8C25A', '#FF5C8A', '#9B7BFF', '#4C8DFF', '#8A94A6'];

export function openSubjectForm(subject, kind = 'study') {
  const k = subject ? kindOf(subject) : kind;
  const ui = kindUI(k);
  const s = subject ? { ...subject } : { kind: k, name: '', color: (k === 'hobby' ? HOBBY_PALETTE : SUBJECT_PALETTE)[subjects(k).length % SUBJECT_PALETTE.length], weeklyTargetMin: 0 };
  openSheet({
    title: subject ? ui.editGroup : ui.newGroup,
    body: `<input class="input" name="name" value="${esc(s.name)}" placeholder="${ui.groupPlaceholder}" maxlength="60">
      <div class="chips">${SUBJECT_PALETTE.map((p) => `<button type="button" class="chip ${s.color === p ? 'on' : ''}" style="--c:${p}" data-color="${p}"><i class="dot"></i></button>`).join('')}</div>
      <label class="field"><span>Objetivo semanal (horas, opcional)</span>
        <input type="number" inputmode="decimal" name="hours" min="0" step="0.5" value="${s.weeklyTargetMin ? s.weeklyTargetMin / 60 : ''}" placeholder="Ej. 3"></label>
      <div data-errors></div>
      ${subject ? `<button type="button" class="btn danger" data-del>${icon('trash')} Eliminar</button>` : ''}`,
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
        if (await confirmAction(`¿Eliminar «${subject.name}»?`, ui.deleteGroupMsg, 'Eliminar')) { await deleteSubject(subject.id); close(); }
      });
      if (!subject) setTimeout(() => el.querySelector('[name="name"]').focus(), 350);
    },
  });
}
