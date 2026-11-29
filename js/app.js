/**
 * Punto de entrada de Rumbo.
 * Arranca el almacenamiento, el router y la interfaz, y conecta eventos globales.
 *
 * Arquitectura (ver docs/ARQUITECTURA.md):
 *   core/    → almacenamiento, estado, router, fechas, validación (sin interfaz)
 *   domain/  → lógica de negocio pura (tareas, objetivos, rachas, logros, turnos, ICS…)
 *   ui/      → componentes, formularios y vistas (solo presentación)
 */
import { store } from './core/store.js';
import { requestPersistence } from './core/db.js';
import { Router } from './core/router.js';
import { debounce, haptic } from './core/utils.js';
import { today } from './core/date.js';
import { icon } from './ui/components/icons.js';
import { brand } from './ui/components/logo.js';
import { APP_VERSION } from './config.js';
import { applyTheme } from './ui/theme.js';
import { resumeFocus } from './ui/focus.js';
import { needsOnboarding, openOnboarding } from './ui/onboarding.js';
import { toast, celebrate, sparks, closeAllSheets } from './ui/components/overlay.js';
import { evaluateAchievements } from './domain/achievements.js';
import { toggleDone, isDone } from './domain/tasks.js';
import { openTaskForm } from './ui/forms/taskForm.js';
import { openShiftForm } from './ui/forms/shiftForm.js';
import { home } from './ui/views/home.js';
import { sections } from './ui/views/sections.js';
import { tasks } from './ui/views/tasks.js';
import { goals } from './ui/views/goals.js';
import { agenda } from './ui/views/agenda.js';
import { work } from './ui/views/work.js';
import { progress } from './ui/views/progress.js';
import { settings } from './ui/views/settings.js';
import { study, hobbies } from './ui/views/study.js';
import { openStudyForm } from './ui/forms/studyForm.js';
import { setSessionDone } from './domain/study.js';

const VIEWS = { home, agenda, sections, tasks, goals, work, study, hobbies, progress, settings };
const TABS = [
  ['home', 'Hoy', 'home'],
  ['sections', 'Secciones', 'grid'],
  ['tasks', 'Tareas', 'list'],
  ['agenda', 'Agenda', 'calendar'],
];

const router = new Router(VIEWS, 'home');
const $header = document.getElementById('header');
const $view = document.getElementById('view');
const $tabbar = document.getElementById('tabbar');
let current = { name: 'home', params: {} };
let lastDay = today();

const ctx = {
  get params() { return current.params; },
  go: (name, params) => router.go(name, params),
  refresh: () => render(),
  fresh: false, // true solo cuando se pinta por un cambio de pantalla o de parámetros (no por cambios de datos)
};

function renderTabbar() {
  const active = VIEWS[current.name]?.back || current.name;
  $tabbar.innerHTML = TABS.map(([id, label, ic]) =>
    `<button class="tab ${active === id ? 'active' : ''}" data-nav="${id}" aria-label="${label}">${icon(ic)}<span>${label}</span></button>`).join('');
}

function render({ animate = false, fresh = false } = {}) {
  const view = VIEWS[current.name];
  try {
    $header.innerHTML = `${brand()}<div class="hdr-row">${view.header?.(current.params) || ''}</div>`;
    // Altura real de la cabecera, para que las barras fijas (p. ej. el selector de día) queden justo debajo
    document.documentElement.style.setProperty('--header-h', `${$header.offsetHeight - 14}px`);
    $view.innerHTML = view.render(current.params);
    ctx.fresh = fresh;
    view.mount?.($view, ctx);
    ctx.fresh = false;
  } catch (err) {
    console.error(err);
    $view.innerHTML = `<div class="card errors">Ha ocurrido un error al mostrar esta pantalla: ${String(err.message)}</div>`;
  }
  if (animate) {
    $view.style.animation = 'none';
    void $view.offsetWidth;
    $view.style.animation = '';
  }
  renderTabbar();
}

const rerender = debounce(() => render(), 30);
/**
 * Celebración proporcional: los logros grandes (oro y especiales) se celebran a pantalla
 * completa; los pequeños con un aviso breve; si llegan muchos a la vez, un único aviso.
 */
const checkAchievements = debounce(async () => {
  const fresh = await evaluateAchievements();
  if (!fresh.length) return;
  const openLogros = () => router.go('progress', { tab: 'achievements' });
  if (fresh.length > 3) {
    toast(`¡Has desbloqueado ${fresh.length} logros!`, { action: 'Ver', onAction: openLogros, duration: 5000 });
    return;
  }
  const big = fresh.filter((a) => a.tier === 'gold' || a.tier === 'special');
  const small = fresh.filter((a) => !big.includes(a));
  small.forEach((a) => toast(`🏅 Logro: ${a.name}`, { action: 'Ver', onAction: openLogros, duration: 4000 }));
  if (big.length) celebrate(big);
}, 400);

