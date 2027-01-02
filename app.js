// Peter², the Edexcel question bank: the student and teacher pages.
import { check, parseKey } from "./lib/check.mjs";
import { api as call, file, questions as loadQuestions, nowIn } from "./backend.js";
import { ink, drawButton, forgetView, endDraw } from "./draw.js";
import { coming, sessions, open as openSessions } from "./exams.js";
import { streak, badges, revision } from "./stats.js";
import { sheetButton, endSheet, forgetSheets } from "./sheet.js";
import { loginsPage, classPage, reportPage, worksheetPage, groupBox } from "./more.js";
const app = document.getElementById("app"), LV = ["Easy", "Medium", "Hard"], GROUP = { IGCSE: "OL: International GCSE Maths A", AS: "AS: International AS Level" };
const UN = [["OL", ["1H", "2H"]], ["AS", ["P1", "P2", "S1", "M1"]]];
const clean = () => ({ done: {}, saved: {}, answers: {}, log: [] });
let me = null, S = {}, loaded = 0, D = null, Q = null, urls = [], flushTimer, sending = null, dirty = clean(), tray = [];
const rid = () => Math.random().toString(36).slice(2, 12);
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const n = (x, one, many = one + "s") => `${x} ${x === 1 ? one : many}`;
const ic = (p) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
const I = { save: ic('<path d="M6 3h12v18l-6-5-6 5z"/>'), done: ic('<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>'), q: ic('<path d="M5 3h10l4 4v14H5zM9 11h6M9 15h6"/>'), a: ic('<path d="m4 7 2 2 3-4M4 16l2 2 3-4M13 7h7M13 16h7"/>') };
const curve = (line, axis, grid) => `<svg viewBox="0 0 420 290" aria-hidden="true"><path d="M0 50H420M0 110H420M0 170H420M0 230H420M60 0V290M120 0V290M180 0V290M240 0V290M300 0V290M360 0V290" stroke="${grid}" fill="none"/><path d="M0 230H412M60 290V6" stroke="${axis}" stroke-width="2.5" fill="none"/><path d="M18 290C70 60 120 20 165 60S250 230 300 190 372 60 396 0" fill="none" stroke="${line}" stroke-width="6" stroke-linecap="round" pathLength="1" class="cv"/><path class="ct" d="M62 43H222M210 201H362" stroke="${axis}" stroke-width="2.5" stroke-dasharray="8 7"/><circle class="cd" cx="141" cy="43" r="8" fill="${axis}"/><circle class="cd" cx="283" cy="201" r="8" fill="${axis}"/></svg>`;

/* The teacher's student view: the pages a student gets, with one student's real work or an empty account.
   It lives only in this page's memory. Nothing is saved, and reloading the page ends it. */
let peek = null; // { u: username or "", list: students, log, real: what to put back }
async function inView(path) {
  if (path === "progress") return { ok: true };
  if (path === "log") return { log: peek.log }; // answers checked here are added to this list, and go when the view ends
  const [a, id] = path.split("/"); if (a !== "assignments") throw Object.assign(new Error("This does not work in the student view."), { status: 403 });
  const u = peek.u, l = (await call("assignments")).assignments.filter((x) => !u || x.to.includes(u)); if (!id) return { assignments: l };
  const x = l.find((y) => y.id === id); if (!x) throw Object.assign(new Error("That assignment is not there any more."), { status: 404 }); return { assignment: x };
}
const fresh = () => { clearTimeout(flushTimer); dirty = clean(); past = null; had = null; mine = null; $("#won")?.remove(); forgetView(); };
async function openView(u = "") {
  const old = peek; let r = null, list = old?.list;
  if (!old) { await flush(); list = (await call("students")).students; }
  if (u) r = await call(`students/${encodeURIComponent(u)}/log`);
  const real = old?.real || { me, S, tray }; fresh();
  peek = { u, list, real, log: r?.log || [] };
  me = r ? r.student : { username: "student", name: "Student", role: "student", units: real.me.units, exams: {}, active: true };
  S = { done: r?.done || {}, saved: r?.saved || {}, answers: r?.answers || {}, res: r?.res || {}, levels: real.S.levels }; tray = [];
  location.hash === "#/" ? route() : (location.hash = "#/");
}
function closeView() { if (!peek) return; fresh(); ({ me, S, tray } = peek.real); peek = null; }
const viewBar = () => !peek ? "" : `<div class="vb"><div class="w"><label>Student view <select id="vs"><option value="">Empty student account</option>${peek.list.map((s) => `<option value="${esc(s.username)}"${s.username === peek.u ? " selected" : ""}>${esc(s.name)}</option>`).join("")}</select></label><span>Nothing you do here is saved.</span><button type="button" class="btn" id="vx">Back to my page</button></div></div>`;

async function api(path, body, method = body ? "POST" : "GET", last = false) {
  try { return peek && path !== "logout" ? await inView(path) : await call(path, body || {}, method, last); }
  catch (e) {
    if (e.status === 401 && path !== "login" && me) { me = null; route(); }
    if (e.status === undefined) { console.error(e); throw new Error("Something went wrong. Please try again."); }
    throw e;
  }
}
function toast(t, info) { $("#toast")?.remove(); document.body.insertAdjacentHTML("beforeend", `<div id="toast" role="alert"${info === true ? ' class="info"' : ""}>${esc(t)}</div>`); setTimeout(() => $("#toast")?.remove(), 5000); }
function take(j) { me = j.user; S = { done: j.done || {}, saved: j.saved || {}, answers: j.answers || {}, res: j.res || {}, levels: j.levels || {} }; try { tray = me?.role === "teacher" ? nowIn(JSON.parse(localStorage.getItem("qb_tray") || "[]")) : []; } catch { tray = []; } }

/* progress is sent in small batches, and kept to retry if the connection drops */
function mark(kind, id, on) { on ? (S[kind][id] = on === true ? 1 : on) : delete S[kind][id]; dirty[kind][id] = S[kind][id] || 0; if (kind === "done") { badge(); newBadges(); } clearTimeout(flushTimer); flushTimer = setTimeout(flush, 700); }
async function flush(last = false) {
  clearTimeout(flushTimer);
  if (!me || !Object.values(dirty).some((x) => (Array.isArray(x) ? x.length : Object.keys(x).length))) return sending;
  if (sending && last !== true) { await sending; return flush(); }
  const send = dirty; dirty = clean(); send.res = {}; for (const id of [...Object.keys(send.answers), ...send.log.map((x) => x.i)]) send.res[id] = S.res[id];
  const job = (async () => {
    try { await api("progress", send, "POST", last === true); }
    catch { for (const k of ["done", "saved", "answers"]) dirty[k] = { ...send[k], ...dirty[k] }; dirty.log = [...send.log, ...dirty.log]; if (me) { toast("Your progress is not saved yet. We will keep trying."); flushTimer = setTimeout(flush, 8000); } }
  })();
  sending = job; await job; if (sending === job) sending = null;
}
addEventListener("pagehide", () => flush(true));
document.addEventListener("visibilitychange", () => document.hidden && flush(true));

// the teacher's picture: a square image in this folder; "" shows none
const PHOTO = "teacher.webp";
const photo = (c) => PHOTO ? `<img class="me ${c}" src="${PHOTO}" alt="Mr. Peter Magdy" width="560" height="560">` : "";
const TABS = { // small versions of the home page icons
  bank: '<path d="M4 6.5 6 6v13l10 1.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" opacity=".65"/><rect x="7" y="2.5" width="14" height="16" rx="2.5" fill="currentColor"/><path d="m10.6 10.6 2.6 2.6 4.6-5" fill="none" stroke="var(--tab)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
  papers: '<path d="M6 11V4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.500V11M9.5 7h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M2.5 11.500h19l-1.5 8.200A2 2 0 0 1 18 21.300H6a2 2 0 0 1-2-1.600z" fill="currentColor"/>',
  assignments: '<rect x="4" y="4" width="16" height="17.5" rx="2.5" fill="currentColor"/><rect x="8" y="2" width="8" height="4.5" rx="1.5" fill="currentColor" stroke="var(--tab)" stroke-width="1.5"/><path d="M8 11.500h8M8 16h5" stroke="var(--tab)" stroke-width="2" stroke-linecap="round"/>',
};
const head = (home) => { // the home page has the same buttons as large icons, so the small ones stay off it
  const h = location.hash || "#/", a = h.split("/")[1], here = (k) => (a === k || (k === "progress" && ["mistakes", "revision", "log"].includes(a)) || (k === "bank" && units().some((u) => u.id === a)) ? ' aria-current="page"' : "");
  const links = [...(me.role === "teacher" ? [["students", "Students"], ["class", "Class"]] : [["progress", "My progress"]]), ["account", "Account"]];
  const tab = (k, t, more = "") => `<a href="#/${k}"${here(k) || (k === "assignments" ? here("a") : "")}><svg viewBox="0 0 24 24" aria-hidden="true">${TABS[k]}</svg><span>${t}</span>${more}</a>`;
  return `${viewBar()}<header><div class="w"><div class="hb"><a class="b" href="#/">${photo("h")}<span>Peter²<small>Mr. Peter Magdy</small></span></a><nav aria-label="Account">${links.map(([k, t]) => `<a href="#/${k}"${here(k)}>${t}</a>`).join("")}<button id="out">Sign out</button></nav></div>${home ? "" : `<nav class="tabs" aria-label="Main">${tab("bank", "Question bank")}${tab("papers", "Past papers")}${tab("assignments", "Assignments", '<b id="an0" hidden></b>')}</nav>`}</div></header>`;
};
// the student's assignments, kept for the number beside the Assignments button on every page
let mine = null, mineAt = 0;
const left = (x) => x.qs.filter((q) => Q[q] && !S.done[q]).length;
const badge = () => { const b = $("#an0"); if (!b || !mine) return; const k = mine.filter(left).length; b.hidden = !k; b.textContent = k; b.setAttribute("aria-label", `${k} to do`); };
async function myAssignments(fresh) {
  if (fresh || !mine || Date.now() - mineAt > 12e4) { const u = me.username, a = (await api("assignments")).assignments; if (me?.username !== u) return []; mine = a.filter((x) => x.qs.some((q) => Q[q])); mineAt = Date.now(); }
  badge(); return mine;
}
const todo = (a) => {
  const now = a.filter(left).sort((x, y) => (x.due < y.due ? -1 : 1)), old = a.filter((x) => !left(x)), all = (x) => x.qs.filter((q) => Q[q]).length;
  const row = (x) => { const l = left(x), t = all(x); return `<a class="as${l && late(x.due) ? " late" : ""}" href="#/a/${x.id}"><strong>${esc(x.title)}</strong><span>${l ? `${late(x.due) ? "Was due" : "Due"} ${day(x.due)}` : "Finished"}</span><span class="p">${bar(t - l, t)}${t - l} of ${t} done</span></a>`; };
  return `${now.length ? `<div class="asl">${now.map(row).join("")}</div>` : `<p class="note">You have finished all your assignments.</p>`}${old.length ? `<details class="old"><summary>Finished (${old.length})</summary><div class="asl">${old.map(row).join("")}</div></details>` : ""}`;
};
const crumb = (a) => `<nav aria-label="Breadcrumb"><ul class="crumb">${a.map(([t, h]) => `<li>${h ? `<a href="${h}">${esc(t)}</a>` : `<span aria-current="page">${esc(t)}</span>`}</li>`).join("")}</ul></nav>`;
const page = (html, home) => {
  app.innerHTML = head(home) + html; badge();
  if (peek) { $("#vx").onclick = () => { closeView(); location.hash === "#/" ? route() : (location.hash = "#/"); }; $("#vs").onchange = (e) => openView(e.target.value).catch((x) => { toast(x.message); e.target.value = peek.u; }); }
  if (me.role !== "teacher" && !past) myLog().catch(() => {});
  if (me.role !== "teacher") myAssignments().catch(() => {}); // the page still works without the number
  $("#out").onclick = signOut;
};
const signOut = async () => { closeView(); await flush(); try { await api("logout", {}); } catch (e) { return toast(e.message); } me = null; mine = null; past = null; dirty = clean(); location.hash = "#/"; route(); };
const bar = (d, t) => `<span class="bar"><i style="width:${t ? (100 * d) / t : 0}%"></i></span>`;
const doneIn = (qs) => qs.filter((q) => S.done[q.id]).length;
const level = (q) => S.levels[q.id] ?? q.l;
const setErr = (f, t, good) => { const e = $(".err", f); e.textContent = t || ""; e.classList.toggle("good", !!good); };
function onSubmit(f, fn) {
  f.onsubmit = async (e) => { e.preventDefault(); const b = $("button[type=submit]", f); b.disabled = true; setErr(f, ""); try { await fn(Object.fromEntries(new FormData(f)), f); } catch (x) { if (f.isConnected) setErr(f, x.message); } b.disabled = false; };
}

