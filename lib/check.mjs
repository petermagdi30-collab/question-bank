// Checks a student's typed answer against an answer key.
// Result: { r: 1 right | 2 right value, wrong form | 0 not right | null could not be read, msg }
//
// Key language (plain maths, e.g. "3x^2-4x-9", "4/3", "sqrt(5)", "(4,-48)", "-3<x<3", "2x+20y+177=0", "3:4", "[2;-5]" for a column vector)
//   a ; b      every item is needed, any order        a || b     either is accepted
//   ~1.47      anything that rounds to it             1.4..1.5   anything in the range
//   flags at the end:  #s simplified  #f factorised  #x exact, no decimals  #sf standard form  #i product of primes  #o ordinary number  #le do not mind < or <=  #z whole numbers, = 0  #xy pairs, also as x=..., y=...  #e expanded and collected  #int integral, key ends in +c  #c completed square (or any form that uses the letter no more often than the key)
const FN = ["arcsin", "arccos", "arctan", "sin", "cos", "tan", "ln", "log", "sqrt"];
const GREEK = ["theta", "alpha", "beta", "mu", "sigma", "lambda", "phi", "rho", "Phi", "omega", "delta"];
class Bad extends Error {}

function tidy(s) {
  s = s.replace(/[+\s]*(?:\\(?:ldots|cdots|dots|dotsc|dotsb)(?![A-Za-z])|\.{2,}|…)\s*$/, ""); // "1 + 6x + ..."
  return s.replace(/\\placeholder(\[[^\]]*\])?\{[^{}]*\}/g, "\u0000").replace(/\\text\{\s*(or|and)\s*\}/g, " ; ").replace(/\\(?:mathrm|text|operatorname|mathit|mathbf|textstyle|displaystyle)\b/g, "")
    .replace(/(?<![A-Za-z\\])(or|and)(?![A-Za-z])/g, " ; ").replace(/\\(?:left|right|big|Big|displaystyle)(?![A-Za-z])/g, "").replace(/\\[,;:! ]|~|\\quad|\\qquad/g, " ").replace(/\{,\}/g, "")
    .replace(/\\(?:leq?|leqslant)(?![A-Za-z])|≤|<=/g, "≤").replace(/\\(?:geq?|geqslant)(?![A-Za-z])|≥|>=/g, "≥").replace(/\\lt(?![A-Za-z])/g, "<").replace(/\\gt(?![A-Za-z])/g, ">")
    .replace(/\\(?:times|cdot)(?![A-Za-z])|×|·/g, "*").replace(/\\div(?![A-Za-z])|÷/g, "/").replace(/−|–/g, "-").replace(/\\(?:approx|simeq)(?![A-Za-z])/g, "=")
    .replace(/\\(?:exponentialE)/g, "\\e ").replace(/\^\s*\{\s*(?:\\circ|\\degree)\s*\}|\^\s*\\circ|\\degree|°/g, "°").replace(/\\pi(?![A-Za-z])|π/g, "\\pi ").replace(/\\lbrace|\\\{/g, "(").replace(/\\rbrace|\\\}/g, ")").replace(/\\[%$]|[%£$€]/g, " ")
    .replace(/\\(?:Rightarrow|therefore|implies)/g, ";").replace(/\\colon/g, ":").replace(/\\vert|\\lvert|\\rvert|\\mid/g, "|");
}
function lex(s) {
  const out = []; let m; const re = /\s+|(\d+(?:\.\d*)?|\.\d+)|\\([A-Za-z]+)|(\\\\)|([A-Za-z])|(.)/gsy;
  while ((m = re.exec(s))) {
    if (m[1]) out.push({ k: "n", s: m[1] }); else if (m[2]) out.push({ k: "c", s: m[2] }); else if (m[3]) out.push({ k: "o", s: ";" }); else if (m[4]) out.push({ k: "v", s: m[4] }); else if (m[5]) out.push({ k: "o", s: m[5] });
  }
  return out;
}
const num = (s) => ({ t: "n", v: +s, dec: s.includes("."), dp: (s.split(".")[1] || "").length, sf: s.replace(".", "").replace(/^0+/, "").length });

