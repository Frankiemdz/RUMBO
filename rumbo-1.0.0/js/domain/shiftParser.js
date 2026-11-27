/**
 * Intérprete de horarios en lenguaje sencillo.
 *
 * Ejemplos admitidos:
 *   «Lunes 9-17, martes 14-22, miércoles libre, jueves 10-18 y viernes 12-20»
 *   «lunes a viernes 9:30-17:30»      (rangos de días)
 *   «sábado y domingo libre»
 *   «martes 10-14 y 17-21»            (turno partido)
 *   «jueves 22-6»                     (termina después de medianoche)
 *   «15/12 de 8 a 15»                 (fechas concretas dd/mm)
 *   «viernes vacaciones», «L 9-17, X 14-22»
 *
 * Devuelve una lista de entradas para previsualizar y corregir antes de guardar:
 *   { date, kind: 'shift' | 'rest' | 'vacation', start?, end?, type?, source }
 * y una lista de fragmentos que no se han entendido.
 *
 * Preparado para una futura importación desde foto (OCR): el texto reconocido
 * se pasaría por este mismo intérprete (ver importFromImage en docs/ARQUITECTURA.md).
 */
import { addDays, startOfWeek, fromISO, toISO } from '../core/date.js';
import { inferType } from './shifts.js';

const DAY_WORDS = [
  ['lunes', 'lun', 'l'],
  ['martes', 'mar', 'm'],
  ['miercoles', 'mie', 'x'],
  ['jueves', 'jue', 'j'],
  ['viernes', 'vie', 'v'],
  ['sabado', 'sab', 's'],
  ['domingo', 'dom', 'd'],
];

const normalize = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

function dayIndex(word) {
  const w = word.replace(/\.$/, '');
  return DAY_WORDS.findIndex((alts) => alts.includes(w));
}

const pad = (n) => String(n).padStart(2, '0');

function toHHMM(h, m) {
  const hh = Number(h);
  const mm = Number(m || 0);
  if (Number.isNaN(hh) || hh > 24 || mm > 59) return null;
  return `${pad(hh % 24)}:${pad(mm)}`;
}

const TIME = String.raw`(\d{1,2})(?:[:.h](\d{2}))?\s*h?`;
const RANGE_RE = new RegExp(String.raw`(?:de\s+)?${TIME}\s*(?:-|–|a|hasta)\s*${TIME}`, 'g');
const DATE_RE = /(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/g;

function resolveDate(d, m, y, refIso) {
  const ref = fromISO(refIso);
  let year = y ? Number(y.length === 2 ? `20${y}` : y) : ref.getFullYear();
  const date = new Date(year, Number(m) - 1, Number(d));
  if (!y && date < new Date(ref.getFullYear(), ref.getMonth() - 2, 1)) date.setFullYear(year + 1);
  return toISO(date);
}

/**
 * @param {string} text  texto a interpretar
 * @param {string} weekStartIso  lunes de la semana a la que se refieren los días
 */
export function parseSchedule(text, weekStartIso) {
  const monday = startOfWeek(weekStartIso);
  const entries = [];
  const unparsed = [];
  // Separar por comas, punto y coma, saltos de línea y la conjunción «y»
  const segments = normalize(text)
    .split(/[,;\n]+|\s+y\s+|\s+e\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  let pendingDates = [];   // días sin horario que esperan al siguiente fragmento («lunes y martes 9-17»)
  let lastDates = [];      // para turnos partidos («martes 10-14 y 17-21»)

  for (const seg of segments) {
    const dates = [];
    // Fechas concretas
    let work = seg.replace(DATE_RE, (_, d, m, y) => { dates.push(resolveDate(d, m, y, monday)); return ' '; });
    // Rangos de días: «lunes a viernes»
    work = work.replace(/\b([a-z]+)\.?\s+(?:a|al|hasta)\s+([a-z]+)\b/g, (full, a, b) => {
      const i = dayIndex(a); const j = dayIndex(b);
      if (i < 0 || j < 0) return full;
      for (let k = i; k <= (j >= i ? j : j + 7); k++) dates.push(addDays(monday, k % 7));
      return ' ';
    });
    // Días sueltos (palabras completas, para no confundir «a» o «de»)
    for (const word of work.split(/\s+/)) {
      const i = dayIndex(word);
      if (i >= 0) dates.push(addDays(monday, i));
    }

    const ranges = [...work.matchAll(RANGE_RE)].map((m) => ({ start: toHHMM(m[1], m[2]), end: toHHMM(m[3], m[4]) }))
      .filter((r) => r.start && r.end && r.start !== r.end);
    const isRest = /\b(libre|descanso|fiesta|off)\b/.test(work);
    const isVacation = /\bvacacion/.test(work);
    const isNight = /\bnoche\b/.test(work);

    let target = dates.length ? [...pendingDates, ...dates] : (ranges.length ? (pendingDates.length ? pendingDates : null) : null);

    if (!target && ranges.length && lastDates.length) {
      // Fragmento solo con horas: segunda parte de un turno partido
      for (const d of lastDates) {
        const prev = entries.filter((e) => e.date === d && e.kind === 'shift');
        prev.forEach((e) => { e.type = 'split'; });
        ranges.forEach((r) => entries.push({ date: d, kind: 'shift', ...r, type: 'split', source: seg }));
      }
      continue;
    }

    if (!target) {
      if (dates.length === 0 && !ranges.length && !isRest && !isVacation) unparsed.push(seg);
      continue;
    }

    if (!ranges.length && !isRest && !isVacation) {
      pendingDates = target; // esperar al siguiente fragmento
      continue;
    }

    for (const date of target) {
      if (isVacation) entries.push({ date, kind: 'vacation', source: seg });
      else if (isRest) entries.push({ date, kind: 'rest', source: seg });
      else {
        const split = ranges.length > 1;
        ranges.forEach((r) => entries.push({ date, kind: 'shift', ...r, type: isNight ? 'night' : inferType(r.start, r.end, split), source: seg }));
      }
    }
    pendingDates = [];
    lastDates = target;
  }
  if (pendingDates.length) unparsed.push('Días sin horario: ' + pendingDates.join(', '));

  entries.sort((a, b) => a.date.localeCompare(b.date) || (a.start || '').localeCompare(b.start || ''));
  return { entries, unparsed };
}
