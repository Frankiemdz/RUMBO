/**
 * «Enviar sugerencia»: abre el correo del dispositivo con un mensaje ya preparado
 * (versión, dispositivo y tema incluidos) para que dar feedback cueste un solo toque.
 */
import { store } from '../core/store.js';
import { APP_NAME, APP_VERSION, FEEDBACK_EMAIL } from '../config.js';
import { THEMES } from './theme.js';

/** Descripción corta y legible del dispositivo a partir del navegador */
export function deviceSummary() {
  const ua = navigator.userAgent;
  let device = 'Otro dispositivo';
  const ios = ua.match(/(iPhone|iPad|iPod).*?OS (\d+)[_.](\d+)/);
  const android = ua.match(/Android (\d+(\.\d+)?)/);
  if (ios) device = `${ios[1]} con iOS ${ios[2]}.${ios[3]}`;
  else if (android) device = `Android ${android[1]}`;
  else if (/Macintosh/.test(ua)) device = 'Mac';
  else if (/Windows/.test(ua)) device = 'Windows';
  else if (/Linux/.test(ua)) device = 'Linux';
  const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  return `${device} · ${installed ? 'app instalada' : 'en el navegador'} · ${innerWidth}×${innerHeight}`;
}

export function openFeedback() {
  const theme = THEMES.find((t) => t.id === store.settings.theme)?.name || 'Noche';
  const subject = `Sugerencia para ${APP_NAME} v${APP_VERSION}`;
  const body = [
    '¿Qué te ha gustado?',
    '',
    '',
    '¿Qué mejorarías o qué echas de menos?',
    '',
    '',
    '¿Algo que no funcione bien? (cuéntame qué hacías cuando pasó)',
    '',
    '',
    '— — —',
    `Versión: ${APP_VERSION}`,
    `Dispositivo: ${deviceSummary()}`,
    `Tema: ${theme}`,
  ].join('\n');
  location.href = `mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
