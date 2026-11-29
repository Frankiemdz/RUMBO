/** Formularios del módulo «Mi trabajo»: turno, plantillas y entrada rápida. */
import { store } from '../../core/store.js';
import { esc } from '../../core/utils.js';
import { addDays, formatShort, formatLong, startOfWeek, weekDates, formatDuration, DAY_NAMES, weekday } from '../../core/date.js';
import { ValidationError } from '../../core/validate.js';
import { icon } from '../components/icons.js';
import { openSheet, confirmAction, toast } from '../components/overlay.js';
import {
  SHIFT_TYPES, newShift, saveShift, deleteShift, copyShiftTo, templates, saveTemplate, deleteTemplate,
  inferType, shiftMinutes, saveShifts, setDaysOff, clearDates, habitualStarts, habitualShift, saveHabitual,
} from '../../domain/shifts.js';
import { parseSchedule } from '../../domain/shiftParser.js';
import { shiftToEvent, shareICS, markExported } from '../../domain/ics.js';

const typeSeg = (type) => `<div class="seg" data-types>${Object.entries(SHIFT_TYPES).map(([k, t]) =>
  `<button type="button" data-type="${k}" class="${type === k ? 'on' : ''}">${t.label}</button>`).join('')}</div>`;

/** Bloque de horas de entrada habituales (solo al crear un turno) */
function habitualBlock() {
  const { starts, suggested } = habitualStarts();
  const { hours, breakMin } = store.settings.work;
  if (!starts.length) {
    return `<div class="habit-box"><div class="grow"><b>Añade en dos toques</b><div class="hint">Guarda tus horas de entrada habituales y los turnos se crearán solos.</div></div>
      <button type="button" class="btn small" data-habit-config>${icon('settings')} Configurar</button></div>`;
  }
  return `<div class="habit-box">
    <div class="row between" style="width:100%"><b>${suggested ? 'Tus entradas más repetidas' : 'Entrada habitual'}</b>
      <button type="button" class="hint" data-habit-config style="color:var(--blue)">Cambiar</button></div>
    <div class="habit-starts">${starts.map((st) => `<button type="button" class="habit-start" data-habit="${st}">${st}</button>`).join('')}</div>
    <div class="habit-confirm hidden" data-habit-confirm></div>
    <div class="hint">${formatDuration(Math.round(hours * 60))} de trabajo${breakMin ? ` + ${breakMin} min de pausa` : ''} por turno</div>
  </div>`;
}

