/**
 * Logo de Rumbo: anillo de progreso (azul → violeta) con una flecha de rumbo.
 * logoMark(tamaño) devuelve el símbolo en SVG; brand() el logo completo enlazado a «Hoy».
 */
let n = 0;

export function logoMark(size = 28) {
  const id = `rumbo-g${n++}`;
  return `<svg class="logo-mark" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true">
    <defs><linearGradient id="${id}" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--blue)"/><stop offset="1" stop-color="var(--violet)"/></linearGradient></defs>
    <circle cx="32" cy="32" r="26" fill="none" stroke="var(--track)" stroke-width="7"/>
    <circle cx="32" cy="32" r="26" fill="none" stroke="url(#${id})" stroke-width="7" stroke-linecap="round"
      stroke-dasharray="130.7 163.4" transform="rotate(-90 32 32)"/>
    <path d="M32 14 L44 46 L32 39 Z" fill="var(--text-2)"/>
    <path d="M32 14 L20 46 L32 39 Z" fill="var(--text)"/>
  </svg>`;
}

export function brand() {
  return `<button class="brand" data-nav="home" aria-label="Rumbo, ir a Hoy">${logoMark(24)}<span>Rumbo</span></button>`;
}