function parser(src, ascii) {
  let T = lex(src), i = 0;
  if (ascii) { // words such as sqrt( and pi in keys
    const o = [];
    for (let j = 0; j < T.length; j++) {
      const w = [...FN, "pi", "deg", ...GREEK].find((f) => [...f].every((c, x) => T[j + x]?.k === "v" && T[j + x].s === c));
      if (w) { o.push(w === "deg" ? { k: "o", s: "°" } : { k: "c", s: w }); j += w.length - 1; } else o.push(T[j]);
    }
    T = o;
  }
  const is = (s, p = i) => T[p]?.k === "o" && T[p].s === s, eat = (s) => (is(s) ? (i++, true) : false), need = (s) => { if (!eat(s)) throw new Bad(); };
  const group = () => { // one LaTeX argument
    if (eat("{")) { const e = sum(); need("}"); return e; }
    const t = T[i]; if (!t) throw new Bad();
    if (t.k === "n" && !ascii) { if (t.s.length > 1) T[i] = { k: "n", s: t.s.slice(1) }; else i++; return num(t.s[0]); }
    if (ascii && eat("-")) return { t: "neg", a: atom() };
    return atom();
  };
  const tuple = (close) => { const a = [sum()]; let vec = false; while (is(",") || is(";")) { vec ||= is(";"); i++; a.push(sum()); } need(close); return a.length > 1 ? { t: vec ? "vec" : "tup", a } : { t: "par", a: a[0] }; };
  function atom() {
    const t = T[i++]; if (!t) throw new Bad();
    if (t.k === "n") {
      const n = num(t.s);
      if (!n.dec && T[i]?.k === "c" && /^[dt]?frac$/.test(T[i].s)) { const j = i; i++; const a = group(), b = group(); if (a.t === "n" && b.t === "n" && a.v < b.v && !a.dec && !b.dec) return { t: "mix", v: n.v + a.v / b.v }; i = j; }
      return n;
    }
    if (t.k === "v") {
      let s = t.s; if (is("_")) { i++; const g = T[i]; if (eat("{")) { s += "_"; while (T[i] && !is("}")) s += T[i++].s; need("}"); } else { s += "_" + g.s[0]; if (g.s.length > 1) T[i] = { ...g, s: g.s.slice(1) }; else i++; } }
      return { t: "v", s };
    }
    if (t.k === "c") {
      if (/^[dt]?frac$/.test(t.s)) { const a = group(), b = group(); return { t: "/", a, b, frac: true }; }
      if (t.s === "sqrt") { let r = null; if (!ascii && eat("[")) { r = sum(); need("]"); } const a = ascii ? atom() : group(); return { t: "root", a, r }; }
      if (t.s === "pi") return { t: "k", v: Math.PI, s: "pi" };
      if (t.s === "e") return { t: "k", v: Math.E, s: "e" };
      if (GREEK.includes(t.s)) return { t: "v", s: t.s };
      if (t.s === "begin") { need("{"); while (!eat("}")) i++; const a = [sum()]; while (eat(";")) a.push(sum()); if (T[i]?.s !== "end") throw new Bad(); i++; need("{"); while (!eat("}")) if (!T[i++]) throw new Bad(); return { t: "vec", a }; }
      if (/^(overrightarrow|vec|overline)$/.test(t.s)) { group(); return { t: "v", s: "vec" }; }
      if (FN.includes(t.s)) {
        let f = t.s, base = null, pow = null;
        for (let k = 0; k < 2; k++) { if (eat("_")) base = group(); else if (eat("^")) pow = group(); }
        if (pow && /^(sin|cos|tan)$/.test(f) && pow.t === "neg" && pow.a.v === 1) { f = "arc" + f; pow = null; }
        let a; if (is("(") || is("{")) a = atom(); else { a = power(); while (T[i] && (T[i].k === "n" || T[i].k === "v" || (T[i].k === "c" && !FN.includes(T[i].s)))) a = { t: "*", a: [a, power()] }; }
        const e = { t: "f", f, a, base }; return pow ? { t: "^", a: e, b: pow } : e;
      }
      throw new Bad();
    }
    if (t.s === "(" ) return tuple(")");
    if (t.s === "[") return tuple("]");
    if (t.s === "{") { const e = sum(); need("}"); return { t: "par", a: e }; }
    if (t.s === "|") { const e = sum(); need("|"); return { t: "abs", a: e }; }
    throw new Bad();
  }
  function power() { let a = atom(); for (;;) { if (eat("°")) a = { t: "deg", a }; else if (eat("^")) a = { t: "^", a, b: group() }; else return a; } }
  const starts = () => T[i] && (T[i].k !== "o" ? T[i].s !== "end" : /[(\[{]/.test(T[i].s) || (T[i].s === "|" && !bars));
  let bars = 0;
  function prod() {
    const f = [unary()]; 
    for (;;) {
      if (eat("*")) f.push(unary());
      else if (eat("/")) { const d = unary(); f.splice(0, f.length, { t: "/", a: f.length > 1 ? { t: "*", a: [...f] } : f[0], b: d }); }
      else if (starts()) f.push(power());
      else break;
    }
    return f.length > 1 ? { t: "*", a: f } : f[0];
  }
  function unary() { if (eat("-")) return { t: "neg", a: unary() }; if (eat("+")) return unary(); if (is("|")) { bars++; i++; const e = sum(); bars--; need("|"); return { t: "abs", a: e }; } return power(); }
  function sum() {
    const a = [prod()]; while (is("+") || is("-")) { const neg = T[i++].s === "-"; const p = prod(); a.push(neg ? { t: "neg", a: p } : p); }
    return a.length > 1 ? { t: "+", a } : a[0];
  }
  function relation() {
    const sides = [sum()], ops = [];
    while (T[i]?.k === "o" && "=<>≤≥:".includes(T[i].s)) { ops.push(T[i++].s); sides.push(sum()); }
    return { sides, ops };
  }
  function items() {
    const out = [], sep = [];
    while (i < T.length) { if (is(",") || is(";")) { i++; continue; } out.push(relation()); if (i < T.length && !is(",") && !is(";")) throw new Bad(); }
    if (!out.length) throw new Bad();
    return out;
  }
  return items();
}
const D = Math.PI / 180;
function ev(n, e) {
  switch (n.t) {
    case "n": case "k": case "mix": return n.v;
    case "v": if (!(n.s in e)) throw new Bad(); return e[n.s];
    case "par": return ev(n.a, e);
    case "neg": return -ev(n.a, e);
    case "deg": return ev(n.a, e) * (e["°"] ?? 1);
    case "+": return n.a.reduce((s, x) => s + ev(x, e), 0);
    case "*": return n.a.reduce((s, x) => s * ev(x, e), 1);
    case "/": return ev(n.a, e) / ev(n.b, e);
    case "^": { const a = ev(n.a, e), b = ev(n.b, e); if (a < 0) { const q = Math.round(1 / b); if (Math.abs(1 / b - q) < 1e-9 && q % 2) return -((-a) ** b); for (const d of [3, 5]) if (Math.abs(b * d - Math.round(b * d)) < 1e-9 && Math.abs(b - Math.round(b)) > 1e-9) return (Math.round(b * d) % 2 ? -1 : 1) * (-a) ** b; } return a ** b; }
    case "root": { const a = ev(n.a, e), r = n.r ? ev(n.r, e) : 2; return a < 0 && r % 2 === 1 ? -((-a) ** (1 / r)) : a ** (1 / r); }
    case "abs": return Math.abs(ev(n.a, e));
    case "f": {
      const has = (x) => x.t === "deg" || [x.a, x.b].flat().some((y) => y?.t && has(y)), c = !vars(n.a).size, dg = c || has(n.a), a = ev(n.a, { ...e, "°": 1 }), k = dg ? D : 1; // plain numbers in sin, cos and tan are degrees
      switch (n.f) { case "sin": return Math.sin(a * k); case "cos": return Math.cos(a * k); case "tan": return Math.tan(a * k); case "arcsin": return Math.asin(a) / D; case "arccos": return Math.acos(a) / D; case "arctan": return Math.atan(a) / D; case "ln": return Math.log(a); case "log": return Math.log(a) / Math.log(n.base ? ev(n.base, e) : 10); }
    }
  }
  throw new Bad();
}
const kids = (n) => (n?.t ? [n.a, n.b, n.r, n.base].flat().filter((x) => x?.t) : []);
function vars(n, s = new Set()) { if (n.t === "v") s.add(n.s); kids(n).forEach((k) => vars(k, s)); return s; }
const some = (n, f) => f(n) || kids(n).some((k) => some(k, f));
const strip = (n) => (n.t === "par" || n.t === "deg" ? strip(n.a) : n);
const leaves = (n) => (kids(n).length ? kids(n).reduce((s, k) => s + leaves(k), 0) : 1);
const close = (a, b, tol = 1e-7) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));
const constant = (n) => !vars(n).size;

// deterministic sample points
function env(names, k) { const e = {}; [...names].sort().forEach((v, j) => { e[v] = 0.37 + ((k * 0.7548776662 + j * 0.5698402910 + 0.31 * (k + 1) * (j + 1)) % 1) * 2.9; }); return e; }
function sameExpr(a, b) {
  const A = vars(a), B = vars(b);
  if (!A.size && !B.size) return close(ev(a, {}), ev(b, {}));
  let ok = 0;
  for (let k = 0; k < 80 && ok < 7; k++) { const e = env(new Set([...A, ...B]), k); if (k % 5 === 4) for (const v in e) e[v] *= 13; if (k % 3 === 2) for (const v in e) e[v] = -e[v]; const x = ev(a, e), y = ev(b, e); if (Number.isNaN(x) && Number.isNaN(y)) continue; if (k % 5 === 4 && (!Number.isFinite(x) || !Number.isFinite(y))) continue; if (!close(x, y, 1e-6)) return false; ok++; }
  return ok >= 3;
}
function decimalish(n) { n = strip(n); if (n.t === "neg") return decimalish(n.a); return n.t === "n" ? n : null; }
function sameNum(k, s, exact) { // k key number, s student expression
  const a = ev(k, {}), b = ev(s, {});
  if (a === 0 || b === 0 ? Math.abs(a - b) < 1e-12 : Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b))) return true;
  const d = decimalish(s);
  if (exact || !d?.dec) return false;
  if (d.sf < 3) return false; // 3 significant figures or better, rounded or cut off, for answers that never end
  const p = 10 ** d.dp, term = close(a * 1e6, Math.round(a * 1e6), 1e-12);
  return !term && (Math.round(Math.abs(a) * p) === Math.round(Math.abs(b) * p) || Math.floor(Math.abs(a) * p) === Math.round(Math.abs(b) * p)) && a * b > 0;
}
const lower = (n) => JSON.parse(JSON.stringify(n), (k, v) => (v && v.t === "v" ? { ...v, s: v.s.toLowerCase() } : v));
const setEq = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));