function loginPage() {
  const code = location.hash.match(/^#\/setup\/([\w-]+)$/)?.[1];
  document.title = "Sign in | Peter²";
  app.innerHTML = `<div class="login"><div class="l"><div class="who">${photo("s")}<b>Mr. Peter Magdy</b></div><h1>Peter²</h1><p>Edexcel maths questions by topic and past papers, with mark schemes.</p>${curve("#fff", "#bcd5ff", "#3c69c4")}</div>
<form><h2>${code ? "Teacher: open the question bank" : "Sign in"}</h2>${code ? "<p>Sign in with the teacher email and password of your practice hub. You need this link only once.</p>" : ""}
<label class="f">${code ? "Teacher email" : "Username"}<input name="username" required autocomplete="username" autocapitalize="none" spellcheck="false"></label>
<label class="f">Password<input name="password" type="password" required autocomplete="current-password"></label>
<p class="err" role="alert"></p><button class="btn" type="submit">Sign in</button>${code ? "" : "<p>Your account works only on the first device you sign in on. For a new device or a new password, ask your teacher.</p>"}${!code && IOS && !isApp() ? `<p class="tip"><b>Want it as an app?</b> Add it before you sign in. ${IOSTEPS} Then open the app and sign in there.</p>` : ""}${installBtn()}</form></div>`;
  onSubmit($("form"), async (d) => { take(await api("login", { ...d, code })); if (code) history.replaceState(null, "", "#/"); route(); });
}

/* Installing the site as an app. In Chrome and Edge the app shares the browser's storage, so it is the same device for the
   one-device lock. On an iPhone or iPad the Home Screen app has its own storage, so it counts as a different device. */
let ask = null;
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isApp = () => navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
const paintInstall = () => $$("[data-install]").forEach((b) => { b.hidden = !ask || isApp(); });
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); ask = e; paintInstall(); });
addEventListener("appinstalled", () => { ask = null; paintInstall(); toast("The app is installed. Open it from its icon."); });
document.addEventListener("click", async (e) => { if (!e.target.closest?.("[data-install]") || !ask) return; const x = ask; ask = null; paintInstall(); await x.prompt(); });
const installBtn = (c = "q") => `<button type="button" class="btn ${c}" data-install${ask && !isApp() ? "" : " hidden"}>Install the app</button>`;
const IOSTEPS = "In Safari, press Share, then Add to Home Screen.";
function installHelp() {
  if (isApp()) return "<p>You are using the app.</p>";
  if (IOS) return `<p>${IOSTEPS}</p>${me.role === "teacher" ? "<p>Then open the app from its icon and sign in.</p>" : "<p>On an iPhone or iPad, the app counts as a new device. Ask your teacher to reset your device first, then sign in inside the app.</p>"}`;
  return `<p>Put Peter² on this device with its own icon.</p>${installBtn("")}<p class="note">No button? Open this page in Chrome or Edge, open the browser menu and choose <b>Install</b> or <b>Add to Home screen</b>.${me.role === "teacher" ? "" : " Use the same browser that you already sign in with, because another browser counts as a new device."}</p>`;
}

