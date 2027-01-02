// The question bank's storage: Firebase sign-in and Firestore, called directly over the web.
// What each person may read or write is decided by the access rules in Firebase, not by this file.
import { MOVED } from "./moved.js";
const L = new URLSearchParams(location.search).has("emulator") && ["localhost", "127.0.0.1"].includes(location.hostname);
const PROJECT = "petermagdy-sat", KEY = "AIzaSyAnRDExU8A0M-5pJHYeYKPeKQp4h8YI-38", DOMAIN = "students.petermagdy-sat.app";
const ID = (L ? "http://localhost:9099/" : "https://") + "identitytoolkit.googleapis.com/v1/accounts:";
const TOK = (L ? "http://localhost:9099/" : "https://") + "securetoken.googleapis.com/v1/token?key=" + KEY;
const DB = `projects/${PROJECT}/databases/(default)/documents`, FS = (L ? "http://localhost:8080" : "https://firestore.googleapis.com") + "/v1/" + DB;
export const UNITS = ["1H", "2H", "P1", "P2", "S1", "M1"];
export class Err extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const NET = "No connection. Please check your internet and try again.", GONE = "That assignment is not there any more.";
const cleanName = (s) => { s = String(s ?? "").trim().slice(0, 80); if (!s) throw new Err(400, "Please give a name."); return s; };
const cleanUser = (s) => { s = String(s ?? "").trim().toLowerCase(); if (!/^[a-z0-9][a-z0-9._-]{2,29}$/.test(s)) throw new Err(400, "A username needs 3 to 30 letters or numbers, with no spaces."); return s; };
const cleanPw = (s) => { if (typeof s !== "string" || s.length < 8 || s.length > 200) throw new Err(400, "A password needs at least 8 characters."); return s; };
const unitsOf = (a) => { const u = UNITS.filter((x) => Array.isArray(a) && a.includes(x)); if (!u.length) throw new Err(400, "Please tick at least one unit."); return u; }; // the teacher picks any mix
const examsOf = (b, units) => Object.fromEntries(units.filter((u) => /^20\d\d-\d\d$/.test(b?.[u])).map((u) => [u, b[u]])); // the exam session of each unit
const cleanGroup = (s) => String(s ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
const goodId = (id) => typeof id === "string" && /^(1H|2H|P1|P2|S1|M1)\|.{3,60}$/.test(id);
const email = (u) => `${u}@${DOMAIN}`;

/* Firestore's own way of writing values */
const enc = (v) => v === null || v === undefined ? { nullValue: null } : typeof v === "boolean" ? { booleanValue: v } : typeof v === "number" ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }) : typeof v === "string" ? { stringValue: v }
  : Array.isArray(v) ? { arrayValue: { values: Array.from(v, enc) } } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } };
