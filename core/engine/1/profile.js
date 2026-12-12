import { scope } from './store.js';
import { h, topBar } from './ui.js';

export const ACTIVITY = [
  { id: 'low', name: 'Низкая', hint: 'спортом почти не занимаюсь' },
  { id: 'mid', name: 'Средняя', hint: 'занимаюсь иногда или занимался раньше' },
  { id: 'high', name: 'Высокая', hint: 'тренируюсь регулярно' },
];

const store = () => scope('core.profile');

export function getProfile() {
  const p = store().get('data', null);
  if (!p || !(p.heightCm > 0) || !(p.weightKg > 0)) return null;
  return { ...p, bmi: p.weightKg / (p.heightCm / 100) ** 2, age: p.birthYear ? new Date().getFullYear() - p.birthYear : null };
}

export function renderProfile(el, { onDone, onBack }) {
  const cur = store().get('data', {}) || {};
  const err = h('p', { class: 'problem-text' });
  const num = (value, min, max, step = '1') => h('input', { type: 'number', inputmode: 'decimal', min, max, step, value: value ?? '' });
  const height = num(cur.heightCm, 120, 230);
  const weight = num(cur.weightKg, 30, 250, '0.1');
  const year = num(cur.birthYear, 1930, new Date().getFullYear() - 8);
  let activity = cur.activity || 'mid';
  const seg = h('div', { class: 'seg seg-col' });
  const drawSeg = () => seg.replaceChildren(...ACTIVITY.map((a) => h('button', {
    class: a.id === activity ? 'on' : '',
    onclick: () => { activity = a.id; drawSeg(); },
  }, h('b', null, a.name), h('span', null, a.hint))));
  drawSeg();

  el.append(
    topBar('Профиль', { back: onBack }),
    h('p', { class: 'muted' }, 'По росту и весу считается нагрузка на суставы: шаг прироста, частота и отдых. Данные хранятся только на этом устройстве.'),
    h('div', { class: 'panel form' },
      h('label', null, 'Рост, см', height),
      h('label', null, 'Вес, кг', weight),
      h('label', null, h('span', null, 'Год рождения', h('small', { class: 'muted' }, ' необязательно')), year),
      h('div', { class: 'field-title' }, 'Физическая активность'),
      seg,
      err,
      h('button', {
        class: 'btn btn-wide',
        onclick: () => {
          const hc = Number(height.value);
          const wk = Number(weight.value);
          const by = year.value ? Number(year.value) : null;
          if (!(hc >= 120 && hc <= 230)) { err.textContent = 'Рост: от 120 до 230 см'; return; }
          if (!(wk >= 30 && wk <= 250)) { err.textContent = 'Вес: от 30 до 250 кг'; return; }
          store().set('data', { heightCm: hc, weightKg: wk, birthYear: by, activity, updatedAt: new Date().toISOString() });
          onDone();
        },
      }, 'Сохранить'),
    ),
  );
}
