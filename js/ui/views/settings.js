/** Ajustes: perfil, rachas, categorías, copias de seguridad e instalación. */
import { store } from '../../core/store.js';
import { esc } from '../../core/utils.js';
import { DAY_SHORT } from '../../core/date.js';
import { icon } from '../components/icons.js';
import { openSheet, confirmAction, choose, toast } from '../components/overlay.js';
import { categories, saveCategory, deleteCategory, PALETTE } from '../../domain/categories.js';
import { exportBackup, importBackup } from '../../domain/backup.js';
import { taskToEvent, shiftToEvent, studyToEvent, shareICS } from '../../domain/ics.js';
import { subjectById } from '../../domain/study.js';
import { today } from '../../core/date.js';
import { openHabitualForm } from '../forms/shiftForm.js';
import { themeCards, setTheme } from '../theme.js';
import { APP_VERSION } from '../../config.js';
import { openFeedback } from '../feedback.js';

export { APP_VERSION };

export const settings = {
  id: 'settings',
  header: () => `<div class="row"><button class="icon-btn" data-nav="home" aria-label="Volver">${icon('chevronL')}</button><h1>Ajustes</h1></div>`,
  render() {
    const s = store.settings;
    const last = s.lastBackup ? new Date(s.lastBackup).toLocaleDateString('es-ES') : 'nunca';
    return `
      <button class="card feedback-card" data-action="feedback">
        <span class="ico">${icon('sparkle')}</span>
        <div class="grow"><b>Enviar sugerencia</b><div class="hint">¿Qué te gusta, qué falta o qué falla? Se abre tu correo con todo preparado.</div></div>
        ${icon('chevronR', 'chev')}
      </button>

      <div class="section-title"><span>Perfil</span></div>
      <div class="card stack">
        <label class="field"><span>Tu nombre (para saludarte)</span><input data-setting="name" value="${esc(s.name)}" placeholder="Tu nombre"></label>
        <div class="grid-2">
          <label class="field"><span>Mi día empieza</span><input type="time" data-setting="dayStart" value="${s.dayWindow.start}"></label>
          <label class="field"><span>Mi día termina</span><input type="time" data-setting="dayEnd" value="${s.dayWindow.end}"></label>
        </div>
        <div class="hint">Se usa para calcular tu tiempo libre alrededor de los turnos.</div>
        <label class="field"><span>Horas de trabajo semanales de referencia</span><input type="number" inputmode="numeric" data-setting="workHoursTarget" value="${s.workHoursTarget}"></label>
      </div>

      <div class="section-title"><span>Apariencia</span></div>
      ${themeCards(s.theme)}

      <div class="section-title"><span>Trabajo</span></div>
      <div class="list"><button class="list-row button" style="--c:var(--work)" data-action="habitual"><div class="ico">${icon('clock')}</div>
        <div class="grow"><b>Mi horario habitual</b><div class="hint">${s.work.starts?.length ? `Entradas: ${s.work.starts.join(' · ')} · ${String(s.work.hours).replace('.', ',')} h${s.work.breakMin ? ` + ${s.work.breakMin} min de pausa` : ''}` : 'Para añadir turnos en dos toques'}</div></div>${icon('chevronR', 'chev')}</button></div>

      <div class="section-title"><span>Rachas flexibles</span></div>
      <div class="card stack">
        <div class="field"><span>Un día cuenta si completo al menos…</span>
          <div class="chips">${[25, 50, 75, 100].map((p) => `<button class="chip ${s.streak.minPercent === p ? 'on' : ''}" data-action="min" data-v="${p}">${p}%</button>`).join('')}</div></div>
        <div class="field"><span>Días de descanso fijos</span>
          <div class="days">${DAY_SHORT.map((d, i) => `<button data-action="rest" data-v="${i}" class="${s.streak.restWeekdays.includes(i) ? 'on' : ''}">${d}</button>`).join('')}</div></div>
        <div class="field"><span>Comodines por semana (días sin cumplir que no rompen la racha)</span>
          <div class="chips">${[0, 1, 2, 3].map((n) => `<button class="chip ${s.streak.freezesPerWeek === n ? 'on' : ''}" data-action="freeze" data-v="${n}">${n}</button>`).join('')}</div></div>
        <div class="hint">Los días sin tareas, los de descanso y las vacaciones nunca rompen tu racha.</div>
      </div>

      <div class="section-title"><span>Categorías</span><button data-action="new-cat">+ Nueva</button></div>
      <div class="list">${categories().map((c) => `<button class="list-row button" style="--c:${c.color}" data-action="edit-cat" data-id="${c.id}">
        <div class="ico">${icon('tag')}</div><span class="grow">${esc(c.name)}</span>${icon('chevronR', 'chev')}</button>`).join('')}</div>

      <div class="section-title"><span>Datos</span></div>
      <div class="list">
        <button class="list-row button" data-action="backup"><div class="ico">${icon('download')}</div><div class="grow"><b>Exportar copia de seguridad</b><div class="hint">Última: ${last}</div></div></button>
        <label class="list-row button" style="cursor:pointer"><div class="ico">${icon('upload')}</div><div class="grow"><b>Restaurar copia</b><div class="hint">Desde un archivo .json</div></div>
          <input type="file" accept="application/json,.json" data-import class="sr-only"></label>
        <button class="list-row button" data-action="export-all"><div class="ico">${icon('calendar')}</div><div class="grow"><b>Exportar todo a Calendario</b><div class="hint">Actividades, turnos, estudio y hobbies desde hoy</div></div></button>
        <button class="list-row button" style="--c:#FF7B7B" data-action="reset"><div class="ico">${icon('trash')}</div><div class="grow"><b>Borrar todos los datos</b></div></button>
      </div>
      <p class="hint" data-storage style="margin:10px 4px"></p>

      <div class="section-title"><span>Instalar en el iPhone</span></div>
      <div class="card stack">
        <div>1. Abre la app en <b>Safari</b>.</div>
        <div>2. Pulsa el botón <b>Compartir</b> ${icon('share', 'inline-ico')}.</div>
        <div>3. Elige <b>Añadir a pantalla de inicio</b> y confirma con <b>Añadir</b>.</div>
        <div class="hint">Funciona sin conexión y tus datos se guardan en el propio iPhone. Haz copias de vez en cuando.</div>
      </div>
      <p class="hint" style="text-align:center;margin-top:24px">Rumbo v${APP_VERSION}</p>
    `;
  },
  mount(root) {
    root.querySelectorAll('[data-setting]').forEach((inp) => inp.addEventListener('change', async () => {
      const k = inp.dataset.setting;
      const s = store.settings;
      if (k === 'name') await store.updateSettings({ name: inp.value.trim() });
      if (k === 'dayStart' || k === 'dayEnd') await store.updateSettings({ dayWindow: { ...s.dayWindow, [k === 'dayStart' ? 'start' : 'end']: inp.value } });
      if (k === 'workHoursTarget') await store.updateSettings({ workHoursTarget: Math.max(1, Number(inp.value) || 40) });
      toast('Guardado');
    }));
    root.querySelector('[data-import]')?.addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const mode = await choose('Restaurar copia', [
        { label: 'Combinar con mis datos', value: 'merge', style: 'primary' },
        { label: 'Reemplazar todo', value: 'replace', style: 'danger' },
      ], 'Combinar conserva lo más reciente de cada registro.');
      e.target.value = '';
      if (!mode) return;
      try { await importBackup(await file.text(), mode); toast('Copia restaurada'); } catch (err) { toast(err.message, { duration: 4500 }); }
    });
    if (navigator.storage?.estimate) {
      Promise.all([navigator.storage.estimate(), navigator.storage.persisted?.()]).then(([est, persisted]) => {
        const el = root.querySelector('[data-storage]');
        if (el) el.textContent = `Almacenamiento: ${(est.usage / 1024).toFixed(0)} KB usados${persisted ? ' · protegido frente a borrado automático' : ''}.`;
      }).catch(() => {});
    }
  },
  actions: {
    min: (el) => store.updateSettings({ streak: { minPercent: Number(el.dataset.v) } }),
    freeze: (el) => store.updateSettings({ streak: { freezesPerWeek: Number(el.dataset.v) } }),
    rest(el) {
      const set = new Set(store.settings.streak.restWeekdays);
      const v = Number(el.dataset.v);
      set.has(v) ? set.delete(v) : set.add(v);
      return store.updateSettings({ streak: { restWeekdays: [...set] } });
    },
    habitual: () => openHabitualForm(),
    theme: (el) => setTheme(el.dataset.id),
    feedback: () => openFeedback(),
    'new-cat': () => categoryForm(),
    'edit-cat': (el) => categoryForm(store.get('categories', el.dataset.id)),
    backup: () => exportBackup(),
    async 'export-all'() {
      const t = today();
      const tasks = store.all('tasks').filter((x) => x.date && (x.recurrence?.type === 'weekly' ? !x.endDate || x.endDate >= t : x.date >= t));
      const shifts = store.all('shifts').filter((s) => s.date >= t);
      const studies = store.all('studySessions').filter((s) => s.date >= t);
      if (!tasks.length && !shifts.length && !studies.length) { toast('No hay nada pendiente que exportar'); return; }
      await shareICS('rumbo-todo.ics', [...tasks.map((x) => taskToEvent(x)), ...shifts.map(shiftToEvent), ...studies.map((s) => studyToEvent(s, subjectById(s.subjectId)?.name))], 'Rumbo');
    },
    async reset() {
      if (!(await confirmAction('¿Borrar todos los datos?', 'Se eliminarán tareas, objetivos, turnos, logros y ajustes. Te recomiendo exportar una copia antes.', 'Borrar todo'))) return;
      await store.replaceAll({});
      toast('Datos borrados');
    },
  },
};

