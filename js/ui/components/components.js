/**
 * Componentes de presentación reutilizables. Devuelven cadenas HTML
 * (renderizado por plantillas) y usan atributos data-action para los eventos.
 */
import { esc, pct } from '../../core/utils.js';
import { icon } from './icons.js';
import { categoryById } from '../../domain/categories.js';
import { isDone, PRIORITIES, priorityOf } from '../../domain/tasks.js';
import { TIERS } from '../../domain/achievements.js';
import { SHIFT_TYPES, shiftMinutes, isOvernight } from '../../domain/shifts.js';
import { formatDuration, today, formatShort } from '../../core/date.js';
import { subjectById, sessionMinutes, kindOf } from '../../domain/study.js';
import { kindUI } from '../blockKinds.js';

export function ring(value, { size = 76, stroke = 8, color = 'var(--blue)', label = '', font = 18 } = {}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const off = c * (1 - Math.min(1, Math.max(0, value)));
  return `<div class="ring" style="width:${size}px;height:${size}px">
    <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
      <circle class="track" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke-width="${stroke}"/>
      <circle class="bar" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}"
        stroke-dasharray="${c}" stroke-dashoffset="${off}"/>
    </svg>
    <div class="val" style="font-size:${font}px"><div>${pct(value)}%${label ? `<small>${esc(label)}</small>` : ''}</div></div>
  </div>`;
}

export const barLine = (value, color = 'var(--blue)', cls = '') =>
  `<div class="bar-line ${cls}" style="--c:${color}"><i style="width:${pct(value)}%"></i></div>`;

export function checkbox({ on, color = 'var(--blue)', action, attrs = '', round = false, label = 'Completar' }) {
  return `<button class="check ${on ? 'on' : ''} ${round ? 'round' : ''}" style="--c:${color}" data-action="${action}" ${attrs}
    role="checkbox" aria-checked="${on}" aria-label="${esc(label)}">${icon('check')}</button>`;
}

export function categoryTag(categoryId) {
  const c = categoryById(categoryId);
  return c ? `<span class="tag" style="--c:${c.color}">${esc(c.name)}</span>` : '';
}

export function priorityTag(task) {
  const p = PRIORITIES[priorityOf(task)];
  return `<span class="tag" style="--c:${p.color}">${esc(p.short)}</span>`;
}

export function taskRow(task, date, { showDate = false, showPriority = false } = {}) {
  const done = isDone(task.id, date);
  const p = PRIORITIES[priorityOf(task)];
  const cat = categoryById(task.categoryId);
  const time = task.startTime ? `${task.startTime}${task.endTime ? `–${task.endTime}` : ''}` : '';
  const dateLabel = !date ? 'Sin fecha' : date === today() ? 'Hoy' : formatShort(date);
  return `<div class="task ${done ? 'done' : ''}" style="--p:${p.color}" data-task="${task.id}" data-date="${date || ''}">
    ${checkbox({ on: done, color: p.color, action: 'toggle-task', attrs: `data-id="${task.id}" data-date="${date || ''}"`, label: task.title })}
    <div class="body" data-action="open-task" data-id="${task.id}" data-date="${date || ''}">
      <div class="t">${esc(task.title)}</div>
      <div class="meta">
        ${showPriority ? priorityTag(task) : ''}
        ${cat ? `<span class="dot" style="--c:${cat.color}"></span><span>${esc(cat.name)}</span>` : ''}
        ${showDate ? `<span>${dateLabel}</span>` : ''}
        ${time ? `<span class="tnum">${time}</span>` : ''}
        ${task.estimateMin ? `<span class="tnum">≈ ${formatDuration(task.estimateMin)}</span>` : ''}
        ${task.recurrence?.type === 'weekly' ? '<span>↻ repetida</span>' : ''}
        ${task.optional ? '<span>opcional</span>' : ''}
      </div>
    </div>
  </div>`;
}

export function shiftRow(s, { action = 'open-shift' } = {}) {
  const t = SHIFT_TYPES[s.type] || SHIFT_TYPES.custom;
  return `<div class="shift-row" style="--c:${t.color}" data-action="${action}" data-id="${s.id}">
    <div class="ico">${icon('briefcase')}</div>
    <div class="grow">
      <div class="t">Trabajo · ${t.label}</div>
      <div class="meta tnum">${s.start}–${s.end}${isOvernight(s) ? ' (+1 día)' : ''} · ${formatDuration(shiftMinutes(s))}${s.breakMin ? ` · pausa ${s.breakMin} min` : ''}</div>
    </div>
  </div>`;
}

export function studyRow(s) {
  const subj = subjectById(s.subjectId);
  const ui = kindUI(kindOf(s));
  const color = subj?.color || ui.defaultColor;
  const title = kindOf(s) === 'hobby' ? esc(subj?.name || 'Para ti') : `Estudio${subj ? ` · ${esc(subj.name)}` : ''}`;
  return `<div class="task study-row ${s.done ? 'done' : ''}" style="--p:${color}">
    ${checkbox({ on: s.done, color, action: 'toggle-study', attrs: `data-id="${s.id}"`, label: ui.session })}
    <div class="body" data-action="open-study" data-id="${s.id}">
      <div class="t">${icon(ui.icon, 'inline-ico')} ${title}</div>
      <div class="meta"><span class="tnum">${s.start}–${s.end}</span><span>${formatDuration(sessionMinutes(s))}</span>${s.topic ? `<span>${esc(s.topic)}</span>` : ''}</div>
    </div>
  </div>`;
}

export function medal(a, size = '') {
  const color = TIERS[a.tier]?.color || 'var(--gold)';
  return `<div class="medal ${size} ${a.unlocked === false ? 'locked' : ''}" style="--c:${color}">${icon(a.icon || 'star')}</div>`;
}

export function empty(iconName, title, text = '') {
  return `<div class="empty">${icon(iconName)}<b>${esc(title)}</b>${esc(text)}</div>`;
}

export function segmented(options, value, action) {
  return `<div class="seg" role="tablist">${options.map(([v, l]) =>
    `<button class="${v === value ? 'on' : ''}" data-action="${action}" data-value="${v}" role="tab" aria-selected="${v === value}">${esc(l)}</button>`).join('')}</div>`;
}