const units = () => D.units.filter((u) => me.units.includes(u.id));
const ICONS = {
  bank: '<rect x="14" y="20" width="58" height="72" rx="8" fill="#fff" opacity=".35" transform="rotate(-9 43 56)"/><rect x="30" y="16" width="60" height="76" rx="8" fill="#fff"/><path d="M42 34h36M42 47h24" stroke="#9dbcf0" stroke-width="6" stroke-linecap="round"/><path class="dr" pathLength="1" d="M41 70l9 9 22-22" fill="none" stroke="#1b7a4b" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>',
  assignments: '<rect x="20" y="16" width="64" height="78" rx="9" fill="#fff"/><rect x="37" y="8" width="30" height="18" rx="6" fill="#ffc63d"/><path d="M47 43h25M47 59h25M47 75h16" stroke="#9dbcf0" stroke-width="6" stroke-linecap="round"/><g fill="none" stroke="#1b7a4b" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"><path class="dr" pathLength="1" d="M31 43l3 3 6-7"/><path class="dr" pathLength="1" d="M31 59l3 3 6-7"/></g><circle cx="35" cy="75" r="4" fill="#9dbcf0"/>',
  papers: '<path d="M10 30a8 8 0 0 1 8-8h22l10 11h34a8 8 0 0 1 8 8v44a8 8 0 0 1-8 8H18a8 8 0 0 1-8-8z" fill="#fff" opacity=".35"/><g class="up2"><rect x="26" y="12" width="50" height="62" rx="6" fill="#fff"/><path d="M37 27h28M37 39h28M37 51h16" stroke="#9dbcf0" stroke-width="6" stroke-linecap="round"/></g><path d="M10 58h82l-6 29a8 8 0 0 1-8 6H24a8 8 0 0 1-8-6z" fill="#d5e5fc"/>',
};
const ICON_EYE = ic('<path d="M2 12s3.500-7 10-7 10 7 10 7-3.500 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>');
function homePage() {
  document.title = "Peter²";
  const us = units(), ps = us.filter((u) => u.papers), tile = (k, t, d, more = "") => `<a class="big" href="#/${k}"><svg viewBox="0 0 104 104" aria-hidden="true">${ICONS[k]}</svg><strong>${t}${more}</strong><span>${d}</span></a>`;
  page(`<section class="hero"><div class="w"><div><h1>Hello, ${esc(me.name)}</h1><p>What would you like to open?</p>${me.role === "teacher" ? `<button type="button" class="btn sv0" id="sv0">${ICON_EYE}Student view</button>` : ""}${installBtn("")}</div>${me.role === "teacher" ? "" : `<div class="chips" id="chips">${examChips(me)}</div>`}</div></section><main class="w">${us.length ? `<div class="bigs">${tile("bank", "Question bank", "Questions by topic")}${ps.length ? tile("papers", "Past papers", "Full papers and mark schemes") : ""}${tile("assignments", "Assignments", me.role === "teacher" ? "Give work and see results" : "Work from your teacher", ' <b id="an0" hidden></b>')}</div>${me.role === "teacher" ? `<div class="two2">${small("class", "Class overview", "What your students find hard")}${small("worksheet", "Worksheet maker", "Print questions with your name on them")}</div>` : `<div class="two2 t3">${small("revision", "Smart revision", "Questions that come back to help you remember")}${small("mistakes", "My mistakes", "Practise the questions you got wrong")}${small("progress", "My progress", "Your topics, streak and badges")}</div>`}<div id="todo"></div>` : `<p class="msg">No units are open for your account yet. Please ask your teacher.</p>`}</main>`, true);
  if ($("#sv0")) $("#sv0").onclick = async (e) => { const b = e.currentTarget; b.disabled = true; try { await openView(); } catch (x) { toast(x.message); b.disabled = false; } };
  if (me.role !== "teacher") myLog().then((h) => { const el = $("#chips"); if (!el) return; if (!$(".stk", el)) el.insertAdjacentHTML("afterbegin", streakChip(streak(h, S.done))); for (const [id, k] of [["#mk0", wrongOnes(h).length], ["#rv0", toRevise(h).filter((x) => x.due <= today()).length]]) if (k && $(id)) { $(id).hidden = false; $(id).textContent = k; } }).catch(() => {});
  if (me.role !== "teacher") myAssignments().then((a) => { if ($("#todo") && a.length) $("#todo").innerHTML = `<h2>Your assignments</h2>${todo(a)}`; }).catch((e) => toast(e.message));
}
function bankPage() {
  document.title = "Question bank | Peter²";
  const us = units();
  page(`<section class="hero"><div class="w"><h1>Question bank</h1><p>Pick a unit, then a topic, or search.</p></div></section><main class="w">${us.length ? finder("For example: probability, circle, proof") + `<div id="rest">` + Object.entries(GROUP).map(([g, t]) => {
    const a = us.filter((u) => u.group === g);
    return a.length ? `<h2>${t}</h2><div class="units">${a.map((u) => { const qs = u.topics.flatMap((x) => x.qs), d = doneIn(qs); return `<a class="unit" href="#/${u.id}"><b>${u.id}</b><strong>${u.name}</strong><span>${n(u.topics.length, "topic")}, ${n(qs.length, "question")}</span>${bar(d, qs.length)}<span>${d} done</span></a>`; }).join("")}</div>` : "";
  }).join("") + "</div>" : `<p class="msg">No units are open for your account yet. Please ask your teacher.</p>`}</main>`);
  if (us.length) startFinder(us);
}
async function myAssignPage() {
  document.title = "Assignments | Peter²"; const h = location.hash;
  page(`<section class="hero"><div class="w"><h1>Assignments</h1><p>The work your teacher gave you, with the nearest due date first.</p></div></section><main class="w"><div id="al"><p class="msg">Loading…</p></div></main>`);
  try { const a = await myAssignments(true); if (gone(h)) return; $("#al").innerHTML = a.length ? todo(a) : `<p class="msg">You have no assignments yet.</p>`; } catch (e) { fail("#al")(e); }
}
const day = (d) => new Date(d + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const late = (d) => d < today();
const when = (t) => new Date(t).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const href = (x) => `#/${x.u.id}/${x.t.n}/${x.n}`;
function unitPage(u) {
  document.title = `${u.id} topics | Peter²`;
  page(`<section class="hero"><div class="w">${crumb([["Question bank", "#/bank"], [u.id]])}<h1>${u.name} (${u.id}) <small>Choose a topic</small></h1></div></section><main class="w">${finder(u.topics.some((t) => t.subs) ? "For example: circle, proof, tangent" : "Type a topic name")}<ol class="topics" id="rest">${u.topics.map((t) => { const d = doneIn(t.qs); return `<li><a href="#/${u.id}/${t.n}"><b>${t.n}</b><strong>${esc(t.name)}</strong><span>${n(t.qs.length, "question")}</span><span class="p">${bar(d, t.qs.length)}${d} of ${t.qs.length} done</span></a>${subLinks(u, t)}</li>`; }).join("")}</ol></main>`);
  startFinder([u]);
}

async function bin(u, t, k) {
  const buf = await file(u.id, `${u.id}-${t.n}-${k}.bin`, u.v);
  return (q) => { const [, , o, l] = q[k === "q" ? "q" : "a"]; const url = URL.createObjectURL(new Blob([buf.slice(o, o + l)], { type: "image/webp" })); urls.push(url); return url; };
}
async function pictures(xs, k) { // questions can come from several topics
  const files = new Map(); for (const x of xs) files.set(x.t, files.get(x.t) || bin(x.u, x.t, k));
  return Promise.all(xs.map(async (x) => (await files.get(x.t))(x)));
}
// finding a topic or a subtopic by name; the units given are the ones this person can open
const WORDS = { derivative: "different", differentiate: "different", derive: "different", integral: "integrat", integrate: "integrat", sequence: "sequence", trig: "trigonometr", maximum: "stationary", minimum: "stationary", sin: "sine", cos: "cosine", log: "logarithm", quadratic: "quadratic", probabilitie: "probabilit", probability: "probabilit" };
const wordsOf = (x) => x.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).map((w) => (w.length > 3 ? w.replace(/s$/, "") : w)).map((w) => WORDS[w] || w);
const subHref = (u, t, g) => `#/${u.id}/${t.n}/s${g + 1}`;
function findTopics(us, text) {
  const w = wordsOf(text), out = [], has = (s) => w.every((x) => s.toLowerCase().includes(x));
  for (const u of us) for (const t of u.topics) {
    const top = `${u.id} ${u.name} ${t.name}`;
    if (has(top)) out.push([u, t]);
    else (t.subs || []).forEach((s, g) => has(`${top} ${s[0]}`) && out.push([u, t, g]));
  }
  return out;
}
const finder = (hint) => `<div class="find"><label for="fq">Search by topic or subtopic</label><input id="fq" type="search" autocomplete="off" placeholder="${hint}"><p class="vh" id="fc" role="status"></p></div><div id="fr" hidden></div>`;
function startFinder(us) {
  const rest = $("#rest");
  $("#fq").oninput = () => {
    const x = $("#fq").value.trim(), a = x ? findTopics(us, x) : []; rest.hidden = !!x; $("#fr").hidden = !x; $("#fc").textContent = x ? `${n(a.length, "result")}` : "";
    $("#fr").innerHTML = !x ? "" : a.length ? `<ol class="topics fres">${a.map(([u, t, g]) => `<li><a href="${g == null ? `#/${u.id}/${t.n}` : subHref(u, t, g)}"><b>${u.id}</b><strong>${esc(g == null ? t.name : t.subs[g][0])}${g == null ? "" : `<small>Topic ${t.n}: ${esc(t.name)}</small>`}</strong><span>${n(g == null ? t.qs.length : t.subs[g][1], "question")}</span></a>${g == null ? subLinks(u, t, wordsOf(x)) : ""}</li>`).join("")}</ol>` : `<p class="msg">No topic or subtopic matches “${esc(x)}”. Try one word, for example circle.</p>`;
  };
}
const subLinks = (u, t, w = []) => t.subs ? `<div class="subs">${t.subs.map(([x, c], g) => `<a${w.length && w.every((y) => x.toLowerCase().includes(y)) ? ` class="hit"` : ""} href="${subHref(u, t, g)}">${esc(x)} <i>${c}</i></a>`).join("")}</div>` : "";
function topicPage(u, t, go) {
  document.title = `${t.name} | ${u.id}`;
  const i = u.topics.indexOf(t), prev = u.topics[i - 1], next = u.topics[i + 1], years = t.qs.map((q) => q.s.match(/20\d\d/)[0]).sort();
  questions(t.qs.map((q) => Q[q.id]), `<section class="hero pic"><div class="w"><div>${crumb([["Question bank", "#/bank"], [u.id, "#/" + u.id], [t.name]])}<h1>${u.name} (${u.id}) <small>Topic ${t.n}: ${esc(t.name)}</small></h1><p>${n(t.qs.length, "past paper question")} from ${years[0] === years.at(-1) ? years[0] : `${years[0]} to ${years.at(-1)}`}${t.subs ? `, in ${n(t.subs.length, "subtopic")}. Each subtopic goes from easiest to hardest` : ", in order from easiest to hardest"}.</p></div><img class="art" src="art/${u.id}-${t.n}.webp" alt=""></div></section>`,
    `<div class="next">${prev ? `<a class="btn q" href="#/${u.id}/${prev.n}">Previous: ${esc(prev.name)}</a>` : "<span></span>"}${next ? `<a class="btn" href="#/${u.id}/${next.n}">Next: ${esc(next.name)}</a>` : ""}</div>`, go, false, t.subs && [u, t]);
}
function questions(qs, hero, foot, go, mixed, grouped) {
  const teacher = me.role === "teacher", years = qs.map((q) => q.s.match(/20\d\d/)[0]).sort(), pics = {}, subs = grouped ? grouped[1].subs : [], from = /^s\d+$/.test(go || "") && subs[go.slice(1) - 1] ? go.slice(1) - 1 : "";
  let view = "all", lev = "", sub = from, here = location.hash;
  page(`${hero}
<section class="fil" aria-label="Filters"><div class="w">${subs.length ? `<div class="f fsb"><span id="sl">Subtopic</span><div id="fsb" role="group" aria-labelledby="sl"></div></div>` : ""}<div class="row">
<div class="f"><span id="dl">Difficulty</span><div class="seg" id="lv" role="group" aria-labelledby="dl"></div></div>
<div class="f"><span id="vl">Show</span><div class="seg" id="vw" role="group" aria-labelledby="vl">${[["all", "All"], ["done", "Done"], ["todo", "Not done"], ["saved", teacher ? "Added" : "Saved"]].map(([v, x]) => `<button data-v="${v}" aria-pressed="${v === "all"}">${x}</button>`).join("")}</div></div>
<label class="f">Year<select id="yr"><option value="">All</option>${[...new Set(years)].map((y) => `<option>${y}</option>`).join("")}</select></label>
<details class="go"><summary>Go to question</summary><div id="nums">${qs.map((_, k) => `<button>${k + 1}</button>`).join("")}</div></details></div>
<div class="prog"><span id="pt"></span><span class="bar"><i id="pb"></i></span></div></div></section>
<main class="w"><p class="msg" id="none" role="status">Loading questions…</p><div id="list"></div>${foot}</main>`);
  const img = (k, key) => { const [w, h] = qs[k][key]; return `<div class="dz" data-dz="${key}|${esc(qs[k].id)}"${key === "q" ? " data-w" : ""}><img width="${w}" height="${h}" loading="lazy" src="${pics[key][k]}" alt="${key === "q" ? "Question" : "Mark scheme for question"} ${k + 1}, ${esc(qs[k].s)}"></div>`; };
  const badge = (k) => { const l = level(qs[k]); return teacher ? `<select class="lv lv${l}" aria-label="Difficulty of question ${k + 1}">${LV.map((x, j) => `<option value="${j}"${j === l ? " selected" : ""}>${x}</option>`).join("")}</select>` : `<span class="lv lv${l}">${LV[l]}</span>`; };
  const paint = () => {
    const y = $("#yr").value, c = [0, 0, 0]; let shown = 0;
    const inSub = (q) => sub === "" || q.g === sub, some = qs.filter(inSub);
    some.forEach((q) => c[level(q)]++);
    if (subs.length) $("#fsb").innerHTML = [["All", qs.length], ...subs].map(([x, m], j) => `<button data-g="${j ? j - 1 : ""}" aria-pressed="${sub === (j ? j - 1 : "")}">${esc(x)} <i>${m}</i></button>`).join("");
    $("#lv").innerHTML = ["All", ...LV].map((x, j) => `<button data-l="${j ? j - 1 : ""}" aria-pressed="${lev === (j ? String(j - 1) : "")}"${j && !c[j - 1] ? ` disabled title="No ${x.toLowerCase()} questions here"` : ""}>${x}${j ? ` (${c[j - 1]})` : ""}</button>`).join("");
    qs.forEach((q, k) => {
      const el = $("#q" + (k + 1)), d = !!S.done[q.id], s = teacher ? tray.includes(q.id) : !!S.saved[q.id];
      if (!el) return;
      const on = inSub(q) && (!y || q.s.includes(y)) && (lev === "" || level(q) === +lev) && (view === "all" || (view === "done" ? d : view === "todo" ? !d : s));
      el.hidden = !on; shown += on;
      const [bs, bd] = $$(".mk button", el);
      bs.setAttribute("aria-pressed", s); bs.lastChild.textContent = teacher ? (s ? "Added" : "Add to assignment") : s ? "Saved" : "Save";
      bd.setAttribute("aria-pressed", d); bd.lastChild.textContent = d ? "Done" : "Mark done";
      $("#nums").children[k].className = d ? "d" : "";
    });
    $$("#list .sub").forEach((h) => { h.hidden = !qs.some((q, k) => q.g === +h.dataset.g && !$("#q" + (k + 1)).hidden); });
    const d = doneIn(some); $("#pt").textContent = `${d} of ${some.length} done${sub === "" ? "" : " in this subtopic"}`; $("#pb").style.width = (100 * d) / some.length + "%";
    if (pics.q) { $("#none").hidden = shown > 0; $("#none").textContent = "No questions match these filters."; }
  };
  const tab = async (art, key) => {
    const k = art.dataset.k - 1, pane = $(".pane", art);
    for (const b of $$("[role=tab]", art)) { const on = b.dataset.t === key; b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1; if (on) pane.setAttribute("aria-labelledby", b.id); }
    if (!pics[key]) {
      pane.textContent = "Loading…";
      try { pics[key] = await (pics.wait ||= pictures(qs, "m")); } catch (e) { pics.wait = null; pane.textContent = e.message; return; }
    }
    if ($("[aria-selected=true]", art)?.dataset.t === key) { pane.innerHTML = img(k, key); ink(pane); }
  };
  $("#lv").onclick = (e) => { const b = e.target.closest("button"); if (b) { lev = b.dataset.l; paint(); $(`#lv [data-l="${lev}"]`).focus(); } };
  $("#vw").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; view = b.dataset.v; for (const x of $("#vw").children) x.setAttribute("aria-pressed", x === b); paint(); };
  $("#yr").onchange = paint;
  const pickSub = (g) => { sub = g; if (g !== "" && lev !== "" && !qs.some((q) => q.g === g && level(q) === +lev)) lev = ""; const [u, t] = grouped; history.replaceState(null, "", g === "" ? `#/${u.id}/${t.n}` : subHref(u, t, g)); here = location.hash; paint(); };
  if (subs.length) $("#fsb").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; pickSub(b.dataset.g === "" ? "" : +b.dataset.g); $(`#fsb [data-g="${b.dataset.g}"]`).focus(); };
  $("#nums").onclick = (e) => { const b = e.target.closest("button"), el = b && $("#q" + b.textContent); if (!el) return; if (el.hidden) { if (sub !== "") pickSub(""); $("#yr").value = ""; lev = ""; $("#vw").children[0].click(); } $(".go").open = false; el.scrollIntoView(); };
  $("#list").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; const art = b.closest("article"), q = qs[art.dataset.k - 1]; if (b.matches(".wr")) return openAnswer(b, q); if (b.matches(".add")) { const s = b.closest(".slot"), f = $("math-field", s), empty = boxes(s).find((x) => x !== f && !x.dataset.v); if (f && !f.value.trim()) return f.focus(); if (empty) return openAnswer(empty, q); const x = addBox(s); b.before(x); return openAnswer(x, q); } if (b.dataset.c) return checkPart(b, q, paint); if (b.dataset.t) return tab(art, b.dataset.t); if (teacher && b.dataset.a === "saved") { tray = tray.includes(q.id) ? tray.filter((x) => x !== q.id) : [...tray, q.id]; keepTray(); return paint(); } mark(b.dataset.a, q.id, !S[b.dataset.a][q.id]); paint(); };
  $("#list").onpointerdown = (e) => { if (e.target.closest("[data-c],.add")) e.preventDefault(); }; // keeps the page still while the keyboard is open
  $("#list").addEventListener("answer", (e) => checkPart($("[data-c]", e.target.closest(".slot")), qs[e.target.closest("article").dataset.k - 1], paint));
  $("#list").onkeydown = (e) => { if (e.target.getAttribute("role") !== "tab" || !/^Arrow/.test(e.key)) return; e.preventDefault(); const o = [...e.target.parentNode.children].find((x) => x !== e.target); tab(e.target.closest("article"), o.dataset.t); o.focus(); };
  $("#list").onchange = async (e) => { const s = e.target.closest("select.lv"); if (!s) return; const q = qs[s.closest("article").dataset.k - 1], old = level(q); try { await api("level", { id: q.id, level: +s.value }); S.levels[q.id] = +s.value; } catch (x) { s.value = old; toast(x.message); } s.className = "lv lv" + s.value; paint(); };
  paint();
  pictures(qs, "q").then((p) => {
    if (location.hash !== here || !$("#list")) return;
    pics.q = p;
    $("#list").innerHTML = qs.map((q, k) => `${subs.length && q.g !== qs[k - 1]?.g ? `<h2 class="sub" data-g="${q.g}">${esc(subs[q.g][0])}</h2>` : ""}<article id="q${k + 1}" data-k="${k + 1}"><h2>Question ${k + 1}</h2><div class="card"><div><div class="top"><span class="s">${mixed ? `${q.u.id}, ${esc(q.t.name)}<br>` : ""}${esc(q.s)}</span>${badge(k)}<b>${n(q.m, "mark")}</b></div><div class="pane" role="tabpanel" id="p${k + 1}" aria-labelledby="tq${k + 1}">${img(k, "q")}</div>${slots(q, k)}</div>
<aside><div class="mk"><button class="sv" data-a="saved">${I.save}<span></span></button><button data-a="done">${I.done}<span></span></button></div><div role="tablist" aria-label="Question ${k + 1}"><button role="tab" id="tq${k + 1}" data-t="q" aria-controls="p${k + 1}" aria-selected="true">${I.q}Question</button><button role="tab" id="ta${k + 1}" data-t="a" aria-controls="p${k + 1}" aria-selected="false" tabindex="-1">${I.a}Mark scheme</button></div></aside></div></article>`).join("");
    qs.forEach((q, k) => $$(".slot", $("#q" + (k + 1))).forEach((el) => { const j = +el.dataset.j, a = S.answers[q.id]?.[j], r = S.res[q.id]?.[j]; if (a) fill(el, a); if (r != null) feedback(el, r); }));
    paint(); showTray(); drawButton(peek ? null : me.username, toast); ink($("#list")); sheetButton([...new Set(qs.map((q) => q.u))], file);
    if (sub !== "" && sub === from) $(`.sub[data-g="${sub}"]`).scrollIntoView(); else if (go && $("#q" + go)) $("#q" + go).scrollIntoView();
  }).catch((e) => { if ($("#none") && location.hash === here) $("#none").textContent = e.message; });
}