export function openShiftForm({ shift, date, preset = {} } = {}) {
  const isNew = !shift;
  const s = structuredClone(shift || newShift({ date, ...preset }));
  let typeTouched = !isNew;
  const tpls = templates();
  const copyDates = Array.from({ length: 14 }, (_, i) => addDays(startOfWeek(s.date), i)).filter((d) => d !== s.date);
  const selected = new Set();

  openSheet({
    title: isNew ? 'Nuevo turno' : 'Editar turno',
    body: `
      ${isNew ? habitualBlock() : ''}
      ${tpls.length ? `<div class="field"><span>Plantillas</span><div class="chips">${tpls.map((t) =>
        `<button type="button" class="chip" style="--c:${SHIFT_TYPES[t.type]?.color}" data-tpl="${t.id}"><i class="dot"></i>${esc(t.name)} · ${t.start}–${t.end}</button>`).join('')}</div></div>` : ''}
      <label class="field"><span>Fecha</span><input type="date" name="date" value="${s.date}"></label>
      <div class="grid-2">
        <label class="field"><span>Entrada</span><input type="time" name="start" value="${s.start}"></label>
        <label class="field"><span>Salida</span><input type="time" name="end" value="${s.end}"></label>
      </div>
      <div class="hint" data-summary></div>
      <label class="field"><span>Pausa (minutos)</span><input type="number" inputmode="numeric" name="breakMin" min="0" max="600" value="${s.breakMin || 0}"></label>
      <div class="field"><span>Tipo de turno</span>${typeSeg(s.type)}</div>
      <label class="field"><span>Notas</span><textarea name="notes" rows="2" placeholder="Tienda, compañeros, tareas…">${esc(s.notes || '')}</textarea></label>
      <div data-errors></div>
      <button type="button" class="btn ghost" data-save-tpl>${icon('layers')} Guardar como plantilla</button>
      ${isNew ? `<div class="grid-2">
        <button type="button" class="btn" data-off="rest">${icon('moon')} Día libre</button>
        <button type="button" class="btn" data-off="vacation">${icon('plane')} Vacaciones</button></div>` : `
      <div class="field"><span>Copiar este turno a otros días</span>
        <div class="chips" data-copy>${copyDates.map((d) => `<button type="button" class="chip" data-d="${d}">${formatShort(d)}</button>`).join('')}</div>
        <button type="button" class="btn small" data-copy-go disabled>${icon('copy')} Copiar a los días elegidos</button>
      </div>
      <div class="grid-2">
        <button type="button" class="btn" data-act="dup">${icon('copy')} Duplicar mañana</button>
        <button type="button" class="btn" data-act="cal">${icon('calendar')} Al calendario</button>
      </div>
      <button type="button" class="btn danger block" data-act="del">${icon('trash')} Eliminar turno</button>`}
    `,
    foot: `<button class="btn accent" data-save>${isNew ? 'Añadir turno' : 'Guardar'}</button>`,
    onMount(el, close) {
      const $ = (q) => el.querySelector(q);
      const $$ = (q) => [...el.querySelectorAll(q)];
      const f = (n) => el.querySelector(`[name="${n}"]`);
      const read = () => ({ ...s, date: f('date').value, start: f('start').value, end: f('end').value, breakMin: Number(f('breakMin').value) || 0, notes: f('notes').value });
      const setType = (t) => { s.type = t; $$('[data-type]').forEach((b) => b.classList.toggle('on', b.dataset.type === t)); };
      const summary = () => {
        const cur = read();
        if (!cur.start || !cur.end || cur.start === cur.end) { $('[data-summary]').textContent = ''; return; }
        if (!typeTouched) setType(inferType(cur.start, cur.end));
        const night = cur.end <= cur.start;
        $('[data-summary]').textContent = `${formatDuration(shiftMinutes(cur))} de trabajo${night ? ' · termina al día siguiente' : ''}`;
      };
      ['start', 'end', 'breakMin'].forEach((n) => f(n).addEventListener('input', summary));
      $$('[data-type]').forEach((b) => b.addEventListener('click', () => { typeTouched = true; setType(b.dataset.type); }));
      $$('[data-tpl]').forEach((b) => b.addEventListener('click', () => {
        const t = store.get('shiftTemplates', b.dataset.tpl);
        f('start').value = t.start; f('end').value = t.end; f('breakMin').value = t.breakMin || 0;
        typeTouched = true; setType(t.type); summary();
      }));
      summary();

      // ---- Horario habitual: tocar una hora → «¿Turno de X h?» → Sí guarda / No permite ajustar ----
      $$('[data-habit-config]').forEach((b) => b.addEventListener('click', () => openHabitualForm()));
      $$('[data-habit]').forEach((b) => b.addEventListener('click', () => {
        const proposal = habitualShift(f('date').value, b.dataset.habit);
        $$('[data-habit]').forEach((x) => x.classList.toggle('on', x === b));
        const box = $('[data-habit-confirm]');
        box.classList.remove('hidden');
        box.innerHTML = `<div class="q">¿Turno de ${formatDuration(shiftMinutes(proposal))}?</div>
          <div class="hint tnum">${proposal.start} → ${proposal.end}${proposal.end <= proposal.start ? ' (+1 día)' : ''}${proposal.breakMin ? ` · pausa ${proposal.breakMin} min` : ''}</div>
          <div class="grid-2" style="margin-top:10px">
            <button type="button" class="btn primary" data-habit-yes>Sí, añadir</button>
            <button type="button" class="btn" data-habit-no>No, ajustar</button>
          </div>`;
        box.querySelector('[data-habit-yes]').addEventListener('click', async () => {
          try {
            const saved = await saveShift({ ...proposal, notes: f('notes').value });
            close();
            toast(`Turno ${saved.start}–${saved.end} añadido`, { action: 'Deshacer', onAction: () => deleteShift(saved.id) });
          } catch (e) { showErr(e); }
        });
        box.querySelector('[data-habit-no]').addEventListener('click', () => {
          f('start').value = proposal.start; f('end').value = proposal.end; f('breakMin').value = proposal.breakMin;
          typeTouched = false; summary();
          box.classList.add('hidden');
          f('end').scrollIntoView({ behavior: 'smooth', block: 'center' });
          f('end').focus(); // en el iPhone abre directamente la rueda de la hora
        });
      }));
      $$('[data-off]').forEach((b) => b.addEventListener('click', async () => {
        await setDaysOff([f('date').value], b.dataset.off);
        close();
        toast(b.dataset.off === 'vacation' ? 'Marcado como vacaciones' : 'Marcado como día libre');
      }));

      const showErr = (err) => {
        const msgs = err instanceof ValidationError ? err.errors : [err.message];
        $('[data-errors]').innerHTML = `<div class="errors">${msgs.map(esc).join('<br>')}</div>`;
      };
      $('[data-save]').addEventListener('click', async () => {
        try { await saveShift(read()); close(); toast(isNew ? 'Turno añadido' : 'Turno guardado'); } catch (e) { showErr(e); }
      });
      $('[data-save-tpl]').addEventListener('click', async () => {
        const cur = read();
        const name = prompt('Nombre de la plantilla', `${SHIFT_TYPES[s.type].label} ${cur.start}-${cur.end}`);
        if (!name) return;
        try { await saveTemplate({ name, start: cur.start, end: cur.end, breakMin: cur.breakMin, type: s.type }); toast('Plantilla guardada'); } catch (e) { showErr(e); }
      });
      $$('[data-copy] [data-d]').forEach((b) => b.addEventListener('click', () => {
        selected.has(b.dataset.d) ? selected.delete(b.dataset.d) : selected.add(b.dataset.d);
        b.classList.toggle('on');
        $('[data-copy-go]').disabled = !selected.size;
      }));
      $('[data-copy-go]')?.addEventListener('click', async () => {
        await copyShiftTo(read(), [...selected]); close(); toast(`Copiado a ${selected.size} día(s)`);
      });
      el.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', async () => {
        const a = b.dataset.act;
        if (a === 'dup') { await copyShiftTo(read(), [addDays(f('date').value, 1)]); close(); toast('Duplicado al día siguiente'); }
        if (a === 'cal') exportShifts([store.get('shifts', s.id)]);
        if (a === 'del' && await confirmAction('¿Eliminar turno?', '', 'Eliminar')) { await deleteShift(s.id); close(); toast('Turno eliminado'); }
      }));
    },
  });
}

