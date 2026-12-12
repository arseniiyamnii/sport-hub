import { model, diffDays } from './model.js';

export const version = '1.0.0';
export const needs = ['profile'];

const WEEKDAYS = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const KIND = { test: 'Тест', train: 'Тренировка', deload: 'Облегчённая тренировка' };

function fmtDate(d, today) {
  const diff = diffDays(d, today);
  if (diff === 0) return 'сегодня';
  if (diff === 1) return 'завтра';
  const dt = new Date(`${d}T12:00:00`);
  return `${WEEKDAYS[dt.getDay()]}, ${dt.getDate()} ${MONTHS[dt.getMonth()]}`;
}

function units(ctx, n) {
  const [one, few, many] = ctx.params.units || ['повтор', 'повтора', 'повторов'];
  return ctx.ui.plural(n, one, few, many);
}

function load(ctx) {
  const st = ctx.store.get('state', null);
  return st && Array.isArray(st.sessions) ? st : null;
}

function compute(ctx, state, sessions = state.sessions, today = ctx.ui.localDate()) {
  return model({
    state: { ...state, sessions },
    profile: ctx.profile,
    params: ctx.params,
    reports: ctx.body.reports(),
    areaDefs: ctx.body.AREAS,
    today,
  });
}

export function summary(ctx) {
  const state = load(ctx);
  if (!state || !ctx.profile) return 'поставь цель';
  const r = compute(ctx, state);
  if (r.reached) return `цель ${state.goal} достигнута`;
  const head = r.C ? `${r.C} из ${state.goal} подряд` : `цель ${state.goal}, сначала тест`;
  return `${head} · ${KIND[r.next.kind].toLowerCase()} ${fmtDate(r.next.date, ctx.ui.localDate())}`;
}

export function render(el, ctx) {
  const state = load(ctx);
  const page = ctx.args[0];
  if (!state || page === 'goal') return renderGoal(el, ctx, state);
  if (page === 'pain') return renderPain(el, ctx, state);
  if (page === 'run') return renderRun(el, ctx, state);
  renderOverview(el, ctx, state);
}

function renderGoal(el, ctx, state) {
  const { h, ui, params, profile } = ctx;
  const goal = h('input', { type: 'number', inputmode: 'numeric', min: '20', max: '100000', value: state?.goal ?? params.defaultGoal ?? 500 });
  let perWeek = state?.perWeek ?? 3;
  const seg = h('div', { class: 'seg' });
  const draw = () => seg.replaceChildren(...[2, 3, 4, 5].map((n) => h('button', {
    class: n === perWeek ? 'on' : '',
    onclick: () => { perWeek = n; draw(); },
  }, String(n))));
  draw();
  const err = h('p', { class: 'problem-text' });
  const heavyNote = profile.bmi >= 30
    ? h('p', { class: 'muted' }, 'При твоём ИМТ между тренировками будет минимум 2 дня отдыха, поэтому больше 3–4 раз в неделю не выйдет.')
    : null;

  el.append(
    ui.topBar(state ? 'Цель и частота' : ctx.exercise.title, { back: () => (state ? ctx.go() : ctx.home()) }),
    h('div', { class: 'panel form' },
      h('label', null, `Цель: ${units(ctx, 5)} подряд, без сбоя`, goal),
      h('div', { class: 'field-title' }, 'Тренировок в неделю'),
      seg,
      heavyNote,
      h('p', { class: 'muted' }, state
        ? 'История сохранится, план и прогноз пересчитаются.'
        : 'Первая тренировка — тест: 3 попытки на максимум. По нему считается стартовый уровень и срок.'),
      err,
      h('button', {
        class: 'btn btn-wide',
        onclick: () => {
          const g = parseInt(goal.value, 10);
          if (!(g >= 20)) { err.textContent = 'Цель: от 20'; return; }
          ctx.store.set('state', { goal: g, perWeek, createdAt: state?.createdAt ?? new Date().toISOString(), sessions: state?.sessions ?? [] });
          ctx.go();
        },
      }, state ? 'Сохранить' : 'Поставить цель'),
    ),
    h('p', { class: 'muted' }, `Профиль: ${profile.heightCm} см, ${profile.weightKg} кг. `, h('a', { href: '#', onclick: (e) => { e.preventDefault(); ctx.editProfile(); } }, 'Изменить')),
  );
}

