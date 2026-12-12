const DAY = 86400000;
const toMs = (d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
export const addDays = (d, n) => new Date(toMs(d) + n * DAY).toISOString().slice(0, 10);
export const diffDays = (a, b) => Math.round((toMs(a) - toMs(b)) / DAY);
const maxDate = (...ds) => ds.filter(Boolean).sort().at(-1);
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

export function roundTarget(x) {
  if (x >= 300) return Math.round(x / 10) * 10;
  if (x >= 50) return Math.round(x / 5) * 5;
  return Math.round(x);
}

export function prior(profile, params) {
  const bmi = profile.bmi;
  let base = bmi < 25 ? 0.08 : bmi < 30 ? 0.06 : bmi < 35 ? 0.045 : 0.035;
  base *= { low: 0.85, mid: 1, high: 1.1 }[profile.activity] ?? 1;
  if (profile.age >= 50) base *= 0.75;
  else if (profile.age >= 40) base *= 0.85;
  base /= params.impact ?? 1;
  return {
    base,
    min: base * 0.4,
    max: base * 1.25,
    heavy: bmi >= 30,
    cadence: params.cadence?.[profile.activity] ?? 1.6,
  };
}

export function levelFor(target) {
  if (target < 60) return { sets: 6, rest: 45 };
  if (target < 150) return { sets: 5, rest: 60 };
  if (target < 300) return { sets: 5, rest: 90 };
  if (target < 600) return { sets: 4, rest: 120 };
  return { sets: 3, rest: 150 };
}

function applySession(m, s, pr, goal) {
  const work = s.sets.filter((x) => !x.warmup);
  if (m.lastDate && m.C) {
    const gap = diffDays(s.date, m.lastDate);
    if (gap > 21) m.C = Math.max(5, Math.round(m.C * 0.8));
    else if (gap > 10) m.C = Math.max(5, Math.round(m.C * 0.9));
  }
  for (const x of work) {
    m.best = Math.max(m.best, x.result);
    if (x.ok && x.result >= goal) m.reached = true;
  }
  m.extraRest = 0;

  if (s.kind === 'test') {
    const timed = work.filter((x) => x.seconds > 5 && x.result > 0);
    if (timed.length) m.cadence = timed.reduce((a, x) => a + x.result / x.seconds, 0) / timed.length;
    const best = Math.max(0, ...work.map((x) => x.result));
    if (best >= goal) m.reached = true;
    m.C = Math.max(5, Math.round(best * 0.85));
    m.step = pr.base;
    m.failStreak = 0;
    m.deloadNext = false;
    m.sinceDeload = 0;
  } else if (work.length && m.C) {
    for (const x of work) if (x.ok && x.seconds > 5) m.cadence = 0.7 * m.cadence + 0.3 * (x.result / x.seconds);
    const ok = work.filter((x) => x.ok).length;
    const r = ok / work.length;
    const sorted = work.map((x) => x.result).sort((a, b) => b - a);
    const reliable = sorted[1] ?? sorted[0];
    if (s.kind === 'deload') {
      m.deloadNext = false;
      m.sinceDeload = 0;
      if (r < 0.5) m.C = Math.max(5, Math.round(Math.min(m.C, Math.max(reliable / 0.7, m.C * 0.9))));
    } else {
      m.sinceDeload++;
      if (r === 1) {
        m.C = Math.max(m.C, s.target);
        m.step = Math.min(pr.max, m.step * 1.15);
        m.failStreak = 0;
      } else if (r >= 0.5) {
        m.C = Math.max(m.C, Math.min(reliable, s.target));
        m.failStreak = 0;
      } else {
        m.step = Math.max(pr.min, m.step * 0.75);
        m.C = Math.max(5, Math.round(Math.max(reliable, m.C * 0.9)));
        m.failStreak++;
        m.extraRest = 1;
        if (m.failStreak >= 2) {
          m.deloadNext = true;
          m.failStreak = 0;
        }
      }
    }
  }
  m.cadence = clamp(m.cadence, 1, 3.5);
  m.lastDate = s.date;
  m.history.push({ date: s.date, kind: s.kind, C: m.C });
}

export function model({ state, profile, params, reports = [], areaDefs = [], today }) {
  const pr = prior(profile, params);
  const goal = state.goal;
  const m = {
    C: null, step: pr.base, cadence: pr.cadence, failStreak: 0, deloadNext: false,
    sinceDeload: 0, lastDate: null, extraRest: 0, best: 0, reached: false, history: [],
  };
  for (const s of state.sessions) applySession(m, s, pr, goal);

  const notices = [];
  const reasons = { deload: [] };
  const typeOf = (id) => areaDefs.find((a) => a.id === id)?.type ?? 'muscle';
  const nameOf = (id) => areaDefs.find((a) => a.id === id)?.name ?? id;
  const relevant = (id) => !params.bodyAreas || params.bodyAreas.includes(id);

  let perWeek = state.perWeek;
  const windowStart = addDays(today, -21);
  const hits = new Map();
  for (const r of reports) {
    if (r.date < windowStart) continue;
    for (const [id, lvl] of Object.entries(r.areas)) {
      if (lvl <= 0 || !relevant(id)) continue;
      if (!hits.has(id)) hits.set(id, new Set());
      hits.get(id).add(r.date);
    }
  }
  const recurrent = [...hits].filter(([, d]) => d.size >= 2).map(([id]) => id);
  if (recurrent.length) {
    perWeek = Math.max(2, state.perWeek - 1);
    m.step = Math.max(pr.min, m.step * 0.8);
    const msg = perWeek < state.perWeek
      ? `Частота снижена до ${perWeek} в неделю, прирост уменьшен`
      : 'Прирост уменьшен';
    notices.push(`${msg}: за 3 недели боль повторялась (${recurrent.map(nameOf).join(', ').toLowerCase()}).`);
  }

  const since = m.lastDate ?? addDays(today, -3);
  const latest = reports.filter((r) => r.date >= since).at(-1);
  let restUntil = null;
  const pain = [];
  if (latest) {
    for (const [id, lvl] of Object.entries(latest.areas)) {
      if (lvl <= 0 || !relevant(id)) continue;
      const type = typeOf(id);
      const days = type === 'joint' ? (lvl >= 2 ? 3 : 2) : (lvl >= 2 ? 2 : 1);
      restUntil = maxDate(restUntil, addDays(latest.date, days));
      if (type === 'joint' || lvl >= 2) reasons.deload.push(nameOf(id).toLowerCase());
      pain.push({ id, lvl, type, name: nameOf(id) });
    }
    if (pain.some((p) => p.type === 'joint' && p.lvl >= 2) && recurrent.some((id) => typeOf(id) === 'joint')) {
      notices.push('Сильная боль в суставах или сухожилиях повторяется. Сделай паузу в прыжках; если боль держится дольше недели, покажись врачу.');
    }
  }
  if (reasons.deload.length) m.deloadNext = true;
  if (m.C && m.sinceDeload >= perWeek * 3) {
    m.deloadNext = true;
    reasons.deload.push('плановая разгрузка раз в 3 недели');
  }

  let C = m.C;
  if (C && m.lastDate) {
    const idle = diffDays(today, m.lastDate);
    if (idle > 21) C = Math.max(5, Math.round(C * 0.8));
    else if (idle > 10) C = Math.max(5, Math.round(C * 0.9));
    if (C !== m.C) notices.push(`Перерыв ${idle} дн.: стартовая цель снижена.`);
  }

  let gap = Math.max(1, Math.floor(7 / perWeek));
  if (pr.heavy) gap = Math.max(gap, 2);
  let date = m.lastDate ? addDays(m.lastDate, gap + m.extraRest) : today;
  if (m.extraRest) notices.push('Тренировка не получилась: добавлен день отдыха, цель роста снижена.');
  if (restUntil && restUntil > date) {
    date = restUntil;
    notices.push(`Отдых до ${restUntil}: ${pain.map((p) => p.name.toLowerCase()).join(', ')}.`);
  }
  const recent = state.sessions.map((s) => s.date).filter((d) => diffDays(today, d) < 7).sort();
  if (recent.length >= perWeek) date = maxDate(date, addDays(recent[recent.length - perWeek], 7));
  if (date < today) date = today;

  let next;
  if (C == null) {
    next = { kind: 'test', attempts: params.testAttempts ?? 3, cap: params.testCapSeconds ?? 600, rest: 120 };
  } else {
    const deload = m.deloadNext;
    const target = deload
      ? Math.max(5, roundTarget(C * 0.7))
      : Math.min(goal, Math.max(C + 1, roundTarget(C * (1 + m.step))));
    const lvl = levelFor(target);
    next = {
      kind: deload ? 'deload' : 'train',
      target,
      sets: deload ? Math.max(2, lvl.sets - 2) : lvl.sets,
      rest: Math.round(lvl.rest * (pr.heavy ? 1.2 : 1)),
      cap: Math.ceil((target / m.cadence) * 1.3) + 10,
      warmup: target >= 60 ? roundTarget(target * 0.4) : null,
      deloadReasons: reasons.deload,
    };
  }
  next.date = date;
  next.today = date <= today;

  let forecast = null;
  if (m.reached) forecast = { left: 0, weeks: 0, eta: today };
  else if (C) {
    const trains = m.history.filter((h) => h.kind !== 'test');
    const firstTest = m.history.findIndex((h) => h.kind === 'test');
    let g = m.step;
    if (trains.length >= 3 && firstTest >= 0) {
      const c0 = m.history[firstTest].C;
      const obs = (m.C / c0) ** (1 / trains.length) - 1;
      g = clamp(0.5 * m.step + 0.5 * obs, pr.min, pr.max);
    }
    let left = C >= goal ? 1 : Math.ceil(Math.log(goal / C) / Math.log(1 + g)) + 1;
    left += Math.floor(left / (perWeek * 3));
    forecast = { left, weeks: left / perWeek, eta: addDays(date, Math.ceil(((left - 1) / perWeek) * 7)), g };
  }

  return { C, best: m.best, reached: m.reached, step: m.step, cadence: m.cadence, perWeek, next, forecast, notices, pain, history: m.history };
}