/** Ajustes del horario habitual: horas de entrada, horas de trabajo y pausa */
export function openHabitualForm() {
  const w = store.settings.work;
  const starts = [...(w.starts || []), '', '', ''].slice(0, 3);
  openSheet({
    title: 'Mi horario habitual',
    body: `<p class="hint" style="margin:0">Al añadir un turno solo tendrás que tocar la hora de entrada y confirmar.</p>
      <div class="field"><span>Horas de entrada (hasta 3)</span>
        <div class="grid-3">${starts.map((st, i) => `<input type="time" class="input" name="s${i}" value="${st}">`).join('')}</div></div>
      <div class="field"><span>Horas de trabajo por turno</span>
        <div class="chips">${[4, 6, 7, 8, 9].map((h) => `<button type="button" class="chip ${Number(w.hours) === h ? 'on' : ''}" data-h="${h}">${h} h</button>`).join('')}
          <input type="number" class="input" name="hours" step="0.5" min="0.5" max="16" value="${w.hours}" style="width:80px;min-height:36px;padding:6px 10px"></div></div>
      <div class="field"><span>Pausa</span>
        <div class="chips">${[0, 15, 30, 45, 60].map((m) => `<button type="button" class="chip ${Number(w.breakMin) === m ? 'on' : ''}" data-b="${m}">${m ? `${m} min` : 'Sin pausa'}</button>`).join('')}</div></div>
      <div data-errors></div>`,
    foot: '<button class="btn accent" data-save>Guardar</button>',
    onMount(el, close) {
      let breakMin = Number(w.breakMin) || 0;
      const hoursInput = el.querySelector('[name="hours"]');
      el.querySelectorAll('[data-h]').forEach((b) => b.addEventListener('click', () => {
        hoursInput.value = b.dataset.h;
        el.querySelectorAll('[data-h]').forEach((x) => x.classList.toggle('on', x === b));
      }));
      hoursInput.addEventListener('input', () => el.querySelectorAll('[data-h]').forEach((x) => x.classList.toggle('on', x.dataset.h === hoursInput.value)));
      el.querySelectorAll('[data-b]').forEach((b) => b.addEventListener('click', () => {
        breakMin = Number(b.dataset.b);
        el.querySelectorAll('[data-b]').forEach((x) => x.classList.toggle('on', x === b));
      }));
      el.querySelector('[data-save]').addEventListener('click', async () => {
        const hours = Number(hoursInput.value);
        if (!(hours > 0 && hours <= 16)) { el.querySelector('[data-errors]').innerHTML = '<div class="errors">Indica entre 0,5 y 16 horas.</div>'; return; }
        const list = [0, 1, 2].map((i) => el.querySelector(`[name="s${i}"]`).value).filter(Boolean);
        await saveHabitual({ starts: [...new Set(list)].sort(), hours, breakMin });
        close();
        toast('Horario habitual guardado');
      });
    },
  });
}

