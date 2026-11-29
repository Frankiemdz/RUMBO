/**
 * «Secciones»: una sola pantalla con accesos grandes a todo lo que se organiza en la app.
 * Mantiene la barra de abajo corta: Hoy · Agenda · Tareas · Secciones.
 */
import { esc, pct } from '../../core/utils.js';
import { today, startOfWeek, addDays, formatDuration } from '../../core/date.js';
import { icon } from '../components/icons.js';
import { periodProgress } from '../../domain/goals.js';
import { minutesInRange } from '../../domain/shifts.js';
import { weekSummary } from '../../domain/study.js';
import { computeStreaks } from '../../domain/streaks.js';
import { openFocus } from '../focus.js';

export const sections = {
  actions: {
    focus() { openFocus(); },
  },
  id: 'sections',
  header: () => '<div><h1>Secciones</h1><div class="sub">Todo lo que organizas, en un sitio</div></div>',
  render() {
    const t = today();
    const monday = startOfWeek(t);
    const month = periodProgress('month');
    const work = minutesInRange(monday, addDays(monday, 6));
    const study = weekSummary(t, 'study');
    const forYou = weekSummary(t, 'hobby');
    const streak = computeStreaks(t);
    const cards = [
      { nav: 'goals', label: 'Objetivos', ic: 'target', c: 'var(--green)', stat: month.count ? `${pct(month.percent)}% este mes` : 'Sin objetivos aún' },
      { nav: 'work', label: 'Trabajo', ic: 'briefcase', c: 'var(--work)', stat: work ? `${formatDuration(work)} esta semana` : 'Sin turnos esta semana' },
      { nav: 'study', label: 'Estudio', ic: 'book', c: 'var(--violet)', stat: study.planned ? `${formatDuration(study.done)} de ${formatDuration(study.planned)}` : 'Nada planificado' },
      { nav: 'hobbies', label: 'Para ti', ic: 'palette', c: 'var(--teal)', stat: forYou.planned ? `${formatDuration(forYou.planned)} reservadas` : 'Reserva un rato' },
      { action: 'focus', label: 'Concentración', ic: 'clock', c: 'var(--violet)', stat: 'Temporizador de foco' },
      { nav: 'progress', label: 'Datos y logros', ic: 'chart', c: 'var(--orange)', stat: streak.current ? `${streak.current} días de racha` : 'Tu progreso' },
    ];
    return `<div class="section-grid">${cards.map((x) => `<button class="section-card ${x.wide ? 'wide' : ''}" ${x.nav ? `data-nav="${x.nav}"` : `data-action="${x.action}"`} style="--c:${x.c}">
      <span class="ico">${icon(x.ic)}</span><b>${esc(x.label)}</b><small>${esc(x.stat)}</small></button>`).join('')}</div>`;
  },
};
