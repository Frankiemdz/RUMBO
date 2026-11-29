/**
 * Bienvenida de 3 pasos la primera vez que se abre la app:
 *   1. Nombre  ·  2. Tema  ·  3. Horario habitual (opcional)
 * Se puede saltar en cualquier momento; todo se puede cambiar después en Ajustes.
 */
import { store } from '../core/store.js';
import { esc } from '../core/utils.js';
import { icon } from './components/icons.js';
import { logoMark } from './components/logo.js';
import { toast } from './components/overlay.js';
import { themeCards, setTheme } from './theme.js';
import { APP_NAME } from '../config.js';

export function needsOnboarding() {
  return !store.settings.onboarded;
}

export function openOnboarding() {
  const data = { name: store.settings.name || '', starts: ['', '', ''], hours: 8, breakMin: 0 };
  let step = 0;
  const el = document.createElement('div');
  el.className = 'onboard';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Bienvenida');
  document.body.append(el);
  document.body.style.overflow = 'hidden';

  const finish = async (skipped = false) => {
    const patch = { onboarded: true };
    if (data.name.trim()) patch.name = data.name.trim();
    const starts = [...new Set(data.starts.filter(Boolean))].sort();
    if (starts.length) patch.work = { starts, hours: data.hours, breakMin: data.breakMin };
    await store.updateSettings(patch);
    el.remove();
    document.body.style.overflow = '';
    if (!skipped) toast(data.name.trim() ? `¡Todo listo, ${data.name.trim()}!` : '¡Todo listo!');
  };

  const dots = () => `<div class="ob-dots">${[0, 1, 2].map((i) => `<i class="${i === step ? 'on' : ''}"></i>`).join('')}</div>`;

  const screens = [
    () => `<div class="ob-hero">${logoMark(84)}</div>
      <h1>Te damos la bienvenida a ${APP_NAME}</h1>
      <p class="muted">Organiza tareas, turnos, estudio y tiempo para ti en un solo sitio. Sin presión: aquí se celebra el progreso.</p>
      <label class="field"><span>¿Cómo te llamas?</span>
        <input class="input" data-name value="${esc(data.name)}" placeholder="Tu nombre" maxlength="30" autocomplete="given-name" enterkeyhint="next"></label>`,
    () => `<h1>Elige tu estilo</h1><p class="muted">Se aplica al momento. Puedes cambiarlo cuando quieras con el botón de tema del inicio.</p>
      <div data-cards>${themeCards(store.settings.theme)}</div>`,
    () => `<h1>¿Trabajas por turnos?</h1>
      <p class="muted">Guarda tus horas de entrada habituales y crearás cada turno en dos toques. Si no trabajas por turnos, sáltalo.</p>
      <div class="field"><span>Horas de entrada (hasta 3)</span>
        <div class="grid-3">${data.starts.map((st, i) => `<input type="time" class="input" data-start="${i}" value="${st}">`).join('')}</div></div>
      <div class="field"><span>Horas de trabajo por turno</span>
        <div class="chips">${[4, 6, 7, 8, 9].map((h) => `<button type="button" class="chip ${data.hours === h ? 'on' : ''}" data-h="${h}">${h} h</button>`).join('')}</div></div>
      <div class="field"><span>Pausa</span>
        <div class="chips">${[0, 15, 30, 45, 60].map((m) => `<button type="button" class="chip ${data.breakMin === m ? 'on' : ''}" data-b="${m}">${m ? `${m} min` : 'Sin pausa'}</button>`).join('')}</div></div>`,
  ];

  const render = () => {
    el.innerHTML = `<div class="ob-top">${dots()}<button class="btn ghost small" data-skip>Saltar</button></div>
      <div class="ob-body">${screens[step]()}</div>
      <div class="ob-foot">
        ${step > 0 ? `<button class="btn" data-prev>${icon('chevronL')} Atrás</button>` : '<span></span>'}
        <button class="btn accent" data-next>${step === 2 ? 'Empezar' : `Siguiente ${icon('chevronR')}`}</button>
      </div>`;
    el.querySelector('[data-name]')?.addEventListener('input', (e) => { data.name = e.target.value; });
    el.querySelector('[data-name]')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); step = 1; render(); } });
    el.querySelectorAll('[data-start]').forEach((inp) => inp.addEventListener('change', () => { data.starts[Number(inp.dataset.start)] = inp.value; }));
    el.querySelectorAll('[data-h]').forEach((b) => b.addEventListener('click', () => { data.hours = Number(b.dataset.h); render(); }));
    el.querySelectorAll('[data-b]').forEach((b) => b.addEventListener('click', () => { data.breakMin = Number(b.dataset.b); render(); }));
    el.querySelector('[data-cards]')?.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-action="theme"]');
      if (!b) return;
      e.stopPropagation();
      await setTheme(b.dataset.id);
      el.querySelector('[data-cards]').innerHTML = themeCards(b.dataset.id);
    });
    el.querySelector('[data-skip]').addEventListener('click', () => finish(true));
    el.querySelector('[data-prev]')?.addEventListener('click', () => { step -= 1; render(); });
    el.querySelector('[data-next]').addEventListener('click', () => { if (step < 2) { step += 1; render(); } else finish(); });
  };
  render();
}