/* teacher: students */
// first name with a capital, @ and random numbers, such as Nancy@4827: at least 4 numbers, and at least 8 characters in all
const newPw = (name) => { const w = (slug(name)[0] || "student").slice(0, 12), k = Math.max(4, 7 - w.length); return w[0].toUpperCase() + w.slice(1) + "@" + [...crypto.getRandomValues(new Uint32Array(k))].map((x) => x % 10).join(""); };
const slug = (s) => s.normalize("NFD").replace(/[^A-Za-z0-9 ]/g, "").trim().toLowerCase().split(/\s+/).filter(Boolean);
function newUser(name, taken) { const p = slug(name); let base = ((p[0] || "student") + (p.length > 1 ? "." + p.at(-1) : "")).slice(0, 24), u = base.length < 3 ? base + "001" : base, k = 2; while (taken.has(u)) u = base + k++; taken.add(u); return u; }
const unitPick = (on, ex = {}) => `<fieldset class="up"><legend>Units this student can open, in the question bank and in Past papers</legend>${UN.map(([g, us]) => `<div class="ck"><b>${g}</b>${us.map((u) => `<label><input type="checkbox" name="unit" value="${u}"${on.includes(u) ? " checked" : ""}><span>${u}</span></label>`).join("")}</div>`).join("")}</fieldset><fieldset class="xs"><legend>Exam session, for the countdown</legend><div class="row">${UN.flatMap(([, us]) => us).map((u) => `<label class="f" data-x="${u}">${u} exam<select name="x${u}"><option value="">Not chosen yet</option>${openSessions(u, today(), ex[u]).map(([k, [t]]) => `<option value="${k}"${ex[u] === k ? " selected" : ""}>${t}</option>`).join("")}</select></label>`).join("")}</div></fieldset>`;
const sat = (f) => Object.fromEntries(ticked(f).map((u) => [u, $(`[name=x${u}]`, f).value]).filter(([, v]) => v));
const ticked = (f) => { const a = $$("[name=unit]:checked", f).map((x) => x.value); if (!a.length) throw new Error("Please tick at least one unit."); return a; };
const creds = (a) => `<table class="cred"><tr><th>Name</th><th>Username</th><th>Password</th></tr>${a.map((x) => `<tr><td>${esc(x.name)}</td><td class="mono">${esc(x.username)}</td><td class="mono">${esc(x.password)}</td></tr>`).join("")}</table><button class="btn q" id="copy" type="button">Copy the list</button>`;
const bindCopy = (a) => { $("#copy").onclick = async (e) => { try { await navigator.clipboard.writeText(a.map((x) => `${x.name}\nWebsite: ${location.origin + location.pathname}\nUsername: ${x.username}\nPassword: ${x.password}`).join("\n\n")); e.target.textContent = "Copied"; } catch { toast("Copying was blocked. Please select the list and copy it."); } }; };
export const stuTabs = (on) => `<nav class="seg pu" aria-label="Students">${[["students", "Students"], ["students/share", "Share logins"]].map(([k, t]) => `<a href="#/${k}"${k === on ? ' aria-current="page"' : ""}>${t}</a>`).join("")}</nav>`;
async function studentsPage() {
  document.title = "Students | Peter²";
  page(`<section class="hero"><div class="w"><h1>Students</h1><p>Add your students here. Each one gets a username and a password, and the account works only on the first device they sign in on.</p>${stuTabs("students")}</div></section><main class="w"><div id="made"></div><form class="box" id="add"><h2>Add students</h2><label class="f">Names, one student on each line<textarea name="names" required placeholder="Sara Ahmed&#10;Omar Hany"></textarea></label>${unitPick([]).replace("this student", "these students")}<label class="f gi">Group, if you want one<input name="group" list="gl" maxlength="40" placeholder="Sunday class" autocomplete="off"></label><datalist id="gl"></datalist><p class="err" role="alert"></p><button class="btn" type="submit">Create usernames and passwords</button></form><div id="grp"></div><div class="box"><div class="lh"><h2 id="ch">Your students</h2><label class="f gf" id="gf" hidden>Show<select id="gs"></select></label></div><div id="stu"><p class="msg">Loading…</p></div></div></main>`);
  let list = [];
  const load = async () => { list = (await api("students")).students; if (!$("#stu")) return; const gs = groupBox(list, load), was = $("#gs").value; $("#gl").innerHTML = gs.map((g) => `<option value="${esc(g)}">`).join(""); $("#gf").hidden = !gs.length; $("#gs").innerHTML = `<option value="">Everyone</option>${gs.map((g) => `<option${g === was ? " selected" : ""}>${esc(g)}</option>`).join("")}`; $("#gs").onchange = draw; draw(); };
  const draw = () => {
    if (!$("#stu")) return;
    $("#ch").textContent = list.length ? `Your students (${list.length})` : "Your students";
    const g = $("#gs").value;
    $("#stu").innerHTML = list.filter((s) => !g || s.groups.includes(g)).map((s) => `<div class="stu${s.active ? "" : " off"}" data-u="${esc(s.username)}"><div><strong>${esc(s.name)}</strong><span class="mono">${esc(s.username)}</span></div><div><span>${s.active ? (s.seen ? "Last seen " + new Date(s.seen).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "Has not signed in yet") : "Paused"}<br>${s.units.length ? "Done: " + s.units.map((u) => `${u} ${s.done[u] || 0}/${D.units.find((x) => x.id === u).topics.reduce((a, t) => a + t.qs.length, 0)}`).join(", ") : "No units open"}<br>${examLine(s)}${s.groups.length ? `<br>Group: ${esc(s.groups.join(", "))}` : ""}</span></div><div class="do"><a class="btn" href="#/progress/${encodeURIComponent(s.username)}">Progress</a><a class="btn q" href="#/log/${encodeURIComponent(s.username)}">Answers</a><a class="btn q" href="#/students/share/${encodeURIComponent(s.username)}">Share login</a><button class="btn q" data-d="edit">Edit</button><button class="btn q" data-d="pw">New password</button>${s.device ? `<button class="btn q" data-d="device">Reset device</button>` : ""}<button class="btn q" data-d="pause">${s.active ? "Pause" : "Resume"}</button></div></div>`).join("") || `<p class="msg">No students yet.</p>`;
  };
  const show = (title, a) => { $("#made").innerHTML = `<div class="box" role="status"><h2>${title}</h2><p>Send each student their login. You can also find it later under Share logins.</p>${creds(a)}<a class="btn" id="tosh" href="#/students/share${a.length === 1 ? "/" + encodeURIComponent(a[0].username) : ""}">Share with ${a.length === 1 ? esc(a[0].name.split(" ")[0]) : "each student"}</a></div>`; bindCopy(a); $("#made").scrollIntoView({ block: "center" }); };
  onSubmit($("#add"), async (d, f) => {
    const names = d.names.split("\n").map((x) => x.trim()).filter(Boolean);
    if (!names.length) throw new Error("Please write at least one name.");
    if (names.length > 60) throw new Error("Please add at most 60 students at a time.");
    const us = ticked(f), exams = sat(f), taken = new Set([me.username, ...list.map((s) => s.username)]), a = names.map((name) => ({ name, username: newUser(name, taken), password: newPw(name), units: us, exams, group: d.group }));
    const { added } = await api("students", { list: a }); added.forEach((x, i) => (a[i].username = x.username)); f.reset(); show(a.length === 1 ? "Student added" : `${a.length} students added`, a); await load();
  });
  $("#stu").onclick = async (e) => {
    const b = e.target.closest("[data-d]"); if (!b) return;
    const row = b.closest(".stu"), s = list.find((x) => x.username === row.dataset.u), url = "students/" + encodeURIComponent(s.username);
    try {
      if (b.dataset.d === "pw") { const password = newPw(s.name); b.disabled = true; await api(url, { password }); show("New password", [{ ...s, password }]); }
      if (b.dataset.d === "device") {
        if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = "Let them use a new device?"; return; }
        b.disabled = true; await api(url, { device: "reset" }); await load(); toast(`${s.name} can now sign in on a new device. The old one stops working.`); return;
      }
      if (b.dataset.d === "pause") { b.disabled = true; await api(url, { active: !s.active }); await load(); return; }
      if (b.dataset.d === "edit") {
        if ($("form", row)) return $("form", row).remove();
        row.insertAdjacentHTML("beforeend", `<form><label class="f">Name<input name="name" required value="${esc(s.name)}"></label>${unitPick(s.units, s.exams)}<p class="err" role="alert"></p><div class="row"><button class="btn" type="submit">Save</button><button class="btn x" type="button">Remove student</button></div></form>`);
        const f = $("form", row), x = $(".x", f);
        onSubmit(f, async (d) => { await api(url, { name: d.name, units: ticked(f), exams: sat(f) }); await load(); });
        x.onclick = async () => { if (!x.dataset.sure) { x.dataset.sure = 1; x.textContent = "Remove for good, with all progress?"; return; } x.disabled = true; try { await api(url, {}, "DELETE"); await load(); } catch (y) { setErr(f, y.message); x.disabled = false; } };
      }
    } catch (x) { toast(x.message); }
    b.disabled = false;
  };
  load().catch((e) => { if ($("#stu")) $("#stu").innerHTML = `<p class="msg">${esc(e.message)}</p>`; });
}
function accountPage() {
  document.title = "Account | Peter²";
  page(`<section class="hero"><div class="w"><h1>Account</h1></div></section><main class="w"><div class="box" style="max-width:520px"><h2>${esc(me.name)}</h2><p>${me.role === "teacher" ? "You sign in with the same email and password as in the practice hub. Change the password on the practice hub's teacher page." : `Your username is <b>${esc(me.username)}</b>. If you need a new password, ask your teacher.`}</p><button class="btn q" id="out2">Sign out</button></div><div class="box" style="max-width:520px"><h2>Install the app</h2>${installHelp()}</div></main>`);
  $("#out2").onclick = signOut;
}