function categoryForm(cat) {
  const c = cat ? { ...cat } : { name: '', color: PALETTE[0] };
  openSheet({
    title: cat ? 'Editar categoría' : 'Nueva categoría',
    body: `<input class="input" name="name" value="${esc(c.name)}" placeholder="Nombre">
      <div class="chips">${PALETTE.map((p) => `<button class="chip ${c.color === p ? 'on' : ''}" style="--c:${p}" data-color="${p}"><i class="dot"></i></button>`).join('')}</div>
      <div data-errors></div>
      ${cat ? `<button class="btn danger" data-del>${icon('trash')} Eliminar categoría</button>` : ''}`,
    foot: '<button class="btn accent" data-save>Guardar</button>',
    onMount(el, close) {
      el.querySelectorAll('[data-color]').forEach((b) => b.addEventListener('click', () => {
        c.color = b.dataset.color;
        el.querySelectorAll('[data-color]').forEach((x) => x.classList.toggle('on', x === b));
      }));
      el.querySelector('[data-save]').addEventListener('click', async () => {
        try { await saveCategory({ ...c, name: el.querySelector('[name="name"]').value }); close(); } catch (e) {
          el.querySelector('[data-errors]').innerHTML = `<div class="errors">${esc(e.message)}</div>`;
        }
      });
      el.querySelector('[data-del]')?.addEventListener('click', async () => {
        if (await confirmAction('¿Eliminar categoría?', 'Las tareas y objetivos de esta categoría se quedarán sin categoría.', 'Eliminar')) { await deleteCategory(cat.id); close(); }
      });
    },
  });
}
