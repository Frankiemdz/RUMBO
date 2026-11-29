/**
 * Temporizador de concentración (técnica Pomodoro).
 *
 * - Bloques de foco y pausas (25/5 por defecto; también 50/10 y 15/3).
 * - Si se abre desde una sesión de estudio o de «Para ti», al acumular su duración
 *   en bloques de foco la sesión se marca como hecha sola.
 * - Funciona aunque la app pase a segundo plano o se cierre: el estado se guarda con
 *   la hora de fin, y al volver se recalcula (el iPhone pausa el JavaScript en segundo plano).
 * - Mantiene la pantalla encendida mientras corre (Screen Wake Lock, iOS 16.4+).
 */
import { store } from '../core/store.js';
import { esc } from '../core/utils.js';
import { icon } from './components/icons.js';
import { toast, choose, sparks } from './components/overlay.js';
import { subjectById, sessionMinutes, setSessionDone, kindOf } from '../domain/study.js';
import { bump } from '../domain/counters.js';
import { kindUI } from './blockKinds.js';

const KEY = 'rumbo:focus';
const PRESETS = [[25, 5], [50, 10], [15, 3]];
let el = null;
let timer = null;
let wakeLock = null;
let audio = null;
let state = null; // estado del temporizador en marcha (una sola fuente de verdad)

const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
const save = (st) => { try { st ? localStorage.setItem(KEY, JSON.stringify(st)) : localStorage.removeItem(KEY); } catch { /* sin almacenamiento */ } };

function beep(times = 2) {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    audio.resume?.();
    for (let i = 0; i < times; i++) {
      const o = audio.createOscillator();
      const g = audio.createGain();
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.0001, audio.currentTime + i * 0.35);
      g.gain.exponentialRampToValueAtTime(0.25, audio.currentTime + i * 0.35 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + i * 0.35 + 0.3);
      o.connect(g).connect(audio.destination);
      o.start(audio.currentTime + i * 0.35);
      o.stop(audio.currentTime + i * 0.35 + 0.32);
    }
  } catch { /* sin audio */ }
  try { navigator.vibrate?.([120, 80, 120]); } catch { /* sin vibración */ }
}

