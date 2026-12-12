import { model, addDays } from '../core/modules/adaptive-goal/1/model.js';
const areaDefs = [{id:'calves',name:'Икры',type:'muscle'},{id:'shins',name:'Голени спереди',type:'joint'}];
const params = { impact: 1.0, cadence: { low: 1.5, mid: 1.8, high: 2.1 } };
const prof = (h, w, act='mid') => ({ heightCm: h, weightKg: w, activity: act, bmi: w/(h/100)**2, age: 33 });
function run(name, profile, outcome, reportsAt = {}) {
  const state = { goal: 1000, perWeek: 3, sessions: [] };
  const reports = [];
  let today = '2026-12-14';
  const log = [];
  for (let i = 0; i < 80; i++) {
    if (reportsAt[i]) reports.push({ date: today, areas: reportsAt[i] });
    const r = model({ state, profile, params, reports, areaDefs, today });
    if (i === 0) log.push(`старт: прогноз ${r.forecast?.weeks}`);
    if (r.reached) { log.push(`ЦЕЛЬ на сессии ${i}, ${today}`); break; }
    if (!r.next.today) { today = r.next.date; continue; }
    const n = r.next;
    let sets;
    if (n.kind === 'test') sets = [{result: 60, ok:false, seconds: 35},{result:70, ok:false, seconds:40},{result:55, ok:false, seconds:30}];
    else sets = Array.from({length: n.sets}, (_, k) => { const ok = outcome(i, k, n); return { target: n.target, result: ok ? n.target : Math.round(n.target*0.6), ok, seconds: ok ? Math.round(n.target/1.8) : n.cap }; });
    state.sessions.push({ date: today, kind: n.kind, target: n.target, sets });
    const after = model({ state, profile, params, reports, areaDefs, today });
    if (i < 12 || i % 8 === 0) log.push(`${today} ${n.kind.padEnd(6)} цель=${n.target ?? '-'} ×${n.sets ?? n.attempts} ok=${sets.filter(s=>s.ok).length} → C=${after.C} шаг=${after.step.toFixed(3)} прогноз=${after.forecast?.left} сес./${after.forecast?.eta} ${after.notices.join(' | ')}`);
  }
  console.log(`\n=== ${name}\n` + log.join('\n'));
}
run('норма, всё получается', prof(180, 75), () => true);
run('ИМТ 33, всё получается', prof(175, 101, 'low'), () => true);
run('норма, каждая 3-я сессия провальная', prof(180, 75), (i) => i % 3 !== 0);
run('норма, боль в голени на 5-й и 7-й', prof(180, 75), () => true, { 5: { shins: 1 }, 7: { shins: 2 } });
