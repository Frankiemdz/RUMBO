/**
 * Exportación a Apple Calendar mediante archivos .ics (RFC 5545).
 *
 * iOS no permite que una PWA escriba directamente en el calendario. Lo compatible es:
 *   1) generar un .ics,
 *   2) abrirlo con la hoja de compartir de iOS (Web Share API con archivos) o descargarlo;
 *      iOS muestra entonces «Añadir al calendario» / «Añadir todo».
 *
 * Para reducir duplicados cada evento lleva un UID estable (id de la tarea/turno) y la app
 * guarda cuándo se exportó, avisando antes de exportarlo de nuevo.
 */
import { store } from '../core/store.js';
import { addDays, weekday } from '../core/date.js';
import { shiftInterval, SHIFT_TYPES } from './shifts.js';

const DOMAIN = 'rumbo.app';
const BYDAY = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];

export function escapeText(s = '') {
  return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Pliega líneas a 75 octetos como exige el estándar */
export function fold(line) {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out = [];
  let cur = '';
  let curLen = 0;
  for (const ch of line) {
    const len = new TextEncoder().encode(ch).length;
    if (curLen + len > (out.length ? 74 : 75)) { out.push(cur); cur = ''; curLen = 0; }
    cur += ch; curLen += len;
  }
  out.push(cur);
  return out.join('\r\n ');
}

const compactDate = (iso) => iso.replace(/-/g, '');
const localDT = (iso, hhmm) => `${compactDate(iso)}T${hhmm.replace(':', '')}00`;
const utcStamp = (ms = Date.now()) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

function minToDT(iso, minutes) {
  const day = addDays(iso, Math.floor(minutes / 1440));
  const m = minutes % 1440;
  return localDT(day, `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
}

/**
 * Evento a partir de una tarea. Si es recurrente se exporta con RRULE
 * (una sola entrada en el calendario que se repite) y EXDATE para los días saltados.
 */
export function taskToEvent(task, { occurrence } = {}) {
  const cat = task.categoryId ? store.get('categories', task.categoryId) : null;
  const date = occurrence || task.date;
  const ev = {
    uid: occurrence ? `${task.id}-${compactDate(occurrence)}@${DOMAIN}` : `${task.id}@${DOMAIN}`,
    title: task.title,
    description: task.description || '',
    categories: cat?.name,
    sequence: Math.floor((task.updatedAt || Date.now()) / 1000) % 100000,
  };
  if (task.startTime) {
    ev.start = localDT(date, task.startTime);
    const [sh, sm] = task.startTime.split(':').map(Number);
    let endMin = task.endTime ? Number(task.endTime.slice(0, 2)) * 60 + Number(task.endTime.slice(3)) : sh * 60 + sm + 30;
    const startMin = sh * 60 + sm;
    if (endMin <= startMin) endMin += 1440;
    ev.end = minToDT(date, endMin);
  } else {
    ev.allDay = true;
    ev.start = compactDate(date);
    ev.end = compactDate(addDays(date, 1));
  }
  if (!occurrence && task.recurrence?.type === 'weekly') {
    // DTSTART debe coincidir con un día de la regla: buscar el primero válido
    let first = task.date;
    for (let i = 0; i < 7 && !task.recurrence.days.includes(weekday(first)); i++) first = addDays(first, 1);
    if (first !== task.date) return taskToEvent({ ...task, date: first }, {});
    const until = task.endDate ? `;UNTIL=${compactDate(task.endDate)}T235959` : '';
    ev.rrule = `FREQ=WEEKLY;BYDAY=${task.recurrence.days.map((d) => BYDAY[d]).join(',')}${until}`;
    ev.exdates = (task.skipDates || []).map((d) => (task.startTime ? localDT(d, task.startTime) : compactDate(d)));
  }
  return ev;
}

export function shiftToEvent(s) {
  const { start, end } = shiftInterval(s);
  const type = SHIFT_TYPES[s.type]?.label || 'Turno';
  const desc = [s.breakMin ? `Pausa: ${s.breakMin} min` : '', s.notes || ''].filter(Boolean).join('\n');
  return {
    uid: `${s.id}@${DOMAIN}`,
    title: `Trabajo · ${type}`,
    description: desc,
    categories: 'Trabajo',
    start: minToDT(s.date, start),
    end: minToDT(s.date, end),
    sequence: Math.floor((s.updatedAt || Date.now()) / 1000) % 100000,
  };
}

export function studyToEvent(s, subjectName = '') {
  const isHobby = s.kind === 'hobby';
  const start = Number(s.start.slice(0, 2)) * 60 + Number(s.start.slice(3));
  let end = Number(s.end.slice(0, 2)) * 60 + Number(s.end.slice(3));
  if (end <= start) end += 1440;
  return {
    uid: `${s.id}@${DOMAIN}`,
    title: `${isHobby ? (subjectName || 'Para ti') : `Estudio${subjectName ? ` · ${subjectName}` : ''}`}${s.topic ? ` · ${s.topic}` : ''}`,
    description: s.notes || '',
    categories: isHobby ? 'Para ti' : 'Estudio',
    start: minToDT(s.date, start),
    end: minToDT(s.date, end),
    sequence: Math.floor((s.updatedAt || Date.now()) / 1000) % 100000,
  };
}

export function buildCalendar(events, name = 'Rumbo') {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Rumbo//Organizacion personal//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(name)}`,
  ];
  const stamp = utcStamp();
  for (const ev of events) {
    lines.push('BEGIN:VEVENT', `UID:${ev.uid}`, `DTSTAMP:${stamp}`, `SEQUENCE:${ev.sequence || 0}`);
    if (ev.allDay) {
      lines.push(`DTSTART;VALUE=DATE:${ev.start}`, `DTEND;VALUE=DATE:${ev.end}`);
    } else {
      // Hora "flotante" (sin zona): el calendario la interpreta en la hora local del iPhone
      lines.push(`DTSTART:${ev.start}`, `DTEND:${ev.end}`);
    }
    if (ev.rrule) lines.push(`RRULE:${ev.rrule}`);
    for (const ex of ev.exdates || []) lines.push(ev.allDay ? `EXDATE;VALUE=DATE:${ex}` : `EXDATE:${ex}`);
    lines.push(`SUMMARY:${escapeText(ev.title)}`);
    if (ev.description) lines.push(`DESCRIPTION:${escapeText(ev.description)}`);
    if (ev.categories) lines.push(`CATEGORIES:${escapeText(ev.categories)}`);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

/**
 * Comparte o descarga un archivo.
 * En iPhone usa la hoja de compartir nativa (Web Share API nivel 2) si está disponible.
 * @returns {'shared'|'downloaded'|'cancelled'}
 */
export async function shareFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const file = new File([blob], filename, { type: mime });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: filename });
      return 'shared';
    } catch (err) {
      if (err.name === 'AbortError') return 'cancelled';
      console.warn('[share] fallo, se descarga:', err);
    }
  }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'downloaded';
}

export const shareICS = (filename, events, name) => shareFile(filename, buildCalendar(events, name), 'text/calendar');

/** Marca registros como exportados (para el aviso de duplicados) */
export async function markExported(collection, records) {
  const now = Date.now();
  await store.putMany(collection, records.map((r) => ({ ...r, calendarExportedAt: now })));
}
