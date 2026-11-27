/**
 * Validación de datos de entrada. Cada validador devuelve un array de errores
 * (vacío si todo es correcto). Se usa tanto en formularios como al importar copias.
 */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export class ValidationError extends Error {
  constructor(errors) {
    super(errors.join('\n'));
    this.errors = errors;
  }
}

export function assertValid(errors) {
  if (errors.length) throw new ValidationError(errors);
}

export function validateTask(t) {
  const e = [];
  if (!t.title || !t.title.trim()) e.push('El nombre de la actividad es obligatorio.');
  if (t.title && t.title.length > 120) e.push('El nombre es demasiado largo (máx. 120).');
  if (t.date && !ISO_DATE.test(t.date)) e.push('La fecha no es válida.');
  if (![1, 2, 3, 4].includes(Number(t.priority))) e.push('Elige la prioridad de la tarea.');
  if (t.estimateMin != null && t.estimateMin !== '' && !(Number(t.estimateMin) > 0 && Number(t.estimateMin) <= 1440)) e.push('El tiempo estimado no es válido.');
  if (!t.date && (t.startTime || t.recurrence?.type === 'weekly')) e.push('Para poner hora o repetición, elige una fecha.');
  if (t.startTime && !HHMM.test(t.startTime)) e.push('La hora de inicio no es válida.');
  if (t.endTime && !HHMM.test(t.endTime)) e.push('La hora de fin no es válida.');
  if (t.endTime && !t.startTime) e.push('Indica la hora de inicio si pones hora de fin.');
  if (t.recurrence?.type === 'weekly' && !(t.recurrence.days || []).length) e.push('Elige al menos un día de repetición.');
  return e;
}

export function validateGoal(g) {
  const e = [];
  if (!g.title || !g.title.trim()) e.push('El objetivo necesita un nombre.');
  if (!['week', 'month', 'year'].includes(g.period)) e.push('Periodo no válido.');
  if (g.kind === 'numeric' && !(Number(g.target) > 0)) e.push('La meta numérica debe ser mayor que 0.');
  return e;
}

export function validateShift(s) {
  const e = [];
  if (!ISO_DATE.test(s.date || '')) e.push('Fecha del turno no válida.');
  if (!HHMM.test(s.start || '')) e.push('Hora de entrada no válida.');
  if (!HHMM.test(s.end || '')) e.push('Hora de salida no válida.');
  if (s.start && s.end && s.start === s.end) e.push('La entrada y la salida no pueden ser iguales.');
  if (s.breakMin != null && (s.breakMin < 0 || s.breakMin > 600)) e.push('La pausa no es válida.');
  return e;
}

export function validateCategory(c) {
  const e = [];
  if (!c.name || !c.name.trim()) e.push('La categoría necesita un nombre.');
  return e;
}

export { ISO_DATE, HHMM };