async function keepAwake(on) {
  try {
    if (on && 'wakeLock' in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    }
    if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch { /* no disponible */ }
}

const mmss = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

/** Avanza fases si ha pasado el tiempo (también lo ocurrido en segundo plano). */
async function advance(st) {
  let changed = false;
  while (!st.paused && Date.now() >= st.endsAt) {
    changed = true;
    if (st.phase === 'focus') {
      st.blocks += 1;
      st.focusDone += st.focusMin;
      await bump('focusBlocks');
      await bump('focusMinutes', st.focusMin);
      if (st.sessionId && st.targetMin && st.focusDone >= st.targetMin) {
        await completeSession(st, true);
        return null;
      }
      st.phase = 'break';
      st.endsAt += st.breakMin * 60000;
    } else {
      st.phase = 'focus';
      st.endsAt += st.focusMin * 60000;
    }
  }
  if (changed) { beep(); save(st); }
  return st;
}

async function completeSession(st, auto) {
  const s = st.sessionId ? store.get('studySessions', st.sessionId) : null;
  if (s && !s.done) await setSessionDone(s, true);
  stop();
  if (auto) { beep(3); sparks(); }
  toast(s ? `¡Sesión completada! ${st.blocks} bloque${st.blocks === 1 ? '' : 's'} de foco` : `¡Bien hecho! ${st.blocks} bloque${st.blocks === 1 ? '' : 's'} de foco`, { duration: 4000 });
}

function stop() {
  clearInterval(timer);
  timer = null;
  state = null;
  save(null);
  keepAwake(false);
  el?.remove();
  el = null;
  document.body.style.overflow = '';
}

function render(st) {
  if (!el) return;
  const total = (st.phase === 'focus' ? st.focusMin : st.breakMin) * 60000;
  const remaining = st.paused ? st.pausedRemaining : st.endsAt - Date.now();
  const R = 120;
  const C = 2 * Math.PI * R;
  const ratio = Math.max(0, Math.min(1, 1 - remaining / total));
  el.querySelector('[data-time]').textContent = mmss(remaining);
  el.querySelector('[data-phase]').textContent = st.phase === 'focus' ? 'Concentración' : 'Pausa';
  el.querySelector('[data-arc]').setAttribute('stroke-dashoffset', String(C * (1 - ratio)));
  el.classList.toggle('is-break', st.phase === 'break');
  el.querySelector('[data-pause]').innerHTML = st.paused ? `${icon('arrowR')} Reanudar` : `${icon('moon')} Pausar`;
  el.querySelector('[data-blocks]').textContent = st.targetMin
    ? `${st.blocks} bloque${st.blocks === 1 ? '' : 's'} · ${st.focusDone} de ${st.targetMin} min`
    : `${st.blocks} bloque${st.blocks === 1 ? '' : 's'} de foco`;
}

function mount(st) {
  state = st;
  el?.remove();
  el = document.createElement('div');
  el.className = 'focus-screen';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Temporizador de concentración');
  const C = 2 * Math.PI * 120;
  el.innerHTML = `
    <div class="focus-top"><span class="hint">${esc(st.title)}</span>
      <button class="icon-btn" data-min aria-label="Minimizar">${icon('chevronD')}</button></div>
    <div class="focus-ring">
      <svg viewBox="0 0 260 260" width="260" height="260" aria-hidden="true">
        <circle cx="130" cy="130" r="120" fill="none" stroke="var(--track)" stroke-width="12"/>
        <circle data-arc cx="130" cy="130" r="120" fill="none" stroke="var(--focus-c)" stroke-width="12" stroke-linecap="round"
          stroke-dasharray="${C}" stroke-dashoffset="${C}" transform="rotate(-90 130 130)"/>
      </svg>
      <div class="focus-center"><div class="phase" data-phase></div><div class="time tnum" data-time></div><div class="hint" data-blocks></div></div>
    </div>
    <div class="focus-actions">
      <button class="btn" data-pause></button>
      <button class="btn" data-skip>${icon('arrowR')} Saltar</button>
      <button class="btn danger" data-end>${icon('x')} Terminar</button>
    </div>
    <p class="hint" style="text-align:center;max-width:300px">${st.targetMin ? 'Al completar el tiempo de la sesión se marcará como hecha.' : 'Bloques de foco y pausa hasta que decidas terminar.'}</p>`;
  document.body.append(el);
  document.body.style.overflow = 'hidden';

  el.querySelector('[data-min]').addEventListener('click', () => { el.classList.toggle('mini'); });
  el.querySelector('[data-pause]').addEventListener('click', () => {
    if (st.paused) { st.endsAt = Date.now() + st.pausedRemaining; st.paused = false; keepAwake(true); }
    else { st.pausedRemaining = st.endsAt - Date.now(); st.paused = true; keepAwake(false); }
    save(st); render(st);
  });
  el.querySelector('[data-skip]').addEventListener('click', async () => {
    if (st.paused) return;
    st.endsAt = Date.now();
    const next = await advance(st);
    if (next) render(next);
  });
  el.querySelector('[data-end]').addEventListener('click', async () => {
    if (st.sessionId) {
      const v = await choose('Terminar concentración', [
        { label: 'Marcar la sesión como hecha', value: 'done', style: 'primary' },
        { label: 'Salir sin marcarla', value: 'exit' },
        { label: 'Seguir concentrándome', value: null },
      ]);
      if (v === 'done') await completeSession(st, false);
      if (v === 'exit') stop();
    } else {
      await completeSession(st, false);
    }
  });

  clearInterval(timer);
  let busy = false;
  timer = setInterval(async () => {
    if (busy || state !== st) return;
    busy = true;
    try { const cur = await advance(st); if (cur) render(cur); } finally { busy = false; }
  }, 500);
  render(st);
  keepAwake(!st.paused);
}

/** Pantalla de inicio: elegir duración de los bloques y empezar */
export function openFocus({ session } = {}) {
  const running = load();
  if (running) { mount(running); return; }
  const subj = session ? subjectById(session.subjectId) : null;
  const title = session ? `${kindOf(session) === 'hobby' ? (subj?.name || 'Para ti') : `Estudio${subj ? ` · ${subj.name}` : ''}`}${session.topic ? ` · ${session.topic}` : ''}` : 'Concentración libre';
  const target = session ? sessionMinutes(session) : 0;
  el?.remove();
  el = document.createElement('div');
  el.className = 'focus-screen';
  el.innerHTML = `
    <div class="focus-top"><span class="hint">Temporizador de concentración</span><button class="icon-btn" data-close aria-label="Cerrar">${icon('x')}</button></div>
    <div style="text-align:center">
      <div class="focus-icon">${icon(session ? kindUI(kindOf(session)).icon : 'clock')}</div>
      <h2 style="margin:12px 0 6px">${esc(title)}</h2>
      <p class="hint" style="margin:0">${target ? `Sesión de ${target} min. Se marcará como hecha al completarla.` : 'Elige la duración de los bloques y empieza.'}</p>
    </div>
    <div class="chips" style="justify-content:center">${PRESETS.map(([f, b], i) => `<button class="chip ${i === 0 ? 'on' : ''}" data-preset="${i}">${f} min foco · ${b} pausa</button>`).join('')}</div>
    <button class="btn accent" data-start style="min-width:220px">${icon('arrowR')} Empezar</button>`;
  document.body.append(el);
  document.body.style.overflow = 'hidden';
  let preset = PRESETS[0];
  el.querySelectorAll('[data-preset]').forEach((b) => b.addEventListener('click', () => {
    preset = PRESETS[Number(b.dataset.preset)];
    el.querySelectorAll('[data-preset]').forEach((x) => x.classList.toggle('on', x === b));
  }));
  el.querySelector('[data-close]').addEventListener('click', () => stop());
  el.querySelector('[data-start]').addEventListener('click', () => {
    beep(0); // desbloquea el audio en iOS (necesita un toque del usuario)
    const st = {
      sessionId: session?.id || null, title, targetMin: target,
      focusMin: preset[0], breakMin: preset[1],
      phase: 'focus', endsAt: Date.now() + preset[0] * 60000,
      paused: false, pausedRemaining: 0, blocks: 0, focusDone: 0, startedAt: Date.now(),
    };
    save(st);
    mount(st);
  });
}

/** Al abrir la app, si había un temporizador en marcha se recupera */
export async function resumeFocus() {
  const st = load();
  if (!st) return;
  const cur = await advance(st);
  if (cur) mount(cur);
}

document.addEventListener('visibilitychange', () => {
  // Al volver a la app: el intervalo se pone al día solo; aquí solo se recupera la pantalla encendida
  if (document.visibilityState === 'visible' && state && !state.paused) keepAwake(true);
});
