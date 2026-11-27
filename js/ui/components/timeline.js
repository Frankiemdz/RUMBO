/**
 * Línea de tiempo de un día con bloques que se pueden ARRASTRAR y ESTIRAR.
 * La usan «Mi trabajo» (turnos) y «Estudio» (sesiones).
 *
 * Gestos (pensados para iPhone):
 *  - Mantener pulsado un bloque ~0,35 s y arrastrar  → moverlo (sin desplazar la pantalla).
 *  - Arrastrar el tirador superior / inferior         → cambiar la hora de inicio / fin.
 *  - Toque corto en un bloque                          → abrir su formulario.
 *  - Toque en un hueco vacío                           → crear un bloque en esa hora.
 *  - Deslizar a izquierda / derecha                    → día siguiente / anterior.
 * Todo se ajusta a intervalos de 15 minutos.
 *
 * Uso:
 *   html = renderTimeline({ items, context, showNow })
 *   bindTimeline(rootElement, { onChange, onTap, onEmptyTap, onSwipe })
 *
 * item: { id, kind, start, end (minutos desde 00:00; end puede pasar de 1440), title, color, done?, locked?,
 *         maxEnd? (fin máximo permitido al mover: 1440 = medianoche; 2880 para turnos que pueden acabar al día siguiente) }
 */
import { esc, haptic } from '../../core/utils.js';
import { fromMin, formatDuration } from '../../core/date.js';

export const HOUR_PX = 56;
const SNAP = 15;
const LONG_PRESS_MS = 350;
const MOVE_TOLERANCE = 8;

const px = (min) => (min / 60) * HOUR_PX;
const snap = (min) => Math.round(min / SNAP) * SNAP;

function timeLabel(start, end) {
  return `${fromMin(start)}–${fromMin(Math.min(end, 1440))}${end > 1440 ? ' (+1)' : ''} · ${formatDuration(end - start)}`;
}

/** Reparte en columnas los bloques que se solapan */
function layout(items) {
  const sorted = [...items].sort((a, b) => a.start - b.start || b.end - a.end);
  const lanes = [];
  const groups = [];
  let group = [];
  let groupEnd = -1;
  for (const it of sorted) {
    if (it.start >= groupEnd && group.length) { groups.push(group); group = []; lanes.length = 0; }
    let lane = lanes.findIndex((end) => end <= it.start);
    if (lane < 0) { lane = lanes.length; lanes.push(it.end); } else lanes[lane] = it.end;
    it._lane = lane;
    group.push(it);
    groupEnd = Math.max(groupEnd, it.end);
  }
  if (group.length) groups.push(group);
  for (const g of groups) {
    const n = Math.max(...g.map((x) => x._lane)) + 1;
    g.forEach((x) => { x._lanes = n; });
  }
  return sorted;
}

function block(it, { context = false } = {}) {
  const top = px(it.start);
  const end = Math.min(it.end, 1440);
  const h = Math.max(px(end - it.start), 22);
  const lanes = it._lanes || 1;
  const pos = context
    ? 'right:4px;width:26%'
    : `left:calc(${(it._lane || 0) / lanes} * (100% - 30%));width:calc(${1 / lanes} * (100% - 30%) - 4px)`;
  const small = h < 44;
  return `<div class="tl-b ${context ? 'ctx' : 'ed'} ${it.done ? 'done' : ''} ${small ? 'small' : ''} ${it.locked ? 'locked' : ''}"
      style="top:${top}px;height:${h}px;${pos};--c:${it.color}"
      data-id="${it.id}" data-kind="${it.kind}" data-start="${it.start}" data-end="${it.end}" data-max="${it.maxEnd || 1440}">
    ${!context && !it.locked ? '<i class="tl-hdl top" data-h="start" aria-label="Cambiar inicio"></i>' : ''}
    <div class="tl-t">${it.done ? '✓ ' : ''}${esc(it.title)}</div>
    <div class="tl-s tnum">${timeLabel(it.start, it.end)}</div>
    ${!context && !it.locked ? '<i class="tl-hdl bot" data-h="end" aria-label="Cambiar fin"></i>' : ''}
  </div>`;
}

export function renderTimeline({ items = [], context = [], showNow = false } = {}) {
  const hours = Array.from({ length: 25 }, (_, h) => `<div class="tl-h" style="top:${h * HOUR_PX}px"><span>${String(h % 24).padStart(2, '0')}:00</span></div>`).join('');
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  return `<div class="tl" data-tl style="height:${24 * HOUR_PX}px">
    <div class="tl-grid">${hours}</div>
    <div class="tl-lane" data-lane>
      ${context.map((c) => block(c, { context: true })).join('')}
      ${layout(items).map((it) => block(it)).join('')}
      ${showNow ? `<div class="tl-now" style="top:${px(nowMin)}px"></div>` : ''}
    </div>
  </div>`;
}

/** Desplaza la vista para que se vea el primer bloque (o la hora actual / 7:00) */
export function scrollTimelineIntoView(root, minute) {
  const tl = root.querySelector('[data-tl]');
  if (!tl) return;
  const y = tl.getBoundingClientRect().top + window.scrollY + px(Math.max(0, minute - 60)) - 140;
  window.scrollTo({ top: Math.max(0, y) });
}

let touchGuardInstalled = false;
let dragging = false;
/** En iOS, para impedir el desplazamiento mientras se arrastra hay que cancelar touchmove (no pasivo). */
function installTouchGuard() {
  if (touchGuardInstalled) return;
  touchGuardInstalled = true;
  document.addEventListener('touchmove', (e) => { if (dragging) e.preventDefault(); }, { passive: false });
}