const dec = (v) => "stringValue" in v ? v.stringValue : "integerValue" in v ? +v.integerValue : "doubleValue" in v ? v.doubleValue : "booleanValue" in v ? v.booleanValue : "arrayValue" in v ? (v.arrayValue.values || []).map(dec) : "mapValue" in v ? fields(v.mapValue) : null;
const fields = (d) => Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, dec(v)]));
const fp = (k) => "`" + k.replace(/[\\`]/g, "\\$&") + "`";

/* sign-in, kept on this device until the person signs out */
const SK = "qb_session" + (L ? "_test" : "");
let ses = null; try { ses = JSON.parse(localStorage.getItem(SK)); } catch { /* signed out */ }
const keep = (s) => { ses = s; try { s ? localStorage.setItem(SK, JSON.stringify(s)) : localStorage.removeItem(SK); } catch { /* private window */ } };
async function call(url, opt) { try { return await fetch(url, opt); } catch { throw new Err(0, NET); } }
async function account(what, body) {
  const r = await call(ID + what + "?key=" + KEY, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), j = await r.json().catch(() => ({}));
  if (r.ok) return j;
  const m = String(j.error?.message || "");
  if (/^(EMAIL_NOT_FOUND|INVALID_PASSWORD|INVALID_LOGIN_CREDENTIALS|INVALID_EMAIL|USER_DISABLED)/.test(m)) throw new Err(401, "Wrong username or password.");
  if (/^TOO_MANY/.test(m)) throw new Err(429, "Too many tries. Please wait a few minutes, then try again.");
  const e = new Err(r.status, "Something went wrong. Please try again."); e.code = m; throw e;
}
const start = (j) => ({ t: j.idToken, r: j.refreshToken, x: Date.now() + (+j.expiresIn - 120) * 1000, id: j.localId, mail: j.email });
let renewing = null;
async function token() {
  if (!ses) throw new Err(401, "Please sign in.");
  if (Date.now() < ses.x) return ses.t;
  renewing ||= (async () => {
    const r = await call(TOK, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: ses.r }) }), j = await r.json().catch(() => ({}));
    if (r.status === 400 || r.status === 403) { keep(null); throw new Err(401, "Please sign in again."); }
    if (!r.ok) throw new Err(r.status, "Something went wrong. Please try again.");
    keep({ ...ses, t: j.id_token, r: j.refresh_token, x: Date.now() + (+j.expires_in - 120) * 1000 });
  })().finally(() => (renewing = null));
  await renewing; return ses.t;
}
async function fs(path, body, keepalive) {
  const r = await call(FS + path, { method: body ? "POST" : "GET", keepalive: !!keepalive, headers: { authorization: "Bearer " + (await token()), ...(body ? { "content-type": "application/json" } : {}) }, body: body && JSON.stringify(body) });
  if (r.status === 404) return null;
  const j = await r.json().catch(() => ({}));
  if (r.ok) return j;
  if (r.status === 401) { keep(null); throw new Err(401, "Please sign in again."); }
  throw new Err(r.status, r.status === 403 ? "This is not open for your account." : r.status === 429 ? "The site has reached its free limit for today. Please try again tomorrow." : "Something went wrong. Please try again.");
}
const seg = (p) => p.split("/").map(encodeURIComponent).join("/");
const get = async (p) => { const d = await fs("/" + seg(p)); return d && fields(d); };
async function list(col) {
  const out = []; let page = "";
  do { const j = await fs(`/${col}?pageSize=300${page && "&pageToken=" + encodeURIComponent(page)}`); for (const d of j?.documents || []) out.push({ $: decodeURIComponent(d.name.split("/").pop()), ...fields(d) }); page = j?.nextPageToken || ""; } while (page);
  return out;
}
const query = async (col, field, op, value) => (await fs(":runQuery", { structuredQuery: { from: [{ collectionId: col }], where: { fieldFilter: { field: { fieldPath: field }, op, value: enc(value) } } } })).filter((x) => x.document).map((x) => ({ $: x.document.name.split("/").pop(), ...fields(x.document) }));
const name = (p) => `${DB}/${p}`;
const put = (p, data) => ({ update: { name: name(p), fields: enc(data).mapValue.fields } });
const patch = (p, data, mask = Object.keys(data)) => ({ ...put(p, data), updateMask: { fieldPaths: mask } });
const del = (p) => ({ delete: name(p) });
const commit = (writes, keepalive) => fs(":commit", { writes }, keepalive);

