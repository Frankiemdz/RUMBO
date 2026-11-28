/**
 * Temas de color. Los colores están en css/base.css (Noche) y css/themes.css (resto).
 * Aquí solo se aplica el tema elegido y se recuerda para el próximo arranque.
 */
export const THEMES = [
  { id: 'night', name: 'Noche', desc: 'Oscuro y sereno', bar: '#0A0E16', swatches: ['#0A0E16', '#4C8DFF', '#9B7BFF', '#2ECC8F'] },
  { id: 'rosa', name: 'Rosa palo', desc: 'Blanco, rosa palo y marrón', bar: '#FFFFFF', swatches: ['#FFFFFF', '#F7DCE2', '#8E5FA8', '#8B5E4C'] },
  { id: 'salvia', name: 'Salvia', desc: 'Verde salvia, azul suave y crema', bar: '#F5F3EC', swatches: ['#F5F3EC', '#5E8F78', '#7FA3C0', '#BE8D58'] },
];

export function applyTheme(id = 'night') {
  const theme = THEMES.find((t) => t.id === id) || THEMES[0];
  const root = document.documentElement;
  if (theme.id === 'night') delete root.dataset.theme;
  else root.dataset.theme = theme.id;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.bar);
  try { localStorage.setItem('rumbo:theme', theme.id); } catch { /* sin almacenamiento */ }
}
