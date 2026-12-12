import { scope } from './store.js';
import { h, localDate } from './ui.js';

export const AREAS = [
  { id: 'calves', name: 'Икры', type: 'muscle' },
  { id: 'thighs', name: 'Бёдра', type: 'muscle' },
  { id: 'glutes', name: 'Ягодицы', type: 'muscle' },
  { id: 'shoulders', name: 'Плечи и предплечья', type: 'muscle' },
  { id: 'shins', name: 'Голени спереди', type: 'joint' },
  { id: 'achilles', name: 'Ахиллово сухожилие', type: 'joint' },
  { id: 'ankles', name: 'Голеностоп', type: 'joint' },
  { id: 'feet', name: 'Стопы', type: 'joint' },
  { id: 'knees', name: 'Колени', type: 'joint' },
  { id: 'back', name: 'Поясница', type: 'joint' },
];

export const LEVELS = ['нет', 'немного', 'сильно'];

const store = () => scope('core.body');

export function areas(ids) {
  return ids?.length ? AREAS.filter((a) => ids.includes(a.id)) : AREAS;
}

export function area(id) {
  return AREAS.find((a) => a.id === id);
}

export function reports() {
  return store().get('soreness', []);
}

export function report(levels, date = localDate()) {
  const clean = Object.fromEntries(Object.entries(levels).filter(([, v]) => v > 0));
  const all = reports();
  all.push({ date, at: new Date().toISOString(), areas: clean });
  store().set('soreness', all);
}

export function picker(ids, initial = {}) {
  const levels = { ...initial };
  const list = h('div', { class: 'pain-list' });
  const draw = () => list.replaceChildren(...areas(ids).map((a) => h('div', { class: 'pain-row' },
    h('span', null, a.name),
    h('div', { class: 'seg seg-sm' }, LEVELS.map((name, lvl) => h('button', {
      class: (levels[a.id] || 0) === lvl ? `on lvl${lvl}` : '',
      onclick: () => { levels[a.id] = lvl; draw(); },
    }, name))),
  )));
  draw();
  return { el: list, value: () => ({ ...levels }) };
}