/* a student account belongs to the first browser it is used in; the rules in Firebase check this */
const DK = "qb_device" + (L ? "_test" : "");
function deviceKey() {
  let k = null; try { k = localStorage.getItem(DK); } catch { /* checked below */ }
  if (!k) { k = [...crypto.getRandomValues(new Uint8Array(24))].map((x) => x.toString(16).padStart(2, "0")).join(""); try { localStorage.setItem(DK, k); } catch { throw new Err(400, "This browser cannot remember your sign-in. Please turn off private browsing, then try again."); } }
  return k;
}
async function claimDevice(u) {
  const at = JSON.parse(atob(ses.t.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).auth_time;
  try { await commit([put("qb_device/" + u, { key: deviceKey(), at })]); }
  catch (e) { keep(null); throw e.status === 403 ? new Err(403, "This account is already used on another device. Please ask your teacher to reset it.") : e; }
}

/* who is signed in */
let me = null, levels = {};
const shown = (u, x) => ({ username: u, name: x.name, role: "student", units: x.units || [], exams: x.exams || {}, groups: x.groups || [], active: x.active !== false, created: x.created || 0, seen: x.seen || null });
async function who() {
  const mail = ses.mail.toLowerCase();
  if (!mail.endsWith("@" + DOMAIN)) {
    try { levels = spread((await get("qb_meta/levels")) || {}, "level"); await list("qb_keys"); } catch (e) { if (e.status === 403) { keep(null); throw new Err(403, "This is not the teacher account."); } throw e; }
    return { username: mail, name: "Mr. Peter Magdy", role: "teacher", units: UNITS, active: true };
  }
  const u = mail.split("@")[0]; let x;
  try { x = await get("qb_users/" + u); } catch (e) { if (e.status === 403) x = null; else throw e; }
  if (!x) { keep(null); throw new Err(403, "This account is not open for the question bank. Please ask your teacher."); }
  if (x.active === false) { keep(null); throw new Err(403, "This account is paused. Please ask your teacher."); }
  return shown(u, x);
}
/* Some questions were split so that each part sits in its own topic. Work saved under an old id is shown on its parts. */
const spread = (o, f) => { for (const id of Object.keys(o || {})) if (MOVED[id]) { for (const [to, ps] of MOVED[id]) if (!(to in o)) { const v = f === "answers" || f === "res" ? ps.map((j) => o[id]?.[j] ?? (f === "res" ? null : "")) : o[id]; if (!Array.isArray(v) || v.some((x) => x !== null && x !== "")) o[to] = v; } delete o[id]; } return o; };
const joined = (docs) => { const o = { done: {}, saved: {}, answers: {}, res: {} }; for (const d of docs) for (const f in o) Object.assign(o[f], d?.[f]); return o; };
const merge = (docs) => { const o = joined(docs); for (const f in o) spread(o[f], f); return o; };
const entry = (x) => { const to = MOVED[x.i]?.find(([, ps]) => ps.includes(x.p)); return to ? { ...x, i: to[0], p: to[1].indexOf(x.p) } : x; };
// an assignment keeps the parts that are still in the same unit, so it stays right for everyone who has it
export const nowIn = (qs) => [...new Set((qs || []).flatMap((id) => { const to = MOVED[id]?.map((x) => x[0]); if (!to) return [id]; const same = to.filter((x) => x.slice(0, 2) === id.slice(0, 2)); return same.length ? same : to; }))];
// the signed-in person's own work is saved once under the new ids, and the old ones go
async function settle(docs) {
  const old = joined(docs), now = merge(docs), b = { done: {}, saved: {}, answers: {}, res: {} }; let n = 0;
  for (const f in b) for (const id in old[f]) if (MOVED[id]) { n++; b[f][id] = f === "answers" ? [] : f === "res" ? undefined : 0; for (const [to] of MOVED[id]) if (now[f][to] !== undefined) b[f][to] = now[f][to]; }
  if (n) await progress(b).catch(() => {});
  return now;
}
async function session(signingIn) {
  me = await who();
  if (signingIn && me.role === "student") await claimDevice(me.username);
  if (me.role === "teacher") { const p = await get("qb_progress/teacher"); return { user: me, ...(await settle([p])), levels }; }
  const [l, ...p] = await Promise.all([get("qb_meta/levels"), ...me.units.map((u) => get(`qb_progress/${me.username}~${u}`))]); levels = spread(l || {}, "level");
  if (Date.now() - (me.seen || 0) > 36e5) commit([patch("qb_users/" + me.username, { seen: Date.now() })]).catch(() => {});
  return { user: me, ...(await settle(p)), levels };
}

async function progress(b, last) {
  const now = Date.now(), sets = {}, teacher = me.role === "teacher";
  const at = (id) => (sets[teacher ? "teacher" : `${me.username}~${id.slice(0, 2)}`] ||= { data: { user: me.username }, mask: ["user"] });
  const open = (id) => goodId(id) && me.units.includes(id.slice(0, 2));
  const put1 = (f, id, v) => { const s = at(id); s.mask.push(`${f}.${fp(id)}`); if (v !== undefined) (s.data[f] ||= {})[id] = v; };
  for (const f of ["done", "saved"]) for (const [id, v] of Object.entries(b[f] || {})) if (open(id)) put1(f, id, v ? (v > 1e12 ? v : now) : undefined);
  for (const [id, v] of Object.entries(b.answers || {})) if (open(id)) { const a = (v || []).slice(0, 8).map((x) => String(x ?? "").slice(0, 500)); put1("answers", id, a.some(Boolean) ? a : undefined); }
  for (const [id, v] of Object.entries(b.res || {})) if (open(id)) put1("res", id, v);
  const w = Object.entries(sets).map(([k, s]) => patch("qb_progress/" + k, s.data, s.mask));
  const log = (b.log || []).filter((x) => open(x.i)).map((x) => JSON.stringify({ i: x.i, p: x.p, a: String(x.a ?? "").slice(0, 500), r: x.r, t: x.t || now, n: x.n }));
  if (log.length && !teacher) { const p = `qb_log/${me.username}~${new Date(now).toISOString().slice(0, 7)}`; w.push({ ...patch(p, { user: me.username }), updateTransforms: [{ fieldPath: "e", appendMissingElements: { values: log.map(enc) } }] }); }
  if (w.length) await commit(w, last);
  return { ok: true };
}
const readLog = async (u) => (await query("qb_log", "user", "EQUAL", u)).sort((a, b) => (a.$ < b.$ ? -1 : 1)).flatMap((d) => (d.e || []).map((x) => { const { n, ...y } = JSON.parse(x); return entry(y); })).sort((a, b) => a.t - b.t);

/* students: each has a Firebase account, shared with the practice hub if it was made there */
async function addStudents(b) {
  const ready = (b.list || []).map((x) => ({ u: cleanUser(x.username), name: cleanName(x.name), units: unitsOf(x.units), exams: x.exams, group: cleanGroup(x.group), pw: cleanPw(x.password) }));
  if (!ready.length) throw new Err(400, "Please add at least one student.");
  const added = [];
  for (const x of ready) {
    let j; const base = x.u.slice(0, 27); // a name taken here or in the practice hub gets a number
    for (let k = 2; !j; k++) {
      try { j = await account("signUp", { email: email(x.u), password: x.pw, returnSecureToken: true }); }
      catch (e) { if (!/^EMAIL_EXISTS/.test(e.code) || k > 30) throw e; x.u = base + k; }
    }
    const d = { uid: j.localId, name: x.name, units: x.units, exams: examsOf(x.exams, x.units), groups: x.group ? [x.group] : [], active: true, created: Date.now(), seen: null };
    try { await commit([put("qb_users/" + x.u, d), put("qb_secrets/" + x.u, { password: x.pw })]); }
    catch (e) { await account("delete", { idToken: j.idToken }).catch(() => {}); throw e; }
    added.push(shown(x.u, d));
  }
  return { added };
}
const allProgress = async () => { const by = {}; for (const p of await list("qb_progress")) if (p.$ !== "teacher") (by[p.user] ||= []).push(p); return Object.fromEntries(Object.entries(by).map(([u, d]) => [u, merge(d)])); };
async function listStudents() {
  const [us, ps, dv] = await Promise.all([list("qb_users"), allProgress(), list("qb_device")]), has = new Set(dv.map((x) => x.$));
  return { students: us.map((x) => { const by = {}; for (const id of Object.keys(ps[x.$]?.done || {})) by[id.slice(0, 2)] = (by[id.slice(0, 2)] || 0) + 1; return { ...shown(x.$, x), done: by, device: has.has(x.$) }; }).sort((a, b) => a.name.localeCompare(b.name)) };
}
async function student(u) { const x = await get("qb_users/" + cleanUser(u)); if (!x) throw new Err(404, "No student with that username."); return x; }
async function changeStudent(u, b, remove) {
  const x = await student(u), known = async () => account("signInWithPassword", { email: email(u), password: (await get("qb_secrets/" + u))?.password || "?", returnSecureToken: true });
  if (remove) {
    try { await account("delete", { idToken: (await known()).idToken }); } catch (e) { if (e.status !== 401) throw e; }
    const [p, l] = await Promise.all([query("qb_progress", "user", "EQUAL", u), query("qb_log", "user", "EQUAL", u)]);
    await commit([del("qb_users/" + u), del("qb_secrets/" + u), del("qb_device/" + u), ...p.map((d) => del("qb_progress/" + decodeURIComponent(d.$))), ...l.map((d) => del("qb_log/" + decodeURIComponent(d.$)))]);
    return { ok: true };
  }
  if (b.password !== undefined) { const j = await known(); await account("update", { idToken: j.idToken, password: cleanPw(b.password), returnSecureToken: false }); await commit([put("qb_secrets/" + u, { password: b.password })]); return { ok: true }; }
  if (b.device === "reset") { await commit([del("qb_device/" + u)]); return { ok: true }; }
  const d = {}; if (b.active !== undefined) d.active = !!b.active; if (b.units !== undefined) d.units = unitsOf(b.units); if (b.exams !== undefined) d.exams = examsOf(b.exams, d.units || x.units || []); if (b.name !== undefined) d.name = cleanName(b.name);
  await commit([patch("qb_users/" + u, d)]); return { student: shown(u, { ...x, ...d }) };
}

// A group is a name kept on each of its students. from: the group to change, or "" for a new one; no members removes it.
async function saveGroup({ from = "", name: to = "", members = [] }, remove) {
  const us = await list("qb_users"), set = new Set(members), w = []; to = cleanGroup(to);
  if (!remove) { if (!to) throw new Err(400, "Please give the group a name."); if (!set.size) throw new Err(400, "Please tick at least one student."); if (to !== from && us.some((u) => (u.groups || []).some((g) => g.toLowerCase() === to.toLowerCase() && g !== from))) throw new Err(400, "There is already a group with this name."); }
  for (const u of us) { const old = u.groups || [], g = old.filter((x) => x !== from && x !== to); if (!remove && set.has(u.$)) g.push(to); g.sort(); if (g.join("|") !== [...old].sort().join("|")) w.push(patch("qb_users/" + u.$, { groups: g })); }
  if (w.length) await commit(w); return { ok: true };
}
async function wholeClass() {
  const [us, ps, ls] = await Promise.all([list("qb_users"), allProgress(), list("qb_log")]), by = {};
  for (const d of ls.sort((a, b) => (a.$ < b.$ ? -1 : 1))) (by[d.user] ||= []).push(...(d.e || []).map((x) => entry(JSON.parse(x))));
  return { students: us.map((x) => ({ ...shown(x.$, x), done: ps[x.$]?.done || {}, log: (by[x.$] || []).sort((a, b) => a.t - b.t) })).sort((a, b) => a.name.localeCompare(b.name)) };
}

async function assignments(id, b, method) {
  const teacher = me.role === "teacher", out = ({ $, ...a }) => ({ id: $, ...a, qs: nowIn(a.qs) }), order = (x, y) => (x.due < y.due ? 1 : x.due > y.due ? -1 : y.created - x.created);
  if (method === "GET") {
    if (!teacher) { const l = (await query("qb_assign", "to", "ARRAY_CONTAINS", me.username)).map(out).sort(order); if (!id) return { assignments: l }; const a = l.find((x) => x.id === id); if (!a) throw new Err(404, GONE); return { assignment: a }; }
    if (!id) { const [l, ps] = await Promise.all([list("qb_assign"), allProgress()]); return { assignments: l.map(out).sort(order).map((a) => ({ ...a, finished: a.to.filter((n) => a.qs.every((q) => ps[n]?.done[q])).length })) }; }
    const a = await get("qb_assign/" + id); if (!a) throw new Err(404, GONE); a.qs = nowIn(a.qs);
    const [us, ps] = await Promise.all([list("qb_users"), allProgress()]), set = new Set(a.qs);
    const rows = await Promise.all(us.filter((u) => a.to.includes(u.$)).map(async (u) => ({ username: u.$, name: u.name, done: Object.fromEntries(a.qs.filter((q) => ps[u.$]?.done[q]).map((q) => [q, ps[u.$].done[q]])), log: (await readLog(u.$)).filter((x) => set.has(x.i)) })));
    return { assignment: { id, ...a }, students: rows.sort((x, y) => x.name.localeCompare(y.name)) };
  }
  if (method === "DELETE") { await commit([del("qb_assign/" + id)]); return { ok: true }; }
  const old = id ? await get("qb_assign/" + id) : { created: Date.now() }; if (!old) throw new Err(404, GONE);
  const a = { created: old.created, title: String(b.title ?? "").trim().slice(0, 100), due: String(b.due ?? ""), qs: [...new Set((b.qs || []).filter(goodId))].slice(0, 100), to: [...new Set(b.to || [])].slice(0, 500) };
  if (!a.title) throw new Err(400, "Please give the assignment a title.");
  if (!/^20\d\d-\d\d-\d\d$/.test(a.due)) throw new Err(400, "Please choose a due date.");
  if (!a.qs.length) throw new Err(400, "Please add at least one question.");
  if (!a.to.length) throw new Err(400, "Please choose at least one student.");
  const us = Object.fromEntries((await list("qb_users")).map((u) => [u.$, u])), need = [...new Set(a.qs.map((q) => q.slice(0, 2)))];
  if (a.to.some((n) => !us[n])) throw new Err(400, "One of these students is not on the site any more. Please refresh the page.");
  const no = a.to.filter((n) => need.some((x) => !us[n].units.includes(x)));
  if (no.length) throw new Err(400, `These questions are not in the units of ${no.map((n) => us[n].name).join(", ")}.`);
  id ||= [...crypto.getRandomValues(new Uint8Array(8))].map((x) => x.toString(16).padStart(2, "0")).join("");
  await commit([put("qb_assign/" + id, a)]); return { assignment: { id, ...a } };
}

/* the question files are locked; each unit has its own key, given only to people on that unit */
const b64 = { to: (a) => btoa(String.fromCharCode(...new Uint8Array(a))), from: (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)) };
const unlock = new Map();
const unitKey = (u) => { if (!unlock.has(u)) { const p = get("qb_keys/" + u).then((d) => { if (!d) throw new Err(404, "The question files are not unlocked yet. The teacher needs to open the setup link once."); return crypto.subtle.importKey("raw", b64.from(d.key), "AES-GCM", false, ["decrypt"]); }); p.catch(() => unlock.delete(u)); unlock.set(u, p); } return unlock.get(u); };
export async function file(unit, path, v) {
  const [key, r] = await Promise.all([unitKey(unit), call(`data/${path}${v ? "?v=" + v : ""}`, v ? {} : { cache: "no-cache" })]);
  if (!r.ok) throw new Err(r.status, "This file did not load. Please try again.");
  const b = await r.arrayBuffer(); return crypto.subtle.decrypt({ name: "AES-GCM", iv: b.slice(0, 12) }, key, b.slice(12));
}
export async function questions() {
  return { units: await Promise.all(UNITS.filter((u) => me.units.includes(u)).map(async (u) => JSON.parse(new TextDecoder().decode(await file(u, u + ".bin"))))) };
}
async function saveKeys(code) {
  const base = await crypto.subtle.importKey("raw", b64.from(code), "HKDF", false, ["deriveBits"]), w = [];
  for (const u of UNITS) w.push(put("qb_keys/" + u, { key: b64.to(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(), info: new TextEncoder().encode("qb " + u) }, base, 256)) }));
  // the key must open the files before it is stored
  const k = await crypto.subtle.importKey("raw", b64.from(w[0].update.fields.key.stringValue), "AES-GCM", false, ["decrypt"]), b = await (await call("data/1H.bin", {})).arrayBuffer();
  try { await crypto.subtle.decrypt({ name: "AES-GCM", iv: b.slice(0, 12) }, k, b.slice(12)); } catch { throw new Err(400, "This setup link is not complete. Please copy the whole link again."); }
  await commit(w); unlock.clear();
}