function describeNext(ctx, n) {
  const { ui } = ctx;
  if (n.kind === 'test') {
    return `${n.attempts} попытки: прыгай без остановки, пока не собьёшься. Отдых между попытками ${ui.fmtDuration(n.rest)}.`;
  }
  const warm = n.warmup ? `Разминка ${n.warmup}, затем ` : '';
  return `${warm}${n.sets} × ${n.target} ${units(ctx, n.target)} подряд. На подход до ${ui.fmtClock(n.cap)}, отдых ${ui.fmtDuration(n.rest)}.`;
}

function renderOverview(el, ctx, state) {
  const { h, ui } = ctx;
  const today = ui.localDate();
  const r = compute(ctx, state);
  const n = r.next;

  const goalPanel = h('div', { class: 'panel' },
    h('div', { class: 'goal-head' },
      h('div', null, h('div', { class: 'muted' }, 'Цель'), h('b', { class: 'big' }, `${state.goal}`), ` ${units(ctx, state.goal)} подряд`),
      h('div', { class: 'right' }, h('div', { class: 'muted' }, 'Сейчас'), h('b', { class: 'big' }, r.C ?? '—'), r.best ? h('div', { class: 'muted small' }, `рекорд ${r.best}`) : null),
    ),
    h('div', { class: 'progress' }, h('div', { style: { width: `${Math.min(100, ((r.C ?? 0) / state.goal) * 100)}%` } })),
    forecastLine(ctx, state, r),
  );

  let action;
  if (r.reached) {
    action = h('button', { class: 'btn btn-wide', onclick: () => ctx.go('goal') }, 'Поставить новую цель');
  } else if (n.today) {
    action = h('button', { class: 'btn btn-wide', onclick: () => { ctx.sound.unlock(); ctx.go('run'); } }, 'Начать');
  } else {
    action = h('button', { class: 'btn btn-wide', disabled: true }, `Отдых, следующая ${fmtDate(n.date, today)}`);
  }

  const nextPanel = r.reached
    ? h('div', { class: 'panel' }, h('h2', null, 'Цель достигнута'), h('p', null, `Ты сделал ${r.best} подряд.`), action)
    : h('div', { class: 'panel' },
      h('div', { class: 'muted' }, fmtDate(n.date, today)),
      h('h2', null, KIND[n.kind]),
      n.kind === 'deload' && n.deloadReasons.length ? h('p', { class: 'muted' }, `Причина: ${n.deloadReasons.join(', ')}.`) : null,
      h('p', null, describeNext(ctx, n)),
      action,
    );

  el.append(
    ui.topBar(ctx.exercise.title, { back: () => ctx.home() }),
    goalPanel,
    h('div', null, r.notices.map((t) => h('div', { class: 'notice' }, t.replace(/\d{4}-\d{2}-\d{2}/g, (d) => fmtDate(d, today))))),
    nextPanel,
    h('button', { class: 'btn btn-ghost btn-wide', onclick: () => ctx.go('pain') }, r.pain.length ? `Болит: ${r.pain.map((p) => p.name.toLowerCase()).join(', ')}` : 'Что-то болит?'),
    history(ctx, state),
    h('div', { class: 'links' },
      h('a', { href: '#', onclick: (e) => { e.preventDefault(); ctx.go('goal'); } }, `Цель и частота (${r.perWeek < state.perWeek ? `${r.perWeek} вместо ${state.perWeek}` : state.perWeek} в неделю)`),
      h('a', { href: '#', onclick: (e) => { e.preventDefault(); ctx.editProfile(); } }, 'Профиль'),
      h('a', {
        href: '#',
        class: 'danger',
        onclick: (e) => {
          e.preventDefault();
          if (!confirm('Удалить цель и всю историю тренировок?')) return;
          ctx.store.remove('state');
          ctx.go('goal');
        },
      }, 'Начать заново'),
    ),
  );
}

