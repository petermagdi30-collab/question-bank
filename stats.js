// Streaks and badges, worked out from the log of checked answers and the times questions were marked done. Nothing extra is stored.
const key = (t) => { const d = new Date(t); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const back = (k, n) => { const d = new Date(k + "T12:00:00"); d.setDate(d.getDate() - n); return key(d); };
export function streak(log, done, now = Date.now()) {
  const on = new Set([...log.map((x) => x.t), ...Object.values(done).map((t) => (t > 1e12 ? t : now))].map(key)), today = key(now);
  let n = 0, from = on.has(today) ? 0 : 1; while (on.has(back(today, from + n))) n++;
  let best = 0, run = 0, prev = ""; for (const d of [...on].sort()) { run = prev && back(d, 1) === prev ? run + 1 : 1; best = Math.max(best, run); prev = d; }
  return { n, best, today: on.has(today), week: Array.from({ length: 7 }, (_, i) => { const d = back(today, 6 - i); return { d, on: on.has(d) }; }) };
}
// every badge with how far it is: { id, name, text, have, need, kind }. rows: [{ q, o }] with the outcome of each question tried
export function badges(rows, log, st, topics, done) {
  const right = rows.filter((x) => x.o === "yes" || x.o === "later").length, fixed = rows.filter((x) => x.o === "later").length;
  let run = 0, row = 0; for (const x of log) { run = x.r === 1 ? run + 1 : 0; row = Math.max(row, run); }
  const b = (kind, id, name, text, have, need) => ({ kind, id, name, text, have: Math.min(have, need), need, got: have >= need });
  return [
    b("star", "r1", "First step", "Get 1 question right", right, 1),
    ...[[10, "Warming up"], [50, "Problem solver"], [100, "Century"], [250, "Maths machine"], [500, "Legend"]].map(([n, t]) => b("star", "r" + n, t, `Get ${n} questions right`, right, n)),
    ...[[3, "On a roll"], [7, "Full week"], [14, "Two weeks strong"], [30, "Unstoppable"]].map(([n, t]) => b("fire", "s" + n, t, `Practise ${n} days in a row`, st.best, n)),
    b("bolt", "c10", "Sharp mind", "Get 10 answers right in a row", row, 10),
    b("bolt", "f10", "Comeback", "Fix 10 mistakes", fixed, 10),
    ...topics.map((t) => b("cup", `t${t.u}-${t.n}`, t.name, `Finish every question in ${t.u} topic ${t.n}`, t.qs.filter((q) => done[q.id]).length, t.qs.length)),
  ];
}
// Smart revision: a question with a mistake comes back 2 days later. Each time it is fully right when due, it waits longer
// (5, then 12 days) and is then learned. Another mistake starts it again. log: one question's checked answers, oldest first.
const GAP = [2, 5, 12];
export function revision(log, parts) {
  const by = new Map(); for (const x of log) { const d = key(x.t); by.set(d, [...(by.get(d) || []), x]); }
  let lv = -1, due = "";
  for (const [d, a] of by) {
    if (a.some((x) => ![1, 3].includes(x.r))) { lv = 0; due = back(d, -GAP[0]); }
    else if (lv >= 0 && d >= due && parts.every((p) => a.some((x) => x.p === p))) { lv++; if (lv === GAP.length) lv = -1; else due = back(d, -GAP[lv]); }
  }
  return lv < 0 ? null : { lv, due };
}
