/** Utilidades genéricas sin dependencias de dominio. */

export function uid(prefix = '') {
  const rnd = (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);
  return prefix ? `${prefix}_${rnd}` : rnd;
}

/** Escapa texto para insertarlo de forma segura en HTML */
export function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const clamp = (v, min = 0, max = 1) => Math.min(max, Math.max(min, v));

export const pct = (v) => Math.round(clamp(v) * 100);

export function debounce(fn, ms = 50) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

/** Vibración háptica ligera (Android; en iOS Safari no está disponible y se ignora) */
export function haptic(ms = 10) {
  try { navigator.vibrate?.(ms); } catch { /* sin soporte */ }
}