/* answers: a maths box with its own on-screen keyboard (MathLive, kept on this site) */
let ML;
const mathlive = () => (ML ||= import("./lib/mathlive.min.mjs").then((m) => {
  m.MathfieldElement.fontsDirectory = new URL("lib/fonts", document.baseURI).href; m.MathfieldElement.soundsDirectory = null;
  const k = window.mathVirtualKeyboard, ends = ["[left]", "[right]", "[backspace]", "[hide-keyboard]"];
  const big = (latex, label) => ({ latex: label || latex, insert: latex });
  k.layouts = [
    { label: "123", tooltip: "Numbers", rows: [["x", "y", "(", ")", "7", "8", "9", "\\div", big("\\frac{#@}{#0}", "\\frac{a}{b}")], ["n", "=", "<", ">", "4", "5", "6", "\\times", big("\\sqrt{#0}", "\\sqrt{x}")], ["\\pi", "\\ne", "\\le", "\\ge", "1", "2", "3", "-", big("#@^{#0}", "x^n")], [...ends.slice(0, 2), ",", "\\pm", "0", ".", "+", ...ends.slice(2)]] },
    { label: "f(x)", tooltip: "Functions and symbols", rows: [[big("#@^{2}", "x^2"), big("#@_{#0}", "x_n"), big("\\sqrt[#0]{#0}", "\\sqrt[n]{x}"), big("e^{#0}", "e^x"), "\\ln", big("\\log_{#0}", "\\log_a"), big("\\left|#0\\right|", "|x|"), "\\infty"], ["\\sin", "\\cos", "\\tan", "\\theta", "\\alpha", "\\mu", "\\sigma", big("#@^{\\circ}", "x^{\\circ}")], [big("\\frac{dy}{dx}"), "\\int", big("\\overrightarrow{#0}", "\\overrightarrow{AB}"), big("\\begin{pmatrix}#0\\\\#0\\end{pmatrix}", "\\binom{x}{y}"), "\\cup", "\\cap", "\\in", "\\varnothing"], ["\\Rightarrow", "\\approx", "\\%", ":", ...ends]] },
    "alphabetic"];
  k.addEventListener("geometrychange", () => { const h = k.boundingRect.height; document.body.style.paddingBottom = h ? h + 20 + "px" : ""; const f = h && document.activeElement?.closest?.("math-field"); if (f) { const b = f.getBoundingClientRect(), over = b.bottom + 70 - (innerHeight - h); if (over > 0) scrollBy(0, over); } });
  return m;
}).catch((e) => { ML = null; throw e; }));
const more = (key) => { // the button's name when the key has several answers, or nothing
  let a; try { a = key ? parseKey(key).alts.find((x) => x.length > 1) : null; } catch { a = null; } if (!a) return "";
  const names = a.map((x) => (x.ops.length === 1 && x.ops[0] === "=" ? JSON.stringify(x.sides[0].n) : "")); return names.every(Boolean) && new Set(names).size === names.length ? "Add value" : "Add solution";
};
const box = (j, label) => `<button type="button" class="wr" data-j="${j}" aria-label="${label}"><span class="ph">Write your answer</span></button>`;
const slots = (q, k) => !q.k?.some(Boolean) ? "" : `<form class="ans" autocomplete="off"><span class="t">Your answer</span><div>${q.p.map((l, j) => { if (!q.k[j]) return ""; const add = more(q.k?.[j]); return `<div class="slot" data-j="${j}">${l ? `<b>${esc(l)}</b>` : ""}<div class="wrs">${box(j, `Write your answer to question ${k + 1}${l ? " part " + esc(l) : ""}`)}${add ? `<button type="button" class="add">+ ${add}</button>` : ""}</div><button type="button" class="btn ck1" data-c="1">Check</button><div class="fb" role="status"></div></div>`; }).join("")}</div></form>`;
const boxes = (slot) => $$(".wr,math-field", slot);
function addBox(slot) { const f = boxes(slot)[0], t = document.createElement("div"); t.innerHTML = box(f.dataset.j, esc(f.getAttribute("aria-label"))); return t.firstChild; }
function fill(slot, latex) { // one box for each solution
  const parts = $(".add", slot) ? latex.split(/(?<!\\);/).map((x) => x.trim()).filter(Boolean) : [latex];
  parts.forEach((v, i) => { let b = boxes(slot)[i]; if (!b) { b = addBox(slot); $(".add", slot).before(b); } b.dataset.v = v; showAnswer(b, v); });
}
const SAY = { 0: ["no", "Wrong.", "Try again, or look at the mark scheme."], 1: ["yes", "Right!", ""], 2: ["half", "Almost.", "The value is right, but not in the form the question asks for."], 3: ["yes", "Right.", "You marked this yourself."], 4: ["no", "Wrong.", "You marked this yourself."] };
const MARK = { yes: "✓", no: "✗", half: "!" };
function feedback(slot, r, msg) { const f = $(".fb", slot); if (r == null) { f.className = "fb" + (msg ? " say" : ""); f.textContent = msg || ""; return; } const [c, head, rest] = r === 0 && /right so far/.test(msg) ? ["half", "Almost.", ""] : SAY[r]; f.className = "fb " + c; f.innerHTML = `<i aria-hidden="true">${MARK[c]}</i><span><strong>${head}</strong> ${esc(msg || rest)}</span>`; }
// small paper pieces that fly out of a right answer; a finished question gets more of them
const calm = matchMedia("(prefers-reduced-motion:reduce)");
function confetti(el, count) {
  if (calm.matches || !el.animate) return;
  const r = el.getBoundingClientRect(), x = r.left + Math.min(r.width / 2, 160), y = Math.min(Math.max(r.top + 20, 60), innerHeight - 60), box = document.createElement("div");
  box.className = "cf"; box.setAttribute("aria-hidden", "true"); document.body.append(box);
  const all = Array.from({ length: count }, (_, i) => {
    const p = document.createElement("i"), a = -Math.PI * (0.1 + 0.8 * Math.random()), f = 90 + Math.random() * (count > 40 ? 260 : 130), dx = Math.cos(a) * f, dy = Math.sin(a) * f, t = Math.random() * 720 - 360;
    p.style.cssText = `left:${x}px;top:${y}px;background:${["#1549b0", "#ffc63d", "#1b7a4b", "#e5533d", "#7fa6ee"][i % 5]};${i % 3 ? "" : "border-radius:50%"}`; box.append(p);
    return p.animate([{ transform: "none", opacity: 1 }, { transform: `translate(${dx}px,${dy}px) rotate(${t}deg)`, opacity: 1, offset: 0.4, easing: "ease-in" }, { transform: `translate(${dx * 1.3}px,${dy + 300}px) rotate(${t * 2}deg)`, opacity: 0 }], { duration: 1300 + Math.random() * 700, easing: "cubic-bezier(.1,.8,.3,1)", fill: "both" }).finished;
  });
  Promise.allSettled(all).then(() => box.remove());
}
function checkPart(b, q, paint) {
  const slot = b.closest(".slot"), j = +slot.dataset.j, field = $("math-field", slot);
  if (field) { field.commit?.(); field.dispatchEvent(new Event("input")); }
  const a = S.answers[q.id]?.[j] || "", key = q.k?.[j]; let out;
  if (!key) return;
  if (!a) return feedback(slot, null, "Write your answer first.");
  else { try { out = check(key, a); } catch (e) { console.error(e); out = { r: null, msg: "We could not check that. Please compare it with the mark scheme." }; } }
  feedback(slot, out.r, out.msg); if (out.r == null) return;
  const was = !!S.done[q.id]; const say = $(".fb", slot); void say.offsetWidth; say.classList.add("now"); // plays again on every press
  if (field && out.r === 1) field.blur(); // otherwise it stays open, ready for another try
  const res = (S.res[q.id] ||= []), same = res[j] === out.r; res[j] = out.r;
  if (!same) { const e = { i: q.id, p: j, a, r: out.r, t: Date.now(), n: rid() }; dirty.log.push(e); past?.push(e); } // pressing Check twice on the same answer counts once
  if (!S.done[q.id] && q.p.every((_, x) => !q.k?.[x] || [1, 3, 4].includes(res[x]))) mark("done", q.id, true);
  if (out.r === 1 || out.r === 3) confetti(say, !was && S.done[q.id] ? 70 : 24);
  clearTimeout(flushTimer); flushTimer = setTimeout(flush, 700); paint(); newBadges();
}
async function showAnswer(b, latex) {
  if (!latex) { b.innerHTML = `<span class="ph">Write your answer</span>`; return; }
  try { await mathlive(); const x = document.createElement("math-span"); x.textContent = latex; b.replaceChildren(x); x.render?.(); } catch { b.textContent = latex; }
}
async function openAnswer(b, q) {
  if (b.dataset.busy) return; b.dataset.busy = 1;
  let m; try { m = await mathlive(); } catch { delete b.dataset.busy; return toast("The maths keyboard did not load. Please try again."); }
  delete b.dataset.busy; if (!b.isConnected) return;
  const j = +b.dataset.j, f = new m.MathfieldElement(), k = window.mathVirtualKeyboard;
  f.mathVirtualKeyboardPolicy = "manual"; f.smartFence = true;
  f.setAttribute("aria-label", b.getAttribute("aria-label"));
  f.dataset.j = j; b.replaceWith(f); f.menuItems = []; f.value = b.dataset.v || "";
  const store = () => { b.dataset.v = f.value.trim(); const mine = boxes(f.closest(".slot")).map((x) => (x === f ? b : x).dataset.v?.trim()).filter(Boolean).join(" ; ").slice(0, 500), a = q.p.map((_, i) => (i === j ? mine : S.answers[q.id]?.[i] || "")); if (a.join("|") !== q.p.map((_, i) => S.answers[q.id]?.[i] || "").join("|")) { mark("answers", q.id, a.some(Boolean) && a); if (S.res[q.id]?.[j] != null) S.res[q.id][j] = null; feedback(f.closest(".slot"), null); } };
  f.addEventListener("input", store);
  f.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); store(); f.dispatchEvent(new CustomEvent("answer", { bubbles: true })); } }, { capture: true });
  f.addEventListener("focusin", () => k.show({ animate: false }));
  f.addEventListener("focusout", () => setTimeout(() => {
    if (!f.isConnected || document.activeElement === f) return;
    store(); f.replaceWith(b); if (!b.dataset.v && boxes(b.closest(".slot")).indexOf(b) > 0) b.remove(); else showAnswer(b, b.dataset.v); if (document.activeElement?.localName !== "math-field") k.hide();
  }, 80));
  f.focus();
}