/** Exporta turnos a Apple Calendar con aviso de duplicados */
export async function exportShifts(list, filename = 'turnos.ics') {
  const shifts = list.filter(Boolean);
  if (!shifts.length) { toast('No hay turnos que exportar'); return; }
  const already = shifts.filter((s) => s.calendarExportedAt).length;
  if (already) {
    const ok = await confirmAction('Algunos turnos ya se exportaron',
      `${already} de ${shifts.length} ya se añadieron antes y podrían duplicarse en el calendario.`, 'Exportar igualmente', 'primary');
    if (!ok) return;
  }
  const res = await shareICS(filename, shifts.map(shiftToEvent), 'Mi trabajo');
  if (res !== 'cancelled') await markExported('shifts', shifts);
}

/** Gestión de plantillas */
export function openTemplates() {
  const render = () => {
    const list = templates();
    return list.length ? `<div class="list">${list.map((t) => `<div class="list-row" style="--c:${SHIFT_TYPES[t.type]?.color}">
      <div class="ico">${icon('layers')}</div><div class="grow"><b>${esc(t.name)}</b><div class="hint">${t.start}–${t.end}${t.breakMin ? ` · pausa ${t.breakMin} min` : ''}</div></div>
      <button class="icon-btn" data-del="${t.id}" aria-label="Eliminar">${icon('trash')}</button></div>`).join('')}</div>`
      : '<div class="empty"><b>Sin plantillas</b>Crea una aquí o desde cualquier turno con «Guardar como plantilla».</div>';
  };
  openSheet({
    title: 'Plantillas de turnos',
    body: `<div data-list>${render()}</div>
      <div class="card flat stack">
        <b>Nueva plantilla</b>
        <input class="input" name="name" placeholder="Nombre (p. ej. Apertura)">
        <div class="grid-2"><label class="field"><span>Entrada</span><input type="time" name="start" value="09:00"></label>
        <label class="field"><span>Salida</span><input type="time" name="end" value="17:00"></label></div>
        <label class="field"><span>Pausa (min)</span><input type="number" name="breakMin" value="0" min="0"></label>
        <div data-errors></div>
        <button class="btn primary" data-add>${icon('plus')} Añadir plantilla</button>
      </div>`,
    onMount(el) {
      const bind = () => el.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
        await deleteTemplate(b.dataset.del); el.querySelector('[data-list]').innerHTML = render(); bind();
      }));
      bind();
      el.querySelector('[data-add]').addEventListener('click', async () => {
        const v = (n) => el.querySelector(`[name="${n}"]`).value;
        try {
          await saveTemplate({ name: v('name'), start: v('start'), end: v('end'), breakMin: Number(v('breakMin')) || 0, type: inferType(v('start'), v('end')) });
          el.querySelector('[name="name"]').value = '';
          el.querySelector('[data-list]').innerHTML = render(); bind();
          el.querySelector('[data-errors]').innerHTML = '';
        } catch (e) {
          el.querySelector('[data-errors]').innerHTML = `<div class="errors">${esc(e.errors?.join('<br>') || e.message)}</div>`;
        }
      });
    },
  });
}