export async function api(path, b = {}, method = "GET", last = false) {
  if (path === "login") {
    const n = String(b.username ?? "").trim().toLowerCase();
    keep(start(await account("signInWithPassword", { email: n.includes("@") ? n : email(n), password: String(b.password ?? ""), returnSecureToken: true }))); unlock.clear();
    const s = await session(true);
    if (b.code) { if (me.role !== "teacher") { keep(null); throw new Err(403, "Only the teacher can use this link."); } await saveKeys(b.code); }
    return s;
  }
  if (path === "logout") { keep(null); me = null; unlock.clear(); return { ok: true }; }
  if (path === "me") { if (!ses) return { user: null }; try { return await session(); } catch (e) { if ([401, 403].includes(e.status)) { keep(null); return { user: null }; } throw e; } }
  if (!ses || !me) throw new Err(401, "Please sign in.");
  if (path === "progress") return progress(b, last);
  if (path === "log") return { log: await readLog(me.username) };
  const [a, id, sub] = path.split("/").map(decodeURIComponent);
  if (a === "assignments") return assignments(id, b, method);
  if (me.role !== "teacher") throw new Err(403, "Only the teacher can do this.");
  if (path === "level") { await commit([patch("qb_meta/levels", { [b.id]: b.level }, [fp(b.id)])]); return { ok: true }; }
  if (path === "logins") { const [us, ss, dv] = await Promise.all([list("qb_users"), list("qb_secrets"), list("qb_device")]), has = new Set(dv.map((x) => x.$)), pw = Object.fromEntries(ss.map((x) => [x.$, x.password])); return { students: us.map((x) => ({ ...shown(x.$, x), password: pw[x.$] || "", device: has.has(x.$) })).sort((a, b) => a.name.localeCompare(b.name)) }; } // the rules let only the teacher read these
  if (path === "class") return wholeClass();
  if (path === "groups") return saveGroup(b, method === "DELETE");
  if (a === "students" && !id) return method === "POST" ? addStudents(b) : listStudents();
  if (a === "students" && sub === "log") { const [x, log, p] = await Promise.all([student(id), readLog(id), query("qb_progress", "user", "EQUAL", id)]); return { student: shown(id, x), log, ...merge(p) }; }
  if (a === "students") return changeStudent(id, b, method === "DELETE");
  throw new Err(404, "Not found.");
}
