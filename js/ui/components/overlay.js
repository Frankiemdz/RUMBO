/**
 * Superposiciones: hoja inferior (bottom sheet), confirmaciones, avisos (toast)
 * y celebración de logros.
 */
import { esc } from '../../core/utils.js';
import { icon } from './icons.js';
import { medal } from './components.js';
import { TIERS } from '../../domain/achievements.js';

const stack = [];

/**
 * Abre una hoja inferior.
 * @param {{title:string, body:string, foot?:string, onMount?:(el:HTMLElement, close:Function)=>void, onClose?:Function}} opts
 */
export function openSheet({ title, body, foot = '', onMount, onClose }) {
  const backdrop = document.createElement('div');
  backdrop.className = 'sheet-backdrop';
  const el = document.createElement('div');
  el.className = 'sheet';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.innerHTML = `<div class="grab"></div>
    <div class="sheet-head"><h2>${esc(title)}</h2><button class="icon-btn" data-close aria-label="Cerrar">${icon('x')}</button></div>
    <div class="sheet-body">${body}</div>
    ${foot ? `<div class="sheet-foot">${foot}</div>` : ''}`;
  document.body.append(backdrop, el);
  document.body.style.overflow = 'hidden';

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    el.classList.remove('open');
    backdrop.classList.remove('open');
    stack.splice(stack.indexOf(close), 1);
    if (!stack.length) document.body.style.overflow = '';
    setTimeout(() => { el.remove(); backdrop.remove(); }, 320);
    onClose?.();
  };
  stack.push(close);
  // En móvil, el «click» del mismo toque que abrió la hoja puede caer sobre el fondo y cerrarla
  // al instante (pasaba al tocar la línea de tiempo). Se ignoran los toques del primer instante.
  const openedAt = Date.now();
  backdrop.addEventListener('click', () => { if (Date.now() - openedAt > 450) close(); });
  el.querySelector('[data-close]').addEventListener('click', close);

  // Deslizar hacia abajo desde la cabecera para cerrar
  let startY = null;
  const head = el.querySelector('.sheet-head');
  [head, el.querySelector('.grab')].forEach((h) => {
    h.addEventListener('touchstart', (e) => { startY = e.touches[0].clientY; }, { passive: true });
    h.addEventListener('touchmove', (e) => {
      if (startY == null) return;
      const dy = Math.max(0, e.touches[0].clientY - startY);
      el.style.transition = 'none';
      el.style.transform = `translateY(${dy}px)`;
    }, { passive: true });
    h.addEventListener('touchend', (e) => {
      const dy = e.changedTouches[0].clientY - (startY ?? 0);
      el.style.transition = '';
      el.style.transform = '';
      startY = null;
      if (dy > 90) close();
    });
  });

  requestAnimationFrame(() => requestAnimationFrame(() => { el.classList.add('open'); backdrop.classList.add('open'); }));
  onMount?.(el, close);
  return { el, close };
}

export const closeAllSheets = () => [...stack].reverse().forEach((c) => c());

/**
 * Pide elegir una opción. Devuelve el valor elegido o null.
 * @param {string} title
 * @param {{label:string, value:any, style?:string}[]} options
 */
export function choose(title, options, message = '') {
  return new Promise((resolve) => {
    let value = null;
    openSheet({
      title,
      body: `${message ? `<p class="muted" style="margin:0">${esc(message)}</p>` : ''}
        <div class="stack">${options.map((o, i) => `<button class="btn block ${o.style || ''}" data-i="${i}">${esc(o.label)}</button>`).join('')}</div>`,
      onMount(el, close) {
        el.querySelectorAll('[data-i]').forEach((b) => b.addEventListener('click', () => { value = options[Number(b.dataset.i)].value; close(); }));
      },
      onClose: () => resolve(value),
    });
  });
}

export const confirmAction = (title, message, label = 'Confirmar', style = 'danger') =>
  choose(title, [{ label, value: true, style }, { label: 'Cancelar', value: false }], message).then(Boolean);

// ---------- Toast ----------
let wrap;
export function toast(message, { action, onAction, duration = 2600 } = {}) {
  if (!wrap) {
    wrap = document.createElement('div');
    wrap.className = 'toast-wrap';
    wrap.setAttribute('aria-live', 'polite');
    document.body.append(wrap);
  }
  const t = document.createElement('div');
  t.className = 'toast';
  t.innerHTML = `<span>${esc(message)}</span>${action ? `<button>${esc(action)}</button>` : ''}`;
  wrap.append(t);
  const remove = () => { t.classList.add('out'); setTimeout(() => t.remove(), 260); };
  t.querySelector('button')?.addEventListener('click', () => { onAction?.(); remove(); });
  setTimeout(remove, duration);
}

// ---------- Celebración de logros ----------
const queue = [];
let showing = false;

export function celebrate(achievements) {
  queue.push(...achievements);
  if (!showing) next();
}

function next() {
  const a = queue.shift();
  if (!a) { showing = false; return; }
  showing = true;
  const el = document.createElement('div');
  el.className = 'celebrate';
  el.innerHTML = `<div class="box">
    ${medal(a, 'lg')}
    <div class="kicker">Logro desbloqueado · ${esc(TIERS[a.tier]?.label || '')}</div>
    <h2>${esc(a.name)}</h2>
    <p>${esc(a.description || '')}</p>
    <button class="btn accent">¡Genial!</button>
  </div>`;
  document.body.append(el);
  sparks(TIERS[a.tier]?.color);
  const close = () => { el.remove(); setTimeout(next, 150); };
  el.querySelector('button').addEventListener('click', close);
  el.addEventListener('click', (e) => { if (e.target === el) close(); });
}

/** Pequeña lluvia de chispas (sobria, sin confeti infantil) */
export function sparks(color = '#E8C25A', x = innerWidth / 2, y = innerHeight / 2 - 60, n = 18) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const colors = [color, '#4C8DFF', '#9B7BFF', '#2ECC8F'];
  for (let i = 0; i < n; i++) {
    const s = document.createElement('i');
    s.className = 'spark';
    const ang = (Math.PI * 2 * i) / n + Math.random() * 0.4;
    const dist = 70 + Math.random() * 90;
    s.style.cssText = `left:${x}px;top:${y}px;background:${colors[i % colors.length]};--dx:${Math.cos(ang) * dist}px;--dy:${Math.sin(ang) * dist}px`;
    document.body.append(s);
    setTimeout(() => s.remove(), 1100);
  }
}