// ---------- Acciones globales (delegación de eventos) ----------
const globalActions = {
  /** Marca/desmarca con animación y luego guarda */
  async 'toggle-task'(el) {
    const task = store.get('tasks', el.dataset.id);
    if (!task) return;
    const date = el.dataset.date || null;
    const willBeDone = !isDone(task.id, date);
    el.classList.toggle('on', willBeDone);
    el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
    el.closest('.task')?.classList.toggle('done', willBeDone);
    if (willBeDone) {
      haptic(12);
      const r = el.getBoundingClientRect();
      sparks(getComputedStyle(el).getPropertyValue('--c').trim() || '#4C8DFF', r.left + r.width / 2, r.top + r.height / 2, 10);
    }
    await new Promise((res) => setTimeout(res, 380)); // deja ver la animación antes de reordenar
    await toggleDone(task, date);
  },
  async 'toggle-study'(el) {
    const s = store.get('studySessions', el.dataset.id);
    if (!s) return;
    const willBeDone = !s.done;
    el.classList.toggle('on', willBeDone);
    el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
    el.closest('.task')?.classList.toggle('done', willBeDone);
    if (willBeDone) {
      haptic(12);
      const r = el.getBoundingClientRect();
      sparks(getComputedStyle(el).getPropertyValue('--c').trim() || '#9B7BFF', r.left + r.width / 2, r.top + r.height / 2, 10);
    }
    await new Promise((res) => setTimeout(res, 380));
    await setSessionDone(s, willBeDone);
  },
  'open-study'(el) {
    const s = store.get('studySessions', el.dataset.id);
    if (s) openStudyForm({ session: s });
  },
  /** Botón «volver»: vuelve a la pantalla anterior o, si no hay, a la sección padre */
  back() {
    const view = VIEWS[current.name];
    if (navStack > 1) { navStack -= 2; history.back(); } // al volver, la ruta suma 1 otra vez
    else router.go(view.back || 'home');
  },
  'open-task'(el) {
    const task = store.get('tasks', el.dataset.id);
    if (task) openTaskForm({ task, date: el.dataset.date || null });
  },
  'open-shift'(el) {
    const s = store.get('shifts', el.dataset.id);
    if (s) openShiftForm({ shift: s });
  },
};

document.addEventListener('click', (e) => {
  const nav = e.target.closest('[data-nav]');
  if (nav && !nav.closest('.sheet')) {
    const params = nav.dataset.tab ? { tab: nav.dataset.tab } : {};
    router.go(nav.dataset.nav, params);
    return;
  }
  const el = e.target.closest('[data-action]');
  if (!el || el.closest('.sheet')) return;
  const name = el.dataset.action;
  const view = VIEWS[current.name];
  const fn = view.actions?.[name] || globalActions[name];
  if (!fn) return;
  e.preventDefault();
  Promise.resolve(fn(el, e, ctx)).catch((err) => { console.error(err); toast(err.message || 'Algo ha fallado'); });
});


let navStack = 0; // pantallas visitadas en esta sesión (para saber si «volver» puede ir atrás)
router.addEventListener('route', (e) => {
  navStack += 1;
  closeAllSheets(); // al cambiar de pantalla (o volver atrás) no deben quedar ventanas abiertas
  const changed = e.detail.name !== current.name;
  current = e.detail;
  if (changed) window.scrollTo({ top: 0 });
  render({ animate: changed, fresh: true });
  // Enlace directo para crear una actividad: #/home?new=1&title=…&priority=1
  // (lo usan los accesos directos del icono y sirve para Atajos de iOS)
  if (current.params.new) {
    const { title = '', priority } = current.params;
    history.replaceState(null, '', `#/${current.name}`);
    current = { ...current, params: {} };
    setTimeout(() => openTaskForm({ preset: { title, priority: priority ? Number(priority) : null } }), 150);
  }
});

store.addEventListener('change', () => { rerender(); checkAchievements(); });
store.addEventListener('error', () => toast('No se pudo guardar. Revisa el espacio del dispositivo.'));

// Si la app se queda abierta y cambia el día, refrescar
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && today() !== lastDay) { lastDay = today(); render(); }
});

window.addEventListener('unhandledrejection', (e) => {
  console.error(e.reason);
  if (e.reason?.errors) toast(e.reason.errors[0]);
});

async function boot() {
  try {
    await store.init();
  } catch (err) {
    console.error(err);
    $view.innerHTML = `<div class="card errors">No se pudo abrir el almacenamiento local: ${err.message}</div>`;
    return;
  }
  requestPersistence();
  applyTheme(store.settings.theme);
  router.start();
  resumeFocus();
  if (needsOnboarding()) openOnboarding();
  document.body.classList.add('ready');
  document.getElementById('splash')?.remove();
  checkAchievements();

  if ('serviceWorker' in navigator && location.protocol !== 'file:') setupUpdates();
  try {
    if (sessionStorage.getItem('rumbo:updated')) {
      sessionStorage.removeItem('rumbo:updated');
      toast(`Rumbo se ha actualizado a la versión ${APP_VERSION}`);
    }
  } catch { /* sin almacenamiento */ }
}

/**
 * Actualizaciones automáticas:
 * - El Service Worker nuevo se activa solo (ver sw.js).
 * - Cuando toma el control, la app se recarga si no estás a mitad de algo
 *   (con un formulario abierto espera a que lo cierres o a que salgas de la app).
 * - Al volver a la app se comprueba si hay versión nueva.
 */
function setupUpdates() {
  const hadController = !!navigator.serviceWorker.controller;
  let pendingReload = false;
  const reloadNow = () => {
    try { sessionStorage.setItem('rumbo:updated', '1'); } catch { /* sin almacenamiento */ }
    location.reload();
  };
  const tryReload = () => {
    if (!pendingReload) return;
    const busy = document.querySelector('.sheet') || document.body.classList.contains('tl-dragging');
    if (!busy || document.visibilityState === 'hidden') { pendingReload = false; reloadNow(); }
  };
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) return; // primera instalación: no hace falta recargar
    pendingReload = true;
    tryReload();
  });
  document.addEventListener('visibilitychange', tryReload);
  document.addEventListener('click', () => setTimeout(tryReload, 400));

  navigator.serviceWorker.register('./sw.js').then((reg) => {
    // Si había una versión esperando de una sesión anterior, activarla ya
    reg.waiting?.postMessage('skipWaiting');
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => {});
    });
  }).catch((err) => console.warn('[sw]', err));
}

// Exponer para depuración desde la consola
window.rumbo = { store, router };

boot();