/* assignments */
const keepTray = () => { try { localStorage.setItem("qb_tray", JSON.stringify(tray)); } catch {} showTray(); };
function showTray() { $("#tray")?.remove(); if (me?.role !== "teacher" || !tray.length || !$("#list,#cl")) return; app.insertAdjacentHTML("beforeend", `<div id="tray" role="status"><b>${n(tray.length, "question")} added</b><button class="btn q">Clear</button><a class="btn" href="#/assignments/new">Create assignment</a><a class="btn" href="#/worksheet">Make worksheet</a></div>`); $("#tray button").onclick = () => { tray = []; keepTray(); $$("#cl [data-q]").forEach((b) => { b.setAttribute("aria-pressed", false); b.textContent = "Add"; }); $$("[data-a=saved]").forEach((b) => { b.setAttribute("aria-pressed", false); b.lastChild.textContent = "Add to assignment"; }); }; }
const fail = (sel) => (e) => { if ($(sel)) $(sel).innerHTML = `<p class="msg">${esc(e.message)}</p>`; };
const gone = (h) => location.hash !== h;
async function assignList() {
  document.title = "Assignments | Peter²"; const h = location.hash;
  page(`<section class="hero"><div class="w"><h1>Assignments</h1><p>Give your students questions to do, with a due date, and see how they did.</p></div></section><main class="w"><p class="act"><a class="btn" href="#/assignments/new">New assignment</a></p><div id="al"><p class="msg">Loading…</p></div></main>`);
  try { const { assignments: a } = await api("assignments"); if (gone(h)) return;
    $("#al").innerHTML = a.length ? `<div class="asl">${a.map((x) => `<a class="as" href="#/a/${x.id}"><strong>${esc(x.title)}</strong><span>Due ${day(x.due)}</span><span>${n(x.qs.length, "question")}</span><span class="p">${bar(x.finished, x.to.length)}${x.finished} of ${n(x.to.length, "student")} finished</span></a>`).join("")}</div>` : `<p class="msg">No assignments yet.</p>`;
  } catch (e) { fail("#al")(e); }
}
// choosing questions, for an assignment or a worksheet: get and set hold the list of question ids
const PICK = `<h2 id="qh"></h2><div id="ql"></div><fieldset class="quick"><legend>Add questions from a topic</legend><div class="row"><label class="f">Unit<select id="au"></select></label><label class="f">Topic<select id="at"></select></label><label class="f" id="asf">Subtopic<select id="as"></select></label><label class="f">Difficulty<select id="ad"><option value="">Any</option>${LV.map((x, i) => `<option value="${i}">${x}</option>`).join("")}</select></label><label class="f">How many<input id="an" type="number" min="1" max="50" value="5"></label><button class="btn q" type="button" id="ab">Add</button></div></fieldset><p class="note">These are picked at random. To choose each question yourself, open its topic and press Add to assignment.</p>`;
function picker(get, set) {
  $("#au").innerHTML = D.units.map((u) => `<option>${u.id}</option>`).join("");
  const subs = () => { const s = D.units.find((u) => u.id === $("#au").value).topics.find((t) => t.n === +$("#at").value).subs; $("#asf").hidden = !s; $("#as").innerHTML = `<option value="">Any</option>${(s || []).map((x, g) => `<option value="${g}">${esc(x[0])}</option>`).join("")}`; };
  $("#at").onchange = subs;
  const topics = () => { $("#at").innerHTML = D.units.find((u) => u.id === $("#au").value).topics.map((t) => `<option value="${t.n}">${t.n}. ${esc(t.name)}</option>`).join(""); subs(); };
  const show = () => { const qs = get();
    $("#qh").textContent = `Questions (${qs.length})`;
    $("#ql").innerHTML = qs.length ? `<ol class="pick">${qs.map((x) => { const q = Q[x]; return `<li><a href="${href(q)}" target="_blank" rel="noopener">${q.u.id}, ${esc(q.t.name)}, question ${q.n}</a><span>${esc(q.s)}</span><span class="lv lv${level(q)}">${LV[level(q)]}</span><span>${n(q.m, "mark")}</span><button type="button" class="btn q" data-r="${esc(x)}" aria-label="Remove question ${q.n}, ${esc(q.t.name)}">Remove</button></li>`; }).join("")}</ol>` : `<p class="note">No questions yet.</p>`;
  };
  const put = (a) => { set(a); show(); };
  $("#au").onchange = topics; topics(); show();
  $("#ql").onclick = (e) => { const b = e.target.closest("[data-r]"); if (b) put(get().filter((x) => x !== b.dataset.r)); };
  $("#ab").onclick = () => {
    const t = D.units.find((u) => u.id === $("#au").value).topics.find((x) => x.n === +$("#at").value), l = $("#ad").value, g = $("#as").value, free = t.qs.filter((q) => !get().includes(q.id) && (g === "" || q.g === +g) && (l === "" || level(q) === +l)), want = Math.max(1, +$("#an").value || 1);
    if (!free.length) return toast(`There are no more questions like that in this ${g === "" ? "topic" : "subtopic"}.`);
    const got = new Set(); while (got.size < Math.min(want, free.length)) got.add(free[Math.floor(Math.random() * free.length)]);
    put([...get(), ...[...got].sort((a, b) => a.n - b.n).map((q) => q.id)].slice(0, 100));
    if (free.length < want) toast(`Only ${n(free.length, "question")} left like that, so ${free.length === 1 ? "it was" : "they were"} added.`);
  };
}
async function assignForm(id) {
  document.title = "Assignment | Peter²"; const h = location.hash;
  page(`<section class="hero"><div class="w">${crumb([["Assignments", "#/assignments"], [id ? "Edit" : "New"]])}<h1>${id ? "Edit assignment" : "New assignment"}</h1></div></section><main class="w" id="am"><p class="msg">Loading…</p></main>`);
  let list, old, qs, to;
  try { [list, old] = await Promise.all([api("students").then((x) => x.students), id ? api("assignments/" + id).then((x) => x.assignment) : null]); } catch (e) { return fail("#am")(e); }
  if (gone(h)) return;
  qs = (old ? old.qs : tray).filter((x) => Q[x]); to = new Set(old ? old.to : []);
  const wk = new Date(Date.now() + 7 * 864e5), due = old?.due || new Date(wk - wk.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  $("#am").innerHTML = `<form id="af"><div class="box two"><label class="f">Title<input name="title" required maxlength="100" value="${esc(old?.title || "")}" placeholder="Homework 1"></label><label class="f">Due date<input name="due" type="date" required value="${due}"></label></div>
<div class="box">${PICK}</div>
<div class="box"><h2>Students</h2><div id="sl"></div></div><p class="err" role="alert"></p><div class="row"><button class="btn" type="submit">${id ? "Save changes" : "Give this assignment"}</button>${id ? `<button class="btn x" type="button" id="ax">Delete assignment</button>` : ""}</div></form>`;
  const draw = () => {
    if (!id) { tray = qs; keepTray(); }
    const need = [...new Set(qs.map((x) => Q[x].u.id))], can = (s) => need.every((u) => s.units.includes(u));
    list.forEach((s) => can(s) || to.delete(s.username));
    const ok = list.filter(can);
    const gs = [...new Set(list.flatMap((s) => s.groups))].sort(), inG = (g) => ok.filter((s) => s.groups.includes(g));
    $("#sl").innerHTML = !list.length ? `<p class="note">Add your students first, on the <a href="#/students">Students</a> page.</p>` : !ok.length ? `<p class="note">No student takes all of these units: ${need.join(", ")}.</p>` : (gs.some((g) => inG(g).length) ? `<fieldset><legend><b>Groups</b></legend><div class="ck">${gs.filter((g) => inG(g).length).map((g) => { const a = inG(g), all = list.filter((s) => s.groups.includes(g)).length; return `<label><input type="checkbox" data-g="${esc(g)}"${a.every((s) => to.has(s.username)) ? " checked" : ""}>${esc(g)} <small>(${a.length === all ? n(all, "student") : `${a.length} of ${all} take ${need.length > 1 ? "these units" : "this unit"}`})</small></label>`; }).join("")}</div></fieldset>` : "") + [...new Set(ok.map((s) => s.units.join(", ")))].map((v) => { const g = ok.filter((s) => s.units.join(", ") === v); return g.length ? `<fieldset><legend><b>${v}</b></legend><div class="ck"><label><input type="checkbox" data-all="${v}"${g.every((s) => to.has(s.username)) ? " checked" : ""}>Everyone</label>${g.map((s) => `<label><input type="checkbox" data-s="${esc(s.username)}"${to.has(s.username) ? " checked" : ""}>${esc(s.name)}</label>`).join("")}</div></fieldset>` : ""; }).join("");
  };
  picker(() => qs, (x) => { qs = x; draw(); }); draw();
  $("#sl").onchange = (e) => { const c = e.target; if (c.dataset.g) list.filter((s) => s.groups.includes(c.dataset.g)).forEach((s) => (c.checked ? to.add(s.username) : to.delete(s.username))); else if (c.dataset.all) list.filter((s) => s.units.join(", ") === c.dataset.all).forEach((s) => (c.checked ? to.add(s.username) : to.delete(s.username))); else c.checked ? to.add(c.dataset.s) : to.delete(c.dataset.s); draw(); };
  onSubmit($("#af"), async (d) => { const { assignment: a } = await api("assignments" + (id ? "/" + id : ""), { title: d.title, due: d.due, qs, to: [...to] }); if (!id) { tray = []; keepTray(); } location.hash = "#/a/" + a.id; });
  if (id) $("#ax").onclick = async (e) => { const x = e.target; if (!x.dataset.sure) { x.dataset.sure = 1; x.textContent = "Delete for good?"; return; } try { await api("assignments/" + id, {}, "DELETE"); location.hash = "#/assignments"; } catch (y) { toast(y.message); } };
}
async function assignDo(id) {
  const h = location.hash; page(`<p class="msg" id="aw">Loading…</p>`);
  try { const { assignment: a } = await api("assignments/" + id); if (gone(h)) return;
    document.title = `${a.title} | Peter²`;
    questions(a.qs.map((x) => Q[x]).filter(Boolean), `<section class="hero"><div class="w">${crumb([["Assignments", "#/assignments"], [a.title]])}<h1>${esc(a.title)} <small>Due ${day(a.due)}</small></h1><p>Write each answer and press Check. A question counts as done when all its answers are right. For proofs, sketches and explanations, press Mark done when you finish.</p></div></section>`, "", null, true);
  } catch (e) { fail("#aw")(e); }
}
// How one question went, from the list of tries
function outcome(q, log, done) {
  const parts = q.p.map((_, j) => j).filter((j) => q.k?.[j]).map((j) => log.filter((x) => x.p === j)), tries = parts.flat(); if (!tries.length) return done ? ["done", "Done, not checked", "•"] : ["none", "Not started", ""];
  const good = parts.every((p) => [1, 3].includes(p.at(-1)?.r)), first = parts.every((p) => [1, 3].includes(p[0]?.r));
  return good ? (first ? ["yes", "Right first time", "✓"] : ["later", "Right after more than one try", "✓"]) : parts.some((p) => p.length && ![1, 3].includes(p.at(-1).r)) ? ["no", "Not right yet", "✗"] : ["part", "Started", "…"];
}
async function assignResults(id) {
  const h = location.hash; page(`<section class="hero"><div class="w">${crumb([["Assignments", "#/assignments"], ["Results"]])}<h1 id="rt">Results</h1><p id="rp"></p></div></section><main class="w" id="rm"><p class="msg">Loading…</p></main>`);
  try { const { assignment: a, students } = await api("assignments/" + id); if (gone(h)) return;
    document.title = `${a.title} | Peter²`; $("#rt").textContent = a.title; $("#rp").textContent = `Due ${day(a.due)}. ${n(a.qs.length, "question")}, ${n(students.length, "student")}.`;
    const qs = a.qs.map((x) => Q[x]).filter(Boolean), wrong = qs.map(() => 0);
    const rows = students.map((s) => { let d = 0, last = 0; const cells = qs.map((q, i) => { const o = outcome(q, s.log.filter((x) => x.i === q.id), s.done[q.id]); if (s.done[q.id]) { d++; last = Math.max(last, s.done[q.id]); } if (o[0] === "no" || o[0] === "later") wrong[i]++; return `<td class="o ${o[0]}" title="${o[1]}"><span aria-hidden="true">${o[2]}</span><span class="sr">${o[1]}</span></td>`; }).join("");
      const end = new Date(a.due + "T23:59:59").getTime(), all = d === qs.length;
      return `<tr><th scope="row"><a href="#/log/${encodeURIComponent(s.username)}">${esc(s.name)}</a></th><td>${all ? (last > end ? "Finished late" : "Finished") : `${d} of ${qs.length} done`}</td>${cells}</tr>`; });
    $("#rm").innerHTML = `<p class="act"><a class="btn q" href="#/assignments/edit/${a.id}">Edit</a></p><div class="box tb"><table class="res"><thead><tr><th scope="col">Student</th><th scope="col">Progress</th>${qs.map((q, i) => `<th scope="col"><a href="${href(q)}" title="${q.u.id}, ${esc(q.t.name)}, question ${q.n}">${i + 1}</a></th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody><tfoot><tr><th scope="row">Students with a mistake</th><td></td>${wrong.map((x) => `<td>${x || ""}</td>`).join("")}</tr></tfoot></table></div><p class="key"><span class="o yes">✓</span> Right first time <span class="o later">✓</span> Right after more than one try <span class="o no">✗</span> Not right yet <span class="o part">…</span> Started <span class="o done">•</span> Done, not checked</p><p class="note">Press a student’s name to see what they wrote, or a number to open the question.</p>`;
  } catch (e) { fail("#rm")(e); }
}

/* the log of answers and mistakes */
async function logPage(name) {
  document.title = "Answers | Peter²"; const h = location.hash, own = name === null;
  page(`<section class="hero"><div class="w">${own ? "" : crumb([["Students", "#/students"], ["Answers"]])}<h1 id="ln">${own ? "My answers" : "Answers"}</h1><p id="lp">Every answer checked on the site, with the mistakes.</p>${sub(name, "log")}</div></section><main class="w" id="lm"><p class="msg">Loading…</p></main>`);
  try {
    if (own) await flush();
    const r = await api(own ? "log" : `students/${encodeURIComponent(name)}/log`); if (gone(h)) return;
    if (!own) $("#ln").textContent = r.student.name;
    const by = new Map(); for (const x of r.log) if (Q[x.i]) (by.get(x.i) || by.set(x.i, []).get(x.i)).push(x);
    const all = [...by].map(([id, log]) => ({ q: Q[id], log, o: outcome(Q[id], log)[0], slip: log.some((x) => ![1, 3].includes(x.r)), t: log.at(-1).t })).sort((a, b) => b.t - a.t);
    if (!all.length) { $("#lm").innerHTML = `<p class="msg">No answers have been checked yet.</p>`; return; }
    const top = new Map(); for (const x of all) { const k = x.q.t, c = top.get(k) || top.set(k, { q: x.q, n: 0, slip: 0, no: 0 }).get(k); c.n++; c.slip += x.slip; c.no += x.o === "no"; }
    const weak = [...top.values()].filter((x) => x.slip).sort((a, b) => b.no - a.no || b.slip - a.slip || b.slip / b.n - a.slip / a.n), cnt = (f) => all.filter(f).length;
    $("#lm").innerHTML = `<dl class="stat"><div><dt>Questions tried</dt><dd>${all.length}</dd></div><div><dt>Right first time</dt><dd>${cnt((x) => x.o === "yes")}</dd></div><div><dt>Right after a mistake</dt><dd>${cnt((x) => x.o === "later")}</dd></div><div><dt>Not right yet</dt><dd>${cnt((x) => x.o === "no")}</dd></div></dl>
${weak.length ? `<div class="box tb"><h2>Mistakes by topic</h2><table class="res w2"><thead><tr><th scope="col">Topic</th><th scope="col">Tried</th><th scope="col">With a mistake</th><th scope="col">Not right yet</th></tr></thead><tbody>${weak.map((x) => `<tr><th scope="row"><a href="#/${x.q.u.id}/${x.q.t.n}">${x.q.u.id}, ${esc(x.q.t.name)}</a></th><td>${x.n}</td><td>${x.slip}</td><td>${x.no}</td></tr>`).join("")}</tbody></table></div>` : ""}
<div class="lh"><h2>Answers</h2><div class="seg" role="group" aria-label="Show">${[["all", "All"], ["slip", "Mistakes"], ["no", "Not right yet"]].map(([v, t]) => `<button data-v="${v}" aria-pressed="${v === "all"}">${t}</button>`).join("")}</div></div><div id="lg"></div>`;
    let view = "all", max = 40;
    const W = { 0: ["no", "Not right"], 1: ["yes", "Right"], 2: ["half", "Right value, wrong form"], 3: ["yes", own ? "You marked it right" : "Student marked it right"], 4: ["no", own ? "You marked it wrong" : "Student marked it wrong"] };
    const draw = () => {
      const f = all.filter((x) => view === "all" || (view === "slip" ? x.slip : x.o === "no"));
      $("#lg").innerHTML = f.slice(0, max).map((x) => `<section class="lq"><h3><a href="${href(x.q)}">${x.q.u.id}, ${esc(x.q.t.name)}, question ${x.q.n}</a><span>${esc(x.q.s)}</span></h3><ul>${x.log.map((y) => `<li>${x.q.p[y.p] ? `<b>${esc(x.q.p[y.p])}</b>` : ""}<span class="wa" data-l="${esc(y.a)}">${y.a ? "" : "No typed answer"}</span><span class="tag ${W[y.r][0]}">${W[y.r][1]}</span><time>${when(y.t)}</time></li>`).join("")}</ul></section>`).join("") + (f.length > max ? `<button class="btn q" id="more">Show more</button>` : "") || `<p class="msg">Nothing here.</p>`;
      $$(".wa[data-l]").forEach((el) => el.dataset.l && showAnswer(el, el.dataset.l)); if ($("#more")) $("#more").onclick = () => { max += 40; draw(); };
    };
    $(".lh .seg").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; view = b.dataset.v; max = 40; for (const x of b.parentNode.children) x.setAttribute("aria-pressed", x === b); draw(); };
    draw();
  } catch (e) { fail("#lm")(e); }
}

/* the student's own record: streak, badges, mistakes and progress by topic */
let past = null, pastAt = 0, had = null; // past: every checked answer, kept up to date while the student works
let getting = null;
async function myLog(fresh) {
  if (past && !fresh && Date.now() - pastAt < 6e5) return past;
  return (getting ||= (async () => { await flush(); const u = me.username, l = (await api("log")).log; if (me?.username !== u) return []; past = l; pastAt = Date.now(); had = new Set(myBadges().filter((b) => b.got).map((b) => b.id)); return past; })().finally(() => (getting = null)));
}
const tried = (log, done = {}) => { const by = new Map(); for (const x of log) if (Q[x.i]) (by.get(x.i) || by.set(x.i, []).get(x.i)).push(x); return [...by].map(([id, l]) => ({ q: Q[id], log: l, o: outcome(Q[id], l, done[id])[0], t: l.at(-1).t })); };
const wrongOnes = (log) => tried(log).filter((x) => x.o === "no" && me.units.includes(x.q.u.id)).sort((a, b) => b.t - a.t);
const topicsOf = (us) => D.units.filter((u) => us.includes(u.id)).flatMap((u) => u.topics.map((t) => ({ u: u.id, n: t.n, name: t.name, qs: t.qs })));
const allBadges = (log, done, us) => badges(tried(log), log, streak(log, done), topicsOf(us), done);
const myBadges = () => allBadges(past, S.done, me.units);
const BI = {
  star: '<path d="m24 9 4.600 9.400 10.400 1.500-7.500 7.300 1.800 10.300L24 32.600l-9.300 4.900 1.800-10.300L9 19.900l10.400-1.500z"/>', fire: '<path d="M25 7c1 7 10 11 10 20a11 11 0 0 1-22 0c0-5 3-8 5-11 1 3 2 4 4 5 1-5 0-9 3-14z"/>',
  bolt: '<path d="M27 7 12 27h9l-2 14 17-21H26z"/>', cup: '<path d="M15 10h18v3h6c0 8-3 11-8 12-1.500 2.500-3 3.500-5 4v5h6v4H16v-4h6v-5c-2-.5-3.500-1.500-5-4-5-1-8-4-8-12h6z"/>',
};
const medal = (k) => `<svg viewBox="0 0 48 48" aria-hidden="true" class="md ${k}"><circle cx="24" cy="24" r="23"/><g>${BI[k]}</g></svg>`;
function newBadges() { // shown as soon as it is earned
  if (me.role === "teacher" || !past || !had) return;
  const got = myBadges().filter((b) => b.got && !had.has(b.id)); if (!got.length) return; got.forEach((b) => had.add(b.id));
  $("#won")?.remove(); const b = got[0];
  document.body.insertAdjacentHTML("beforeend", `<div id="won" role="status">${medal(b.kind)}<div><span>New badge${got.length > 1 ? `, and ${got.length - 1} more` : ""}</span><strong>${esc(b.name)}</strong><span>${esc(b.text)}</span></div><button class="btn q" type="button">Close</button></div>`);
  const w = $("#won"); $("button", w).onclick = () => w.remove(); setTimeout(() => w.remove(), 9000); confetti(w, 50);
}
const streakText = (s) => s.n ? (s.today ? "Well done, you practised today." : "Practise today to keep it.") : "Check an answer today to start one.";
const streakChip = (s) => `<a class="chip stk${s.n ? "" : " off"}" href="#/progress">${medal("fire")}<div><strong>${n(s.n, "day")}</strong><span>streak</span></div><div class="wk" aria-hidden="true">${s.week.map((d) => `<i class="${d.on ? "on" : ""}">${new Date(d.d + "T12:00:00").toLocaleDateString("en-GB", { weekday: "narrow" })}</i>`).join("")}</div><span class="tx">${streakText(s)}</span></a>`;
const examChips = (s) => coming(s.exams, s.units, today()).map((x) => `<div class="chip ex${x.days !== null && x.days <= 14 ? " soon" : ""}"><b>${x.u}</b><div><strong>${x.days === null ? x.label : x.days === 0 ? "Today" : n(x.days, "day")}</strong><span>${x.days === null ? "Exam date not published yet" : `${x.days ? "until the exam" : "Good luck!"}`}</span></div>${x.date ? `<span class="tx">${day(x.date)}, ${x.part}</span>` : ""}</div>`).join("");
const examLine = (s) => { const a = s.units.filter((u) => sessions(u)[s.exams[u]]).map((u) => `${u} ${sessions(u)[s.exams[u]][0]}`), k = s.units.length - a.length; return a.length ? `Exams: ${a.join(", ")}${k ? `, ${k} not chosen` : ""}` : "No exam session chosen"; };
const sub = (name, on) => `<nav class="seg pu" aria-label="Show">${[["progress", "Progress"], ...(name === null ? [["revision", "Revision"], ["mistakes", "Mistakes"]] : []), ["log", "Answers"]].map(([k, t]) => `<a href="#/${k}${name === null ? "" : "/" + encodeURIComponent(name)}"${k === on ? ' aria-current="page"' : ""}>${t}</a>`).join("")}</nav>`;
const SM = {
  revision: '<rect x="6" y="9" width="36" height="33" rx="6" fill="none" stroke="currentColor" stroke-width="5"/><path d="M6 19h36M15 4v9M33 4v9" stroke="currentColor" stroke-width="5" stroke-linecap="round"/><path d="m17 31 5 5 9-10" fill="none" stroke="currentColor" stroke-width="4.500" stroke-linecap="round" stroke-linejoin="round"/>',
  class: '<circle cx="17" cy="16" r="8" fill="currentColor"/><path d="M3 41c0-10 6-15 14-15s14 5 14 15z" fill="currentColor"/><path d="M31 9a8 8 0 0 1 0 14M35 28c6 2 10 6 10 13" fill="none" stroke="currentColor" stroke-width="4.500" stroke-linecap="round"/>',
  worksheet: '<path d="M13 16V5h22v11M13 35H8a3 3 0 0 1-3-3V19a3 3 0 0 1 3-3h32a3 3 0 0 1 3 3v13a3 3 0 0 1-3 3h-5" fill="none" stroke="currentColor" stroke-width="4.500" stroke-linejoin="round"/><path d="M13 27h22v16H13z" fill="currentColor"/>',
};
const small = (k, t, d) => `<a class="sm" href="#/${k}"><svg viewBox="0 0 48 48" aria-hidden="true">${SM[k] || (k === "mistakes" ? '<path d="M37 24a13 13 0 1 1-4-9.400" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/><path d="M36 6v11H25z" fill="currentColor"/>' : '<path d="M8 40V27h8v13zM20 40V17h8v23zM32 40V8h8v32z" fill="currentColor"/>')}</svg><strong>${t}${k === "mistakes" ? ' <b id="mk0" hidden></b>' : k === "revision" ? ' <b id="rv0" hidden></b>' : ""}</strong><span>${d}</span></a>`;
async function mistakesPage() {
  document.title = "My mistakes | Peter²"; const h = location.hash;
  page(`<section class="hero"><div class="w"><h1>My mistakes</h1><p>Try the questions you got wrong again. A question leaves this list when all its answers are right.</p>${sub(null, "mistakes")}</div></section><main class="w" id="mm"><p class="msg">Loading…</p></main>`);
  try {
    const a = wrongOnes(await myLog(true)); if (gone(h)) return; const by = new Map(); for (const x of a) by.set(x.q.t, (by.get(x.q.t) || 0) + 1);
    $("#mm").innerHTML = a.length ? `<p class="act"><a class="btn" href="#/mistakes/all">Practise ${a.length > 20 ? "the latest 20" : a.length > 1 ? `all ${a.length}` : "it now"}</a></p><ol class="topics mt">${topicsOf(me.units).map((t) => ({ t, k: by.get(Q[t.qs[0].id].t) })).filter((x) => x.k).map(({ t, k }) => `<li><a href="#/mistakes/${t.u}/${t.n}"><b>${t.u}</b><strong>${esc(t.name)}</strong><span>${n(k, "question")} to fix</span></a></li>`).join("")}</ol>` : `<p class="msg">${past.length ? "You have no mistakes to fix. Well done!" : "Nothing here yet. Questions you get wrong will appear here."}</p>`;
  } catch (e) { fail("#mm")(e); }
}
// smart revision: due is the day a question comes back (see stats.js)
const toRevise = (log) => tried(log).filter((x) => me.units.includes(x.q.u.id)).map((x) => ({ q: x.q, ...revision(x.log, x.q.p.map((_, j) => j).filter((j) => x.q.k?.[j])) })).filter((x) => x.due).sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : a.lv - b.lv));
const inDays = (d) => { const k = Math.round((new Date(d + "T12:00:00") - new Date(today() + "T12:00:00")) / 864e5); return k === 1 ? "Tomorrow" : `In ${k} days`; };
async function revisionPage(go) {
  document.title = "Smart revision | Peter²"; const h = location.hash;
  page(`<section class="hero"><div class="w"><h1>Smart revision</h1><p>Questions you got wrong come back after 2 days. Each time you get one right, it waits longer: 5 days, then 12. After that you have learned it.</p>${sub(null, "revision")}</div></section><main class="w" id="rv"><p class="msg">Loading…</p></main>`);
  try {
    const a = toRevise(await myLog(!go)); if (gone(h)) return; const now = a.filter((x) => x.due <= today()), set = now.slice(0, 10), next = new Map(); for (const x of a) if (x.due > today()) next.set(x.due, (next.get(x.due) || 0) + 1);
    if (go && set.length) { const qs = set.map((x) => x.q); for (const q of qs) { S.answers[q.id] = q.p.map(() => ""); S.res[q.id] = []; } // every answer starts empty; the log keeps the old ones
      return questions(qs, `<section class="hero"><div class="w">${crumb([["Smart revision", "#/revision"], ["Today"]])}<h1>Today's revision <small>${n(qs.length, "question")}</small></h1><p>Answer every part without looking back. All the boxes start empty.</p></div></section>`, `<div class="next"><span></span><a class="btn" href="#/revision">Finish</a></div>`, null, true); }
    if (go) return void (location.hash = "#/revision");
    $("#rv").innerHTML = `<div class="box rvn">${now.length ? `<strong>${now.length}</strong><div><h2>${now.length === 1 ? "question is" : "questions are"} ready today</h2><p class="note">${now.length > 10 ? "Do 10 now. The rest will wait for you." : "This is the best time to try them again."}</p></div><a class="btn" href="#/revision/go">Start</a>` : `<div><h2>Nothing to revise today</h2><p class="note">${a.length ? "Come back on the days below." : past.length ? "You have no mistakes waiting. Keep practising!" : "Questions you get wrong will come back here after 2 days."}</p></div>`}</div>${next.size ? `<h2>Coming back</h2><ol class="topics rvl">${[...next].slice(0, 14).map(([d, k]) => `<li><div><strong>${day(d)}</strong><span>${inDays(d)}</span><span>${n(k, "question")}</span></div></li>`).join("")}</ol>` : ""}`;
  } catch (e) { fail("#rv")(e); }
}
async function mistakesDo(u, t) {
  const h = location.hash; page(`<p class="msg" id="aw">Loading…</p>`);
  try {
    let a = wrongOnes(await myLog()).filter((x) => u === "all" || (x.q.u.id === u && x.q.t.n === +t)).map((x) => x.q); if (gone(h)) return; if (!a.length) return void (location.hash = "#/mistakes");
    a = a.slice(0, 20);
    for (const q of a) q.p.forEach((_, j) => { if (q.k?.[j] && ![1, 3].includes(past.filter((x) => x.i === q.id && x.p === j).at(-1)?.r)) { if (S.answers[q.id]) S.answers[q.id][j] = ""; if (S.res[q.id]) S.res[q.id][j] = null; } }); // wrong answers start empty again; the log keeps them
    document.title = "My mistakes | Peter²";
    questions(a, `<section class="hero"><div class="w">${crumb([["My mistakes", "#/mistakes"], [u === "all" ? "Latest" : a[0].t.name]])}<h1>Try again <small>${u === "all" ? n(a.length, "question") : `${u}, ${esc(a[0].t.name)}`}</small></h1><p>Your wrong answers are cleared, so you can start fresh. The answers you got right are still there.</p></div></section>`, `<div class="next"><span></span><a class="btn" href="#/mistakes">Back to my mistakes</a></div>`, null, true);
  } catch (e) { fail("#aw")(e); }
}
// strong, getting there or weak: the share of tried questions that were right first time, with half for those fixed later
const PARTS = [["yes", "Right first time"], ["later", "Right after a mistake"], ["no", "Not right yet"]];
const grade = (c) => { const k = c.yes + c.later + c.no, s = k ? (c.yes + c.later / 2) / k : 0; return !k ? ["few", "Not started", 9] : k < 3 ? ["few", "Try more questions", 9] : s >= 0.75 ? ["st", "Strong", s] : s >= 0.5 ? ["mi", "Getting there", s] : ["we", "Weak", s]; };
async function progressPage(name) {
  const h = location.hash, own = name === null; document.title = "Progress | Peter²";
  page(`<section class="hero"><div class="w">${own ? "" : crumb([["Students", "#/students"], ["Progress"]])}<h1 id="ln">${own ? "My progress" : "Progress"}</h1><p>Strong and weak topics, exam dates, streak and badges.</p>${sub(name, "progress")}${own ? "" : `<a class="btn rp0" href="#/report/${encodeURIComponent(name)}">Parent report</a>`}</div></section><main class="w" id="pm"><p class="msg">Loading…</p></main>`);
  try {
    let s = me, log, done = S.done; if (own) log = await myLog(true); else { const r = await api(`students/${encodeURIComponent(name)}/log`); s = r.student; log = r.log; done = r.done; }
    if (gone(h)) return; if (!own) $("#ln").textContent = s.name;
    const rows = tried(log), st = streak(log, done), bs = allBadges(log, done, s.units), got = bs.filter((b) => b.got), us = D.units.filter((u) => s.units.includes(u.id)), ex = examChips(s);
    const count = (t) => { const c = { yes: 0, later: 0, no: 0 }; for (const x of rows) if (x.q.t === t && x.o in c) c[x.o]++; return c; };
    const ts = us.flatMap((u) => u.topics.map((t) => { const c = count(t); return { u, t, c, k: c.yes + c.later + c.no, g: grade(c) }; })), weak = ts.filter((x) => x.g[0] === "we" || x.g[0] === "mi").sort((a, b) => a.g[2] - b.g[2]).slice(0, 3);
    const tot = (u) => ts.reduce((a, x) => a + (x.u === u ? x.k : 0), 0), first = [...us].sort((a, b) => tot(b) - tot(a))[0]; // opens on the unit practised most
    const next = bs.filter((b) => !b.got && b.kind !== "cup").slice(0, 6), cups = bs.filter((b) => !b.got && b.kind === "cup" && b.have).sort((a, b) => b.have / b.need - a.have / a.need).slice(0, 3);
    const medalRow = (b) => `<li class="${b.got ? "" : "off"}">${medal(b.kind)}<strong>${esc(b.name)}</strong><span>${esc(b.text)}</span>${b.got ? "" : `${bar(b.have, b.need)}<span>${b.have} of ${b.need}</span>`}</li>`;
    $("#pm").innerHTML = `<div class="chips pc">${streakChip(st)}${ex}</div>${ex ? `<p class="note">These are Pearson's dates. ${own ? "Your school gives you" : "The school gives"} the exact time.</p>` : own ? "" : `<p class="note">No exam session chosen. Press Edit beside this student on the Students page to choose one.</p>`}
${weak.length ? `<div class="box"><h2>Work on these next</h2><ul class="nx">${weak.map((x) => `<li><strong>${x.u.id}, ${esc(x.t.name)}</strong><span class="gr ${x.g[0]}">${x.g[1]}</span>${own ? `<a class="btn q" href="${x.c.no ? `#/mistakes/${x.u.id}/${x.t.n}` : `#/${x.u.id}/${x.t.n}`}">${x.c.no ? "Fix mistakes" : "Practise"}</a>` : ""}</li>`).join("")}</ul></div>` : ""}
<div class="box ch"><div class="lh"><h2>Topics</h2>${us.length > 1 ? `<div class="seg" role="group" aria-label="Unit">${us.map((u) => `<button data-u="${u.id}" aria-pressed="${u === first}">${u.id}</button>`).join("")}</div>` : ""}</div><p class="lg">${PARTS.map(([k, t]) => `<span><i class="${k}"></i>${t}</span>`).join("")}</p><div id="tc"></div></div>
<h2>Badges (${got.length})</h2>${got.length ? `<ul class="bd">${got.reverse().map(medalRow).join("")}</ul>` : `<p class="note">${own ? "Get your first question right to win your first badge." : "No badges yet."}</p>`}<h2>Next badges</h2><ul class="bd">${[...cups, ...next].map(medalRow).join("")}</ul>`;
    const draw = (id) => { $("#tc").innerHTML = ts.filter((x) => x.u.id === id).map(({ u, t, c, k, g }) => `<div class="tr"><a href="#/${u.id}/${t.n}">${t.n}. ${esc(t.name)}</a><span class="gr ${g[0]}">${g[1]}</span><div class="sb" aria-hidden="true">${PARTS.map(([p, l]) => (c[p] ? `<i class="${p}" style="flex-grow:${c[p]}" title="${l}: ${n(c[p], "question")}"></i>` : "")).join("")}</div><span class="nm">${k ? `${[[c.yes, "right first time"], [c.later, "after a mistake"], [c.no, "not right yet"]].filter(([v]) => v).map(([v, l]) => `${v} ${l}`).join(", ")}. ` : ""}${k} of ${t.qs.length} tried</span></div>`).join(""); };
    draw(first?.id); if ($(".ch .seg")) $(".ch .seg").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; for (const x of b.parentNode.children) x.setAttribute("aria-pressed", x === b); draw(b.dataset.u); };
  } catch (e) { fail("#pm")(e); }
}

/* past papers: whole papers as PDFs, locked like the question files and drawn on the page with PDF.js */
const paperName = (x) => `${x.s} ${x.y}${x.r ? " (R)" : ""}${x.k ? " " + x.k : ""}`;
function papersPage(u) {
  document.title = "Past papers | Peter²";
  const us = units().filter((x) => x.papers), ys = [...new Set(u.papers.map((x) => x.y))].sort((a, b) => b - a);
  page(`<section class="hero"><div class="w"><h1>Past papers</h1><p>Whole papers from ${ys.at(-1)} to ${ys[0]}, each with its mark scheme.</p><nav class="seg pu" aria-label="Unit">${us.map((x) => `<a href="#/papers/${x.id}"${x === u ? ' aria-current="page"' : ""}>${x.id}</a>`).join("")}</nav></div></section>
<main class="w"><h2>${u.id}: ${esc(u.name)}</h2>${ys.map((y) => `<section class="py"><h3>${y}</h3><ul>${u.papers.filter((x) => x.y === y).map((x) => `<li><strong>${esc(paperName(x))}</strong><span>${[["q", "Question paper"], ["m", "Mark scheme"]].filter(([k]) => x[k]).map(([k, t]) => `<a class="btn q" href="#/papers/${u.id}/${x.id}/${k}" aria-label="${t}, ${esc(paperName(x))}">${t}</a>`).join("")}</span></li>`).join("")}</ul></section>`).join("")}</main>`);
}
let PJ, pdf = null;
const pdfjs = () => (PJ ||= import("./lib/pdf/pdf.min.mjs").then((m) => { m.GlobalWorkerOptions.workerSrc = new URL("lib/pdf/pdf.worker.min.mjs", document.baseURI).href; return m; }).catch((e) => { PJ = null; throw e; }));
async function paperPage(u, x, k) {
  const h = location.hash, t = k === "m" ? "Mark scheme" : "Question paper", name = `${u.id} ${paperName(x)}`;
  document.title = `${name}, ${t.toLowerCase()} | Peter²`;
  page(`<section class="hero pv"><div class="w">${crumb([["Past papers", "#/papers/" + u.id], [name]])}<h1>${esc(name)}</h1><div class="pb"><nav class="seg pu" aria-label="Show">${[["q", "Question paper"], ["m", "Mark scheme"]].filter(([z]) => x[z]).map(([z, l]) => `<a href="#/papers/${u.id}/${x.id}/${z}"${z === k ? ' aria-current="page"' : ""}>${l}</a>`).join("")}</nav></div></div></section><main class="w" id="pg"><p class="msg">Loading the paper…</p></main>`);
  try {
    const [m, b] = await Promise.all([pdfjs(), file(u.id, `${u.id}-${x.id}-${k}.bin`, x[k])]); if (location.hash !== h) return;
    const d = await m.getDocument({ data: new Uint8Array(b), standardFontDataUrl: new URL("lib/pdf/fonts/", document.baseURI).href, isEvalSupported: false }).promise;
    if (location.hash !== h) return d.destroy(); pdf = d;
    const box = $("#pg"), v = (await d.getPage(1)).getViewport({ scale: 1 }); if (location.hash !== h) return;
    box.innerHTML = Array.from({ length: d.numPages }, (_, i) => `<div class="pp" data-dz="${u.id}-${x.id}-${k}|${i + 1}" data-n="${i + 1}" role="img" aria-label="Page ${i + 1} of ${d.numPages}" style="aspect-ratio:${v.width}/${v.height}"></div>`).join("");
    const draw = async (el) => {
      if (el.dataset.on) return; el.dataset.on = 1;
      try {
        const p = await d.getPage(+el.dataset.n), a = p.getViewport({ scale: 1 }), c = document.createElement("canvas"), z = p.getViewport({ scale: Math.min(2400, Math.max(1500, el.clientWidth * devicePixelRatio)) / a.width });
        c.width = z.width; c.height = z.height; el.style.aspectRatio = `${a.width}/${a.height}`; await p.render({ canvasContext: c.getContext("2d"), viewport: z }).promise; if (el.dataset.on) { el.replaceChildren(c); ink(el); }
      } catch (e) { delete el.dataset.on; if (pdf === d) console.error(e); }
    };
    // pages far from the screen are cleared again, so a long paper does not fill a phone's memory
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) draw(e.target); else if (e.target.firstChild) { e.target.replaceChildren(); delete e.target.dataset.on; } }), { rootMargin: "1500px 0px" });
    $$(".pp", box).forEach((el) => io.observe(el)); drawButton(peek ? null : me.username, toast); sheetButton([u], file); box.oncontextmenu = (e) => e.preventDefault(); // papers are for reading here, so no "save image" menu
  } catch (e) { if (location.hash === h) $("#pg").innerHTML = `<p class="msg">${esc(e.status ? e.message : "This paper did not open. Please refresh the page and try again.")}</p>`; if (!e.status) console.error(e); }
}

async function route() {
  endDraw(); endSheet();
  if (pdf) { pdf.destroy(); pdf = null; }
  window.mathVirtualKeyboard?.hide();
  urls.splice(0).forEach(URL.revokeObjectURL);
  if (!me) { peek = null; D = null; forgetSheets(); return loginPage(); }
  if (D && Date.now() - loaded > 18e5) D = null; // a page left open picks up new answers
  if (!D) {
    app.innerHTML = `<p id="msg">Loading…</p>`;
let d; try { d = await loadQuestions(); } catch (e) { app.innerHTML = `<p id="msg">${esc(e.message)}</p>${me ? '<p class="msg"><button class="btn q" id="out">Sign out</button></p>' : ""}`; if ($("#out")) $("#out").onclick = async () => { await api("logout", {}); me = null; route(); }; return; }
    D = d; Q = {}; loaded = Date.now();
    for (const u of D.units) for (const t of u.topics) t.qs.forEach((q, i) => (Q[q.id] = Object.assign(q, { u, t, n: i + 1 })));
  }
  scrollTo(0, 0);
  const [, a, b, c, k] = location.hash.split("/"), u = units().find((x) => x.id === a), t = u?.topics.find((x) => x.n === +b);
  if (t) return topicPage(u, t, c);
  if (u) return unitPage(u);
  const pu = a === "papers" && (units().find((x) => x.id === b && x.papers) || units().find((x) => x.papers));
  if (pu) { const x = pu.id === b && pu.papers.find((x) => x.id === c); return x ? paperPage(pu, x, k === "m" && x.m ? "m" : "q") : papersPage(pu); }
  if (a === "bank") return bankPage();
  if (a === "students" && me.role === "teacher") return b === "share" ? loginsPage(c && decodeURIComponent(c)) : studentsPage();
  if (a === "assignments" && me.role === "teacher") return b === "new" || b === "edit" ? assignForm(b === "edit" ? c : null) : assignList();
  if (a === "assignments") return myAssignPage();
  if (a === "a" && b) return me.role === "teacher" ? assignResults(b) : assignDo(b);
  if (a === "log") return logPage(me.role === "teacher" ? decodeURIComponent(b || "") : null);
  if (a === "progress") return progressPage(me.role === "teacher" ? decodeURIComponent(b || "") : null);
  if (a === "mistakes" && me.role !== "teacher") return b ? mistakesDo(b, c) : mistakesPage();
  if (a === "revision" && me.role !== "teacher") return revisionPage(b === "go");
  if (me.role === "teacher") { const x = decodeURIComponent(b || ""); if (a === "class") return classPage(x); if (a === "report" && x) return reportPage(x); if (a === "worksheet") return worksheetPage(); }
  if (a === "account") return accountPage();
  homePage();
}
export { $, $$, esc, n, page, api, crumb, bar, toast, level, LV, day, today, late, href, fail, gone, tried, topicsOf, grade, PARTS, onSubmit, pictures, outcome, picker, PICK, ic, Q, D, S, me, tray, photo };
export const setTray = (a) => { tray = a; keepTray(); };
addEventListener("hashchange", () => { flush(); route(); });
document.addEventListener("click", (e) => { const g = $(".go"); if (g && !e.target.closest(".go")) g.open = false; });
if (/^#\/setup\//.test(location.hash)) route(); else api("me").then((j) => { if (j.user) take(j); route(); }).catch((e) => { app.innerHTML = `<p id="msg">${esc(e.message)}</p>`; });