function forecastLine(ctx, state, r) {
  const { h } = ctx;
  const f = r.forecast;
  if (!f) return h('p', { class: 'muted' }, 'Срок появится после теста.');
  if (!f.left) return h('p', null, 'Цель достигнута.');
  const today = ctx.ui.localDate();
  const weeks = Math.max(1, Math.round(f.weeks));
  const text = `Прогноз: ~${f.left} ${ctx.ui.plural(f.left, 'тренировка', 'тренировки', 'тренировок')}, около ${weeks} ${ctx.ui.plural(weeks, 'недели', 'недель', 'недель')}, к ${fmtDate(f.eta, today)}.`;
  let change = null;
  if (state.sessions.length >= 2) {
    const last = state.sessions.at(-1);
    const prev = compute(ctx, state, state.sessions.slice(0, -1), last.date).forecast;
    if (prev?.left) {
      const d = diffDays(f.eta, prev.eta);
      if (Math.abs(d) >= 3) change = h('span', { class: d > 0 ? 'worse' : 'better' }, d > 0 ? ` Срок сдвинулся на ${d} дн. позже.` : ` Срок стал на ${-d} дн. ближе.`);
    }
  }
  return h('p', null, text, change);
}

function history(ctx, state) {
  const { h } = ctx;
  if (!state.sessions.length) return h('div');
  const rows = state.sessions.slice(-12).reverse().map((s) => {
    const work = s.sets.filter((x) => !x.warmup);
    const ok = work.filter((x) => x.ok).length;
    const head = s.kind === 'test'
      ? `Тест: лучшая ${Math.max(0, ...work.map((x) => x.result))}`
      : `${KIND[s.kind]}: ${ok}/${work.length} по ${s.target}`;
    return h('li', null,
      h('div', null, h('b', null, head), h('span', { class: 'muted' }, ` · ${s.date}`)),
      h('div', { class: 'sets' }, work.map((x) => h('span', { class: s.kind === 'test' ? '' : x.ok ? 'ok' : 'miss' }, x.result))),
    );
  });
  return h('div', { class: 'panel' }, h('h2', null, 'История'), h('ul', { class: 'hist' }, rows));
}

function renderPain(el, ctx, state) {
  const { h, ui } = ctx;
  const r = compute(ctx, state);
  const initial = Object.fromEntries(r.pain.map((p) => [p.id, p.lvl]));
  const pick = ctx.body.picker(ctx.params.bodyAreas, initial);
  el.append(
    ui.topBar('Что болит?', { back: () => ctx.go() }),
    h('p', { class: 'muted' }, 'Боль в мышцах добавляет 1–2 дня отдыха. Боль в суставах и сухожилиях добавляет 2–3 дня и облегчает следующую тренировку. Если боль повторяется, тренировок в неделю станет меньше.'),
    h('div', { class: 'panel' }, pick.el),
    h('div', { class: 'row' },
      h('button', { class: 'btn', onclick: () => { ctx.body.report(pick.value()); ctx.go(); } }, 'Сохранить'),
      h('button', { class: 'btn btn-ghost', onclick: () => { ctx.body.report({}); ctx.go(); } }, 'Ничего не болит'),
    ),
  );
}

function buildQueue(n) {
  if (n.kind === 'test') {
    return Array.from({ length: n.attempts }, (_, i) => ({ type: 'test', label: `Попытка ${i + 1} из ${n.attempts}`, cap: n.cap }));
  }
  const q = [];
  if (n.warmup) q.push({ type: 'set', warmup: true, label: 'Разминка', target: n.warmup, cap: Math.ceil(n.cap * (n.warmup / n.target)) + 15 });
  for (let i = 1; i <= n.sets; i++) q.push({ type: 'set', label: `Подход ${i} из ${n.sets}`, target: n.target, cap: n.cap });
  return q;
}