export function bindTimeline(root, { onChange, onTap, onEmptyTap, onSwipe } = {}) {
  const tl = root.querySelector('[data-tl]');
  if (!tl) return;
  installTouchGuard();
  const lane = tl.querySelector('[data-lane]');

  let st = null; // estado del gesto actual

  const minuteAt = (clientY) => ((clientY - lane.getBoundingClientRect().top) / HOUR_PX) * 60;

  function startDrag() {
    if (!st || st.active) return;
    st.active = true;
    dragging = true;
    st.el.classList.add('dragging');
    document.body.classList.add('tl-dragging');
    haptic(15);
    autoScroll();
  }

  function apply(clientY) {
    const dMin = ((clientY + window.scrollY) - st.startPageY) / HOUR_PX * 60;
    const dur = st.origEnd - st.origStart;
    let s = st.origStart;
    let e = st.origEnd;
    if (st.mode === 'move') {
      s = Math.min(Math.max(0, snap(st.origStart + dMin)), 1440 - SNAP, st.maxEnd - dur);
      e = s + dur;
    } else if (st.mode === 'start') {
      s = Math.min(Math.max(0, snap(st.origStart + dMin)), Math.min(st.origEnd, 1440) - SNAP);
    } else {
      e = Math.max(st.origStart + SNAP, Math.min(1440, snap(Math.min(st.origEnd, 1440) + dMin)));
    }
    st.s = s; st.e = e;
    st.el.style.top = `${px(s)}px`;
    st.el.style.height = `${Math.max(px(Math.min(e, 1440) - s), 22)}px`;
    st.el.querySelector('.tl-s').textContent = timeLabel(s, e);
  }

  function autoScroll() {
    if (!st?.active) return;
    const y = st.lastY;
    const edge = 90;
    let dy = 0;
    if (y < edge + 40) dy = -Math.ceil((edge + 40 - y) / 6);
    else if (y > innerHeight - edge - 60) dy = Math.ceil((y - (innerHeight - edge - 60)) / 6);
    if (dy) { window.scrollBy(0, dy); apply(st.lastY); }
    st.raf = requestAnimationFrame(autoScroll);
  }

  function finish(cancelled = false) {
    if (!st) return;
    clearTimeout(st.timer);
    cancelAnimationFrame(st.raf);
    dragging = false;
    document.body.classList.remove('tl-dragging');
    const cur = st;
    st = null;
    cur.el?.classList.remove('dragging', 'pressing');
    if (cancelled) return;
    if (cur.active) {
      if (cur.s !== cur.origStart || cur.e !== cur.origEnd) onChange?.(cur.id, cur.kind, cur.s, cur.e);
    } else if (!cur.moved) {
      if (cur.el) onTap?.(cur.id, cur.kind);
      else onEmptyTap?.(Math.min(1440 - 60, Math.max(0, Math.floor(minuteAt(cur.startY) / SNAP) * SNAP)));
    } else if (cur.swipe && Math.abs(cur.dx) > 70 && Math.abs(cur.dy) < 45) {
      onSwipe?.(cur.dx < 0 ? 1 : -1);
    }
  }

  tl.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || st) return;
    if (e.target.closest('.tl-b.ctx')) return; // los bloques de contexto solo se muestran
    const el = e.target.closest('.tl-b.ed');
    const handle = e.target.closest('.tl-hdl');
    st = {
      el, id: el?.dataset.id, kind: el?.dataset.kind,
      mode: handle ? handle.dataset.h : 'move',
      startX: e.clientX, startY: e.clientY, lastY: e.clientY, startPageY: e.clientY + window.scrollY,
      origStart: el ? Number(el.dataset.start) : 0, origEnd: el ? Number(el.dataset.end) : 0, maxEnd: el ? Number(el.dataset.max) : 1440,
      active: false, moved: false, swipe: !el, pointerId: e.pointerId,
    };
    st.s = st.origStart; st.e = st.origEnd;
    if (el && el.classList.contains('locked')) { st.el = el; st.mode = 'none'; return; }
    if (handle) {
      e.preventDefault();
      tl.setPointerCapture?.(e.pointerId);
      startDrag();
    } else if (el) {
      el.classList.add('pressing');
      if (e.pointerType === 'mouse') st.mouse = true;
      else st.timer = setTimeout(() => { tl.setPointerCapture?.(st.pointerId); startDrag(); }, LONG_PRESS_MS);
    }
  });

  tl.addEventListener('pointermove', (e) => {
    if (!st) return;
    st.lastY = e.clientY;
    st.dx = e.clientX - st.startX;
    st.dy = e.clientY - st.startY;
    const far = Math.hypot(st.dx, st.dy) > MOVE_TOLERANCE;
    if (st.active) { e.preventDefault(); apply(e.clientY); return; }
    if (far) {
      st.moved = true;
      if (st.mouse && st.el && st.mode !== 'none') { tl.setPointerCapture?.(e.pointerId); startDrag(); apply(e.clientY); return; }
      clearTimeout(st.timer); // era un desplazamiento, no una pulsación larga
      st.el?.classList.remove('pressing');
      if (st.el) st.el = null;
    }
  });

  tl.addEventListener('pointerup', () => finish(false));
  tl.addEventListener('pointercancel', () => finish(!st?.swipe));
  tl.addEventListener('contextmenu', (e) => e.preventDefault());
}