/** Entrada rápida en lenguaje sencillo con vista previa editable */
export function openQuickSchedule(weekIso) {
  let monday = startOfWeek(weekIso);
  let entries = [];
  const weekLabel = () => `Semana del ${formatLong(monday)}`;
  const kindOpts = (k) => [['shift', 'Turno'], ['rest', 'Libre'], ['vacation', 'Vacaciones']].map(([v, l]) => `<option value="${v}" ${k === v ? 'selected' : ''}>${l}</option>`).join('');

  const previewHtml = (unparsed = []) => {
    if (!entries.length) return unparsed.length ? `<div class="notice">${icon('info')}<div>No he entendido: ${unparsed.map(esc).join(' · ')}</div></div>` : '';
    return `<div class="section-title" style="margin:6px 2px">Vista previa · corrige lo que necesites</div>
      <div class="preview-table">${entries.map((e, i) => `<div class="preview-row" data-row="${i}">
        <div><div class="lbl">${DAY_NAMES[weekday(e.date)]}</div><input type="date" data-f="date" value="${e.date}"></div>
        ${e.kind === 'shift'
          ? `<input type="time" data-f="start" value="${e.start}"><input type="time" data-f="end" value="${e.end}">`
          : `<select data-f="kind" style="grid-column: span 2">${kindOpts(e.kind)}</select>`}
        <button type="button" class="icon-btn" data-rm="${i}" aria-label="Quitar">${icon('x')}</button>
      </div>`).join('')}</div>
      ${unparsed.length ? `<div class="notice" style="margin-top:8px">${icon('info')}<div>Sin entender: ${unparsed.map(esc).join(' · ')}</div></div>` : ''}`;
  };

  openSheet({
    title: 'Entrada rápida de horarios',
    body: `
      <div class="period-nav"><button type="button" class="icon-btn" data-wk="-1">${icon('chevronL')}</button>
        <span class="lbl" data-wklabel>${weekLabel()}</span><button type="button" class="icon-btn" data-wk="1">${icon('chevronR')}</button></div>
      <label class="field"><span>Escribe tu horario</span>
        <textarea name="text" rows="3" placeholder="Lunes 9-17, martes 14-22, miércoles libre, jueves 10-18 y viernes 12-20"></textarea></label>
      <div class="hint">También vale: «lunes a viernes 9:30-17:30», «martes 10-14 y 17-21», «sábado 22-6», «15/12 de 8 a 15», «domingo vacaciones».</div>
      <button type="button" class="btn" data-parse>${icon('wand')} Interpretar</button>
      <div data-preview></div>
      <label class="switch-row" data-replace-row><div><b>Sustituir lo que haya</b><div class="hint">Borra los turnos existentes de esos días antes de guardar</div></div>
        <span class="switch"><input type="checkbox" name="replace" checked><i></i></span></label>
      <button type="button" class="btn ghost" disabled title="Próximamente">${icon('camera')} Importar desde foto del cuadrante (próximamente)</button>
    `,
    foot: '<button class="btn accent" data-save disabled>Guardar horario</button>',
    onMount(el, close) {
      const $ = (q) => el.querySelector(q);
      const sync = () => {
        el.querySelectorAll('[data-row]').forEach((row) => {
          const e = entries[Number(row.dataset.row)];
          row.querySelectorAll('[data-f]').forEach((inp) => { e[inp.dataset.f] = inp.value; });
          if (e.kind === 'shift' && !e.start) { e.start = '09:00'; e.end = '17:00'; }
          if (e.kind === 'shift' && e.start && e.end) e.type = e.type === 'split' ? 'split' : inferType(e.start, e.end);
        });
      };
      const render = (unparsed) => {
        $('[data-preview]').innerHTML = previewHtml(unparsed);
        $('[data-save]').disabled = !entries.length;
        el.querySelectorAll('[data-f="kind"]').forEach((sel) => sel.addEventListener('change', () => { sync(); render(); }));
        el.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => { sync(); entries.splice(Number(b.dataset.rm), 1); render(); }));
      };
      const parse = () => {
        const r = parseSchedule($('[name="text"]').value, monday);
        entries = r.entries;
        render(r.unparsed);
      };
      $('[data-parse]').addEventListener('click', parse);
      el.querySelectorAll('[data-wk]').forEach((b) => b.addEventListener('click', () => {
        monday = addDays(monday, 7 * Number(b.dataset.wk));
        $('[data-wklabel]').textContent = weekLabel();
        if ($('[name="text"]').value.trim()) parse();
      }));
      $('[data-save]').addEventListener('click', async () => {
        sync();
        try {
          const dates = [...new Set(entries.map((e) => e.date))];
          if ($('[name="replace"]').checked) await clearDates(dates);
          const shifts = entries.filter((e) => e.kind === 'shift').map((e) => newShift({ date: e.date, start: e.start, end: e.end, type: e.type, breakMin: 0, source: 'quick' }));
          if (shifts.length) await saveShifts(shifts);
          for (const kind of ['rest', 'vacation']) {
            const ds = entries.filter((e) => e.kind === kind).map((e) => e.date);
            if (ds.length) await setDaysOff(ds, kind);
          }
          close();
          toast(`Horario guardado: ${shifts.length} turno(s)`);
        } catch (err) {
          $('[data-preview]').insertAdjacentHTML('beforeend', `<div class="errors">${esc(err.errors?.join(' ') || err.message)}</div>`);
        }
      });
      setTimeout(() => $('[name="text"]').focus(), 350);
    },
  });
}

export { weekDates };
