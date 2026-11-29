import { openSheet } from './components/overlay.js';
import { store } from '../core/store.js';

/**
 * Temas de color. Los colores están en css/base.css (Noche) y css/themes.css (resto).
 * Aquí solo se aplica el tema elegido y se recuerda para el próximo arranque.
 */
export const THEMES = [
  { id: 'salvia', name: 'Salvia', desc: 'Verde salvia, azul suave y crema', bar: '#F5F3EC', swatches: ['#F5F3EC', '#5E8F78', '#7FA3C0', '#BE8D58'] },
  { id: 'rosa', name: 'Pale', desc: 'Blanco, rosa palo y marrón', bar: '#FFFFFF', swatches: ['#FFFFFF', '#F7DCE2', '#8E5FA8', '#8B5E4C'] },
  { id: 'night', name: 'Noche', desc: 'Oscuro y sereno', bar: '#0A0E16', swatches: ['#0A0E16', '#4C8DFF', '#9B7BFF', '#2ECC8F'] },
];

export const DEFAULT_THEME = 'salvia';

export function applyTheme(id = DEFAULT_THEME) {
  const theme = THEMES.find((t) => t.id === id) || THEMES.find((t) => t.id === DEFAULT_THEME);
  const root = document.documentElement;
  if (theme.id === 'night') delete root.dataset.theme;
  else root.dataset.theme = theme.id;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.bar);
  try { localStorage.setItem('rumbo:theme', theme.id); } catch { /* sin almacenamiento */ }
}

/** Tarjetas de tema reutilizables (Ajustes y selector rápido) */
export function themeCards(current) {
  return `<div class="theme-grid">${THEMES.map((t) => `<button type="button" class="theme-opt ${current === t.id ? 'on' : ''}" data-action="theme" data-id="${t.id}" aria-pressed="${current === t.id}">
    <span class="sw">${t.swatches.map((c) => `<i style="background:${c}"></i>`).join('')}</span>
    <b>${t.name}</b><small>${t.desc}</small></button>`).join('')}</div>`;
}

export async function setTheme(id) {
  applyTheme(id);
  const used = [...new Set([...(store.settings.themesUsed || []), id])];
  await store.updateSettings({ theme: id, themeChosen: true, themesUsed: used });
}

/** Selector rápido desde el inicio: el tema cambia al instante para poder comparar */
export function openThemePicker() {
  openSheet({
    title: 'Elige tu tema',
    body: `<div data-cards>${themeCards(store.settings.theme)}</div>
      <p class="hint" style="margin:0">Se aplica al momento. Puedes cambiarlo cuando quieras.</p>`,
    onMount(el) {
      el.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-action="theme"]');
        if (!b) return;
        await setTheme(b.dataset.id);
        el.querySelector('[data-cards]').innerHTML = themeCards(b.dataset.id);
      });
    },
  });
}