function matchValue(k, s) { // a key value against one student expression
  s = s.t === "par" ? strip(s) : s;
  if (k.range) { if (!constant(s)) return false; const v = ev(s, {}); return (v >= k.range[0] - 1e-9 && v <= k.range[1] + 1e-9) || (!!k.near && close(v, +k.near.toPrecision(4), 1e-12)); } // 4 significant figures are enough
  const n = k.n;
  if (n.t === "tup" || n.t === "vec") return (s.t === "tup" || s.t === "vec") && s.a.length === n.a.length && n.a.every((x, j) => matchValue(k.parts[j], s.a[j]));
  if (s.t === "tup" || s.t === "vec") return false;
  if (constant(n)) return constant(s) && sameNum(n, s, k.exact);
  if (sameExpr(n, s)) return true;
  const a = lower(n), b = lower(s); return !setEq(vars(n), vars(s)) && setEq(vars(a), vars(b)) && sameExpr(a, b);
}
function keyValue(text, exact) {
  text = text.trim(); let m;
  if ((m = text.match(/^(-?[\d.]+)\.\.(-?[\d.]+)$/))) return { range: [+m[1], +m[2]].sort((a, b) => a - b) };
  if ((m = text.match(/^~(-?\d*\.?(\d*))$/))) { const h = 0.5 / 10 ** m[2].length; return { range: [+m[1] - h, +m[1] + h], near: +m[1] }; }
  if ((m = text.match(/^([(\[])(.*)([)\]])$/)) && /[,;]/.test(m[2])) { const p = splitTop(m[2], m[1] === "(" ? "," : ";"); if (p.length > 1) return { n: { t: m[1] === "(" ? "tup" : "vec", a: p.map(() => 0) }, parts: p.map((x) => keyValue(x, exact)) }; }
  const r = parser(tidy(text.replace(/~/g, "")), true); if (r.length !== 1 || r[0].ops.length) throw new Error("bad key value: " + text);
  return { n: r[0].sides[0], exact };
}
function splitTop(s, c) { const o = [""]; let d = 0; for (const x of s) { if ("([{".includes(x)) d++; if (")]}".includes(x)) d--; if (x === c && !d) o.push(""); else o[o.length - 1] += x; } return o.map((x) => x.trim()); }