function renderRun(el, ctx, state) {
  const { h, ui, sound } = ctx;
  const r = compute(ctx, state);
  const n = r.next;
  if (r.reached || !n.today) {
    ctx.go();
    return;
  }
  const queue = buildQueue(n);
  const results = [];
  let timer = null;
  let ticker = null;
  let ended = false;
  let pos = 0;

  const stopTimers = () => {
    timer?.stop();
    timer = null;
    clearInterval(ticker);
    ticker = null;
  };
  const finish = () => {
    if (ended) return;
    ended = true;
    stopTimers();
    ctx.keepAwake(false);
  };

  const bar = ui.topBar(KIND[n.kind], {
    back: () => {
      timer?.pause();
      const done = results.filter((x) => !x.warmup).length;
      const msg = done ? 'Прервать тренировку? Выполненные подходы сохранятся.' : 'Прервать тренировку?';
      if (!confirm(msg)) { timer?.resume(); return; }
      finish();
      if (done) save();
      ctx.go();
    },
  });
  const stage = h('div', { class: 'run' });
  el.append(bar, stage);
  ctx.keepAwake(true);

  const save = () => {
    const s = { date: ui.localDate(), kind: n.kind, target: n.target, sets: results };
    const cur = load(ctx);
    cur.sessions.push(s);
    ctx.store.set('state', cur);
  };

  const show = (kind, ...nodes) => {
    stage.className = `run ${kind}`;
    stage.replaceChildren(...nodes);
  };

  const prep = () => {
    const clock = h('div', { class: 'clock' });
    show('prep', h('div', { class: 'phase' }, 'Приготовься'), clock, h('div', { class: 'setinfo' }, queue[0].label));
    timer = ctx.runSequence([{ seconds: 5 }], {
      onTick: (sec) => { clock.textContent = sec; if (sec <= 3) sound.beep(784, 120, 0.2); },
      onDone: () => step(),
    });
  };

  const step = () => {
    stopTimers();
    if (pos >= queue.length) return done();
    const item = queue[pos];
    if (item.type === 'test') testAttempt(item);
    else setAttempt(item);
  };

  const rest = (seconds) => {
    pos++;
    if (pos >= queue.length) return done();
    const clock = h('div', { class: 'clock' });
    const extra = n.kind === 'test' && results.length >= 1
      ? h('button', { class: 'btn btn-ghost', onclick: () => { pos = queue.length; done(); } }, 'Хватит попыток')
      : null;
    show('rest',
      h('div', { class: 'phase' }, 'Отдых'),
      clock,
      h('div', { class: 'setinfo' }, `Дальше: ${queue[pos].label.toLowerCase()}`),
      h('div', { class: 'row' }, h('button', { class: 'btn btn-ghost', onclick: () => step() }, 'Пропустить отдых'), extra),
    );
    sound.beep(523, 300);
    sound.vibrate([120, 60, 120]);
    timer = ctx.runSequence([{ seconds }], {
      onTick: (sec) => { clock.textContent = ui.fmtClock(sec); if (sec <= 3) sound.beep(784, 120, 0.2); },
      onDone: () => step(),
    });
  };

  const setAttempt = (item) => {
    const started = Date.now();
    const clock = h('div', { class: 'clock' });
    sound.beep(1046, 400);
    sound.vibrate(300);
    const success = () => {
      stopTimers();
      results.push({ warmup: item.warmup || undefined, target: item.target, result: item.target, ok: true, seconds: Math.round((Date.now() - started) / 1000) });
      rest(n.rest);
    };
    const fail = () => {
      stopTimers();
      askResult(item, Math.round((Date.now() - started) / 1000));
    };
    show(item.warmup ? 'prep' : 'work',
      h('div', { class: 'phase' }, item.label),
      h('div', { class: 'target' }, item.target, h('small', null, ` ${units(ctx, item.target)} подряд`)),
      clock,
      h('button', { class: 'btn big-btn', onclick: success }, 'Сделал серию'),
      h('button', { class: 'btn btn-ghost', onclick: fail }, 'Не получается, закончить подход'),
    );
    timer = ctx.runSequence([{ seconds: item.cap }], {
      onTick: (sec) => { clock.textContent = ui.fmtClock(sec); if (sec <= 3) sound.beep(784, 120, 0.2); },
      onDone: () => { sound.beep(330, 500); sound.vibrate(500); fail(); },
    });
  };

  const askResult = (item, seconds) => {
    const t = item.target;
    const pick = (result) => {
      results.push({ warmup: item.warmup || undefined, target: t, result, ok: result >= t, seconds });
      rest(n.rest);
    };
    const exact = h('input', { type: 'number', inputmode: 'numeric', min: '0', placeholder: 'точно' });
    const quick = [0.9, 0.75, 0.5, 0.25].map((k) => Math.max(1, Math.round(t * k)));
    show('rest',
      h('div', { class: 'phase' }, 'Лучшая серия в подходе?'),
      h('div', { class: 'quick' }, quick.map((v) => h('button', { class: 'btn btn-ghost', onclick: () => pick(v) }, `~${v}`))),
      h('div', { class: 'row center' }, exact, h('button', { class: 'btn', onclick: () => { const v = parseInt(exact.value, 10); if (v >= 0) pick(v); } }, 'Ок')),
    );
  };

  const testAttempt = (item) => {
    const started = Date.now();
    const clock = h('div', { class: 'clock' }, '0:00');
    sound.beep(1046, 400);
    sound.vibrate(300);
    const stop = () => {
      const seconds = Math.round((Date.now() - started) / 1000);
      stopTimers();
      const input = h('input', { type: 'number', inputmode: 'numeric', min: '0', placeholder: 'сколько' });
      const save1 = () => {
        const v = parseInt(input.value, 10);
        if (!(v >= 0)) return;
        results.push({ result: v, ok: false, seconds });
        rest(n.rest);
      };
      show('rest',
        h('div', { class: 'phase' }, `Сколько ${units(ctx, 5)} подряд?`),
        h('div', { class: 'setinfo' }, `Время: ${ui.fmtClock(seconds)}`),
        h('div', { class: 'row center' }, input, h('button', { class: 'btn', onclick: save1 }, 'Ок')),
      );
      input.focus();
    };
    show('work',
      h('div', { class: 'phase' }, item.label),
      h('div', { class: 'setinfo' }, 'Прыгай, пока не собьёшься. Считай вслух.'),
      clock,
      h('button', { class: 'btn big-btn', onclick: stop }, 'Сбился'),
    );
    ticker = setInterval(() => {
      const s = Math.floor((Date.now() - started) / 1000);
      clock.textContent = ui.fmtClock(s);
      if (s >= item.cap) stop();
    }, 250);
  };

  const done = () => {
    finish();
    if (!results.filter((x) => !x.warmup).length) { ctx.go(); return; }
    save();
    sound.beep(1046, 200);
    setTimeout(() => sound.beep(1318, 200), 220);
    setTimeout(() => sound.beep(1568, 400), 440);
    sound.vibrate([200, 100, 200, 100, 400]);
    const after = compute(ctx, load(ctx));
    const work = results.filter((x) => !x.warmup);
    const ok = work.filter((x) => x.ok).length;
    const head = n.kind === 'test'
      ? `Лучшая серия: ${Math.max(...work.map((x) => x.result))}`
      : `Сделано ${ok} из ${work.length} подходов по ${n.target}`;
    show('done',
      h('div', { class: 'phase' }, 'Готово'),
      h('h2', null, head),
      h('p', null, after.C ? `Текущий уровень: ${after.C} подряд.` : ''),
      forecastLine(ctx, load(ctx), after),
      h('p', null, `Следующая тренировка: ${fmtDate(after.next.date, ui.localDate())}.`),
      h('div', { class: 'row center' },
        h('button', { class: 'btn', onclick: () => ctx.go() }, 'Ок'),
        h('button', { class: 'btn btn-ghost', onclick: () => ctx.go('pain') }, 'Что-то болит'),
      ),
    );
  };

  prep();
  return finish;
}