export function parseKey(key) {
  const flags = new Set((key.match(/#\w+/g) || []).map((x) => x.slice(1))), body = key.replace(/\s*#\w+/g, "").trim();
  return { flags, alts: body.split("||").map((alt) => splitTop(alt, ";").map((it) => {
    const ops = [], sides = [""]; let d = 0;
    for (const c of it.replace(/<=/g, "≤").replace(/>=/g, "≥")) { if ("([{".includes(c)) d++; if (")]}".includes(c)) d--; if (!d && "=<>≤≥:".includes(c)) { ops.push(c); sides.push(""); } else sides[sides.length - 1] += c; }
    return { ops, sides: sides.map((x) => keyValue(x, flags.has("x"))) };
  })) };
}
const FLIP = { "<": ">", ">": "<", "≤": "≥", "≥": "≤" };
const isVar = (n, v) => { n = n && strip(n); return n?.t === "v" && (!v || n.s.toLowerCase() === v); };
function bounds(it, v) { // relation -> { lo, hi } where each is [side, strict]
  const b = {};
  it.ops.forEach((op, j) => {
    const L = it.sides[j], R = it.sides[j + 1], l = isVar(L.n || L, v), r = isVar(R.n || R, v); if (l === r) throw new Bad();
    if (op === "=" && it.ops.length === 1) { b.lo = b.hi = [l ? R : L, false]; return; }
    const o = l ? op : FLIP[op], val = l ? R : L; if (!o || o === "=") throw new Bad();
    const side = o === "<" || o === "≤" ? "hi" : "lo"; if (b[side]) throw new Bad(); b[side] = [val, o === "<" || o === ">"];
  });
  return b;
}
const ineqs = (it) => it.ops.map((op, j) => { const [L, R] = [it.sides[j], it.sides[j + 1]].map((x) => x.n || x); if (!/[<>≤≥]/.test(op)) throw new Bad(); return op === "<" || op === "≤" ? { t: "+", a: [R, { t: "neg", a: L }] } : { t: "+", a: [L, { t: "neg", a: R }] }; });
function matchPlane(ks, ss) { // inequalities in x and y that describe a region; < and <= both accepted
  const one = (a, b) => { const V = vars(a); if (!setEq(V, vars(b))) return false; let c = null; for (let j = 0; j < 9; j++) { const e = env(V, j), x = ev(a, e), y = ev(b, e); if (Math.abs(x) < 1e-6) continue; const q = y / x; if (c === null) c = q; else if (!close(c, q, 1e-6)) return false; } return c > 1e-9; };
  const K = ks.flatMap(ineqs), S = ss.flatMap(ineqs).map(lower);
  if (pair(K, S, one)) return { r: 1 };
  return S.length < K.length && S.every((x) => K.some((k) => one(k, x))) ? { r: 0, msg: "That is right so far, but there are more inequalities to find." } : { r: 0 };
}
function matchRegion(ks, ss, le) {
  if (new Set(ks.flatMap((k) => k.sides.flatMap((x) => (x.n ? [...vars(x.n)] : [])))).size > 1) return matchPlane(ks, ss);
  let v; for (const s of ks[0].sides) if (s.n && isVar(s.n)) { v = strip(s.n).s.toLowerCase(); break; }
  const K = ks.map((k) => bounds(k, v)); let St;
  try { St = ss.map((s) => bounds(s, v)); } catch { return { r: 0, msg: `Write your answer as an inequality for ${v}.` }; }
  if (K.length === 1 && St.length === 2 && !(St[0].lo && St[1].lo) && !(St[0].hi && St[1].hi)) St = [{ ...St[0], ...St[1] }];
  if (K.length !== St.length) return { r: 0 };
  let ends = false;
  const one = (a, b) => ["lo", "hi"].every((e) => { if (!a[e] !== !b[e]) return false; if (!a[e]) return true; if (!matchValue(a[e][0], b[e][0])) return false; if (a[e][1] !== b[e][1]) ends = true; return true; });
  if (!pair(K, St, one)) return { r: 0 };
  return ends && !le ? { r: 0, msg: "The numbers are right. Check the signs: should they be < or ≤?" } : { r: 1 };
}
function pair(K, S, f) { if (!K.length) return !S.length; return S.some((s, j) => f(K[0], s) && pair(K.slice(1), S.filter((_, x) => x !== j), f)); }

function matchEquation(k, s) { // whole equations, any rearrangement
  if (s.ops.length !== 1 || s.ops[0] !== "=") return false;
  const f = (it) => { const [a, b] = it.sides.map((x) => x.n || x); return { t: "+", a: [a, { t: "neg", a: b }] }; };
  let F = f(k), G = f(s); if (!setEq(vars(F), vars(G))) { F = lower(F); G = lower(G); if (!setEq(vars(F), vars(G))) return false; }
  const V = vars(F); let c = null, ok = 0, prop = true;
  for (let j = 0; j < 9; j++) { const e = env(V, j), x = ev(F, e), y = ev(G, e); if (Math.abs(x) < 1e-6 || !Number.isFinite(x) || !Number.isFinite(y)) continue; const q = y / x; if (c === null) c = q; else if (!close(c, q, 1e-6)) { prop = false; break; } ok++; }
  if (prop && ok > 2 && Math.abs(c) > 1e-9) return true;
  const [a, b] = k.sides.map((x) => strip(x.n)); if (a.t !== "v" || vars(b).has(a.s) || !V.has(a.s)) return false;
  ok = 0; for (let j = 0; j < 9; j++) { const e = env(V, j); e[a.s] = ev(b, e); if (!Number.isFinite(e[a.s])) continue; const y = ev(G, e); if (Number.isNaN(y)) continue; if (Math.abs(y) > 1e-6 * Math.max(1, Math.abs(e[a.s]))) return false; const y2 = ev(G, { ...e, [a.s]: e[a.s] + 0.37 }); if (Math.abs(y2) < 1e-6) return false; ok++; }
  return ok > 2;
}
const factors = (n) => { n = n.t === "par" ? strip(n) : n; return n.t === "*" ? n.a.flatMap(factors) : n.t === "neg" ? factors(n.a) : n.t === "^" && strip(n.b).t === "n" ? Array(Math.min(20, Math.round(ev(n.b, {})))).fill(0).flatMap(() => factors(n.a)) : [n]; };
function formOk(flags, k, s) { // k, s are expression trees with the same value
  const raw = strip(s), body = raw.t === "neg" ? strip(raw.a) : raw;
  if (flags.has("x") && some(s, (n) => n.t === "n" && n.dec)) return "Give an exact answer, not a decimal.";
  if (flags.has("sf")) { const p = body.t === "*" && body.a.length === 2 ? body.a.map(strip) : [], m = p[0] && decimalish(p[0]); if (!(m && m.v >= 1 && m.v < 10 && p[1].t === "^" && strip(p[1].a).v === 10)) return "Write it in standard form."; }
  if (flags.has("i") && (some(s, (n) => n.t === "n" && n.v > 3 && [2, 3, 5, 7, 11, 13].some((d) => n.v % d === 0 && n.v !== d) && !isExp(s, n)))) return "Write it as a product of prime factors.";
  if (flags.has("o") && body.t !== "n") return "Write it as an ordinary number.";
  if (flags.has("f") && k) { const a = factors(k), b = factors(s), poly = (x) => x.filter((n) => !constant(n)).length, c = (x) => Math.abs(x.filter(constant).reduce((p, n) => p * ev(n, {}), 1)); if (poly(b) < poly(a) || !close(c(a), c(b))) return poly(b) > 1 || factors(s).length > 1 ? "Your expression is equal, but it can be factorised further." : "Your expression is equal, but the question asks you to factorise."; }
  if (flags.has("e") && k && (some(s, (n) => (n.t === "*" && n.a.some((x) => strip(x).t === "+")) || (n.t === "^" && strip(n.a).t === "+")) || leaves(s) > leaves(k) + 1)) return "Your expression is equal, but expand the brackets and collect like terms.";
  if (flags.has("c") && k) { const L = (n) => (n.t === "v" ? 1 : kids(n).reduce((t, x) => t + L(x), 0)); if (L(s) > L(k)) return "Your expression is equal, but it is not in the form the question asks for."; }
  if (flags.has("s") && k && leaves(s) > leaves(k) + 1) return "Your answer is equal, but it can be simplified.";
  if (flags.has("s") && k && constant(k)) { const F = (n) => { n = strip(n); if (n.t === "neg") n = strip(n.a); return n.t === "/" && strip(n.a).t === "n" && strip(n.b).t === "n" ? strip(n.b).v : null; }, a = F(k), b = F(s); if (a && b && b > a) return "Your answer is equal, but it can be simplified."; }
  return null;
}
const isExp = (root, node) => some(root, (n) => n.t === "^" && some(n.b, (x) => x === node));
const UNIT = /(?:\s*(?:\^\s*\{?-?\d\}?|(?:kmh|ms|Ns|Nm|cm|mm|km|kg|ml|mph|hours?|minutes?|mins?|seconds?|secs?|years?|days?|litres?|grams?|metres?|people|m|s|g|h|N|J|W)(?![A-Za-z])|\/|\{|\}|\\frac|°))+\s*$/;

function readStudent(latex) {
  let s = tidy(latex); if (s.includes("\u0000")) throw new Bad();
  const pm = (x) => (/\\pm/.test(x) ? [x.replace(/\\pm/g, "+").replace(/\\mp/g, "-"), x.replace(/\\pm/g, "-").replace(/\\mp/g, "+")] : [x]);
  return pm(s).flatMap((x) => parser(x, false));
}
function matchIntegral(k, s) { // the key ends in +c; any letter will do for the constant
  const x = [...vars(k)].find((v) => v !== "c"), extra = [...vars(s)].filter((v) => v !== x); if (extra.length > 1) return { r: 0 };
  const L = extra[0]; let ok = 0, d = null;
  for (let j = 0; j < 9; j++) {
    const X = 0.4 + j * 0.7, a = ev(k, { [x]: X, c: 0 }), b = ev(s, L ? { [x]: X, [L]: 0 } : { [x]: X }); if (!close(a, b, 1e-6)) return { r: 0 };
    if (L) { const t = ev(s, { [x]: X, [L]: 1 }) - b; if (d === null) d = t; if (!close(t, d, 1e-6) || Math.abs(t) < 1e-9) return { r: 0 }; } ok++;
  }
  return L ? { r: 1 } : { r: 2, msg: "Right, but do not forget the constant of integration, + c." };
}
const isList = (alt) => alt.length > 1;
function against(key, alt, st) {
  const { flags } = key, k0 = alt[0];
  if (/[<>≤≥]/.test(k0.ops.join(""))) return matchRegion(alt, st, flags.has("le"));
  if (k0.ops[0] === ":") {
    const s = st[0]; if (st.length !== 1 || s.ops.some((o) => o !== ":") || s.sides.length !== k0.sides.length) return { r: 0 };
    const a = k0.sides.map((x) => ev(x.n, {})), b = s.sides.map((x) => ev(x, {})), q = b[0] / a[0];
    return a.every((x, j) => close(x * q, b[j])) ? (close(q, 1) || !flags.has("s") ? { r: 1 } : { r: 2, msg: "Your ratio is equal, but it is not in the form the question asks for." }) : { r: 0 };
  }
  const rhs = (s) => (s.ops.length && s.ops.every((o) => o === "=") ? s.sides.at(-1) : s.ops.length ? null : s.sides[0]);
  const nameOf = (it) => (it.ops.length === 1 && it.ops[0] === "=" && isVar(it.sides[0].n || it.sides[0]) ? strip(it.sides[0].n || it.sides[0]).s : null);
  if (flags.has("xy") && st.some((s) => /^[xy]$/i.test(nameOf(s) || ""))) { // x = 1, y = 2, x = 3, y = 4 (or x = 1, 3 and y = 2, 4) as pairs
    let at = ""; const g = { x: [], y: [] };
    for (const s of st) { at = nameOf(s)?.toLowerCase() || at; const v = rhs(s); if (!v || !g[at]) return { r: 0 }; g[at].push(v); }
    if (g.x.length !== g.y.length) return { r: 0, msg: "Give both x and y." };
    st = g.x.map((x, j) => ({ ops: [], sides: [{ t: "tup", a: [x, g.y[j]] }] }));
  }
  if (isList(alt)) {
    const named = alt.every(nameOf);
    const f = (k, s) => { if (k.ops.length) { const a = nameOf(k), b = nameOf(s); if (a && b) return a.toLowerCase() === b.toLowerCase() && matchValue(k.sides[1], s.sides[1]); return s.ops.length === 1 && matchEquation(k, s); } const v = rhs(s); return !!v && matchValue(k.sides[0], v); };
    if (named && st.every((s) => !s.ops.length)) return { r: st.length === alt.length && alt.every((k, j) => matchValue(k.sides[1], st[j].sides[0])) ? 1 : 0, msg: undefined };
    // the same value written twice, as in "x = 3, 3", counts once
    if (pair(alt, st, f)) return { r: 1 };
    if (st.length < alt.length && st.every((s) => alt.some((k) => f(k, s)))) return { r: 0, msg: `That is right so far, but there ${alt.length - st.length === 1 ? "is another answer" : "are more answers"} to find.` };
    return { r: 0 };
  }
  if (st.length !== 1) return { r: 0, msg: st.some((s) => { const v = rhs(s); return !k0.ops.length && v && matchValue(k0.sides[0], v); }) ? "One of these is right, but only one answer is needed." : undefined };
  const s = st[0];
  if (k0.ops.length) {
    if (matchEquation(k0, s)) return flags.has("z") && (!s.sides.some((x) => strip(x).v === 0) || s.sides.some((x) => some(x, (n) => n.dec || n.t === "/"))) ? { r: 2, msg: "Your equation is right, but it is not in the form the question asks for." } : { r: 1 };
    if (!s.ops.length && nameOf(k0) && matchValue(k0.sides[1], s.sides[0])) return { r: 2, msg: "Write it as an equation." };
    return { r: 0 };
  }
  const v = rhs(s);
  if (flags.has("int")) return v ? matchIntegral(k0.sides[0].n, v) : { r: 0 };
  if (!v || !matchValue(k0.sides[0], v)) return { r: 0 };
  const why = k0.sides[0].n && !["tup", "vec"].includes(k0.sides[0].n.t) ? formOk(flags, k0.sides[0].n, v) : k0.sides[0].range && flags.has("sf") ? formOk(new Set(["sf"]), null, v) : null;
  return why ? { r: 2, msg: why } : { r: 1 };
}
export function check(keyText, latex) {
  const key = parseKey(keyText); let st;
  if (/[<>]/.test(keyText)) latex = latex.replace(/\b[fgh](?:\^\{?-1\}?)?\s*(?:\\left)?\(x(?:\\right)?\)/g, "y"); // f(x) > 3 for a range
  const trials = [latex]; { const t = tidy(latex).replace(/[{}]/g, (c) => c), u = latex.replace(/\\(?:mathrm|text|operatorname)\{([^{}]*)\}/g, " $1").replace(UNIT, ""); if (u.trim() && u !== latex && key.alts.some((al) => !/[A-Za-z]/.test([al].flat().flatMap((a) => a.sides).map((x) => (x.n ? [...vars2(x)].join("") : "")).join("")))) trials.push(u); }
  let best = null;
  for (const t of trials) {
    try { st = readStudent(t); } catch (e) { if (e instanceof Bad) continue; throw e; }
    for (const alt of key.alts) { let x; try { x = against(key, alt, st); } catch (e) { if (!(e instanceof Bad)) throw e; x = { r: 0 }; } if (x.r === 1) return x; if (!best || (x.r || 0) > best.r || (x.msg && !best.msg)) best = x; }
  }
  return best || { r: null, msg: "We could not read that. Check for empty boxes or missing brackets." };
}
const vars2 = (x) => (x.parts ? new Set(x.parts.flatMap((p) => (p.n || p.parts ? [...vars2(p)] : []))) : x.n ? vars(x.n) : new Set());
