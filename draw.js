// The Draw button: notes written by finger, pen or mouse on top of a question or a past paper page.
// It works like the one in the practice hub. Notes stay in this browser (IndexedDB), one drawing for each question or page.
// A drawing area is any element with data-dz="its key". Points are in thousandths of the area's width, so notes fit every screen size.
const COLORS = [["#1e293b", "Black"], ["#1e6fd9", "Blue"], ["#e8436b", "Pink"], ["#16a34a", "Green"], ["#f07c00", "Orange"]], MARKER = "#facc15";
const ic = (p) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
const IC = {
  pen: ic('<path d="m4 20 1.200-4.700L16 4.500a2.100 2.100 0 0 1 3 0l.5.5a2.100 2.100 0 0 1 0 3L8.700 18.800zM14 6.500l3.500 3.500"/>'), mark: ic('<path d="m9 11-5 5v3h6l2-2M9 11l3 6 8-8a2.100 2.100 0 0 0 0-3l-2-2a2.100 2.100 0 0 0-3 0z"/>'),
  rub: ic('<path d="m7.500 19-4-4a2 2 0 0 1 0-2.800L12 3.700a2 2 0 0 1 2.800 0l5 5a2 2 0 0 1 0 2.800L12.300 19zM8 8l8 8M7.500 19H21"/>'), undo: ic('<path d="M8 5 4 9l4 4M4 9h10a5.500 5.500 0 0 1 0 11H9"/>'),
  clear: ic('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>'), done: ic('<path d="m5 12.500 4.500 4.500L19 7.500"/>'),
};
let on = false, tool = "pen", color = COLORS[1][0], who = "", say = () => {}, notes = new Map(), past = [], last = null, cur = null, pen = 0, warned = false;
const fingers = new Map();

/* storage */
let DB; const db = () => (DB ||= new Promise((ok, no) => { const r = indexedDB.open("qb_notes", 1); r.onupgradeneeded = () => r.result.createObjectStore("ink"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }));
const run = async (mode, f) => { const s = (await db()).transaction("ink", mode).objectStore("ink"), r = f(s); return new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); };
const name = (k) => who + "|" + k;
async function load(k) { const n = name(k); if (!notes.has(n)) { let a = []; if (who !== null) try { a = (await run("readonly", (s) => s.get(n))) || []; } catch { /* shown when saving */ } if (!notes.has(n)) notes.set(n, a); } return notes.get(n); }
async function keep(k, a) {
  notes.set(name(k), a); if (who === null) return; // the teacher's student view keeps nothing
  try { await run("readwrite", (s) => (a.length ? s.put(a, name(k)) : s.delete(name(k)))); navigator.storage?.persist?.().catch(() => {}); }
  catch { if (!warned) { warned = true; say("This browser cannot save your notes. They will be gone when you close the page."); } }
}

/* showing */
const line = (p) => p.length < 2 ? `M${p[0]}l.1 0` : `M${p[0]}` + p.slice(1, -1).map((a, i) => { const b = p[i + 2]; return `Q${a} ${(a[0] + b[0]) / 2},${(a[1] + b[1]) / 2}`; }).join("") + `L${p.at(-1)}`;
const path = (s) => `<path d="${line(s.p)}" stroke="${s.c}" stroke-width="${s.w}"${s.t === "mark" ? ' stroke-opacity=".38"' : ""}/>`;
function paint(el, a) {
  let g = el.querySelector(":scope>.ink");
  if (!g) { if (!a.length) return; el.insertAdjacentHTML("beforeend", '<svg class="ink" viewBox="0 0 1000 10" aria-hidden="true"></svg>'); g = el.lastChild; }
  g.innerHTML = a.map(path).join("");
  const m = el.querySelector(":scope>img"); if (m) el.classList.toggle("sp", a.some((s) => s.p.some((p) => p[1] > (1000 * m.getAttribute("height")) / m.getAttribute("width")))); // notes below the question keep their space
}
const areas = (r) => [...(r.matches?.("[data-dz]") ? [r] : []), ...r.querySelectorAll("[data-dz]")];
export const ink = (root = document) => areas(root).forEach(async (el) => paint(el, await load(el.dataset.dz)));
const change = (el, a) => { const k = el.dataset.dz; past.push([k, notes.get(name(k)) || []]); if (past.length > 200) past.shift(); last = k; set(k, a); };
function set(k, a) { keep(k, a); document.querySelectorAll(`[data-dz="${CSS.escape(k)}"]`).forEach((el) => paint(el, a)); bar(); }

/* writing */
const at = (el, e) => { const r = el.getBoundingClientRect(); return [Math.round((e.clientX - r.left) / r.width * 1e4) / 10, Math.round((e.clientY - r.top) / r.width * 1e4) / 10]; };
const near = (s, [x, y]) => { const d = 11 + s.w / 2; return s.p.some((b, i) => { const a = s.p[i - 1] || b, vx = b[0] - a[0], vy = b[1] - a[1], l = vx * vx + vy * vy, t = l ? Math.max(0, Math.min(1, ((x - a[0]) * vx + (y - a[1]) * vy) / l)) : 0; return Math.hypot(a[0] + t * vx - x, a[1] + t * vy - y) < d; }); };
const drop = () => { if (!cur) return; cur.live?.remove(); if (cur.rub) paint(cur.el, cur.old); cur = null; };
const palm = (e) => Math.max(e.width || 0, e.height || 0) > 60 || (cur && !cur.touch) || Date.now() - pen < 800; // a hand resting on the screen while writing
for (const t of ["touchstart", "touchmove", "dragstart", "selectstart", "contextmenu"]) document.addEventListener(t, (e) => { if (on && e.cancelable && e.target.closest?.("[data-dz]")) e.preventDefault(); }, { passive: false }); // the browser must not scroll, select or open a menu under the stylus
document.addEventListener("pointerdown", (e) => {
  const el = on && e.target.closest?.("[data-dz]"); if (!el || (e.button > 0 && e.pointerType !== "pen")) return; // a stylus draws also with its side button pressed
  e.preventDefault(); if (e.pointerType === "touch" && palm(e)) return; try { el.setPointerCapture(e.pointerId); } catch { /* draws without it */ }
  if (e.pointerType === "pen") { pen = Date.now(); fingers.clear(); if (cur) drop(); } // the pen wins over a hand resting on the screen
  if (e.pointerType === "touch") { fingers.set(e.pointerId, [e.clientX, e.clientY]); if (Date.now() - pen < 4000) return cur?.touch ? drop() : undefined; if (fingers.size > 1) return drop(); } // two fingers scroll; just after the pen, so does one, and later a finger draws again
  if (cur) return;
  const p = at(el, e), old = notes.get(name(el.dataset.dz)) || [];
  cur = { id: e.pointerId, el, old, touch: e.pointerType === "touch" };
  if (tool === "rub" || e.button === 5 || e.buttons & 32) { /* 5 and 32: the eraser end of a stylus */ cur.rub = old; return rub(p); }
  paint(el, old); if (!el.querySelector(":scope>.ink")) { el.insertAdjacentHTML("beforeend", '<svg class="ink" viewBox="0 0 1000 10" aria-hidden="true"></svg>'); }
  cur.s = { t: tool, c: tool === "mark" ? MARKER : color, w: tool === "mark" ? 20 : 3.5, p: [p] };
  const g = el.querySelector(":scope>.ink"); g.insertAdjacentHTML("beforeend", path(cur.s)); cur.live = g.lastChild;
});
const rub = (p) => { // a fast sweep must not jump over thin lines
  const o = cur.at || p, k = Math.ceil(Math.hypot(p[0] - o[0], p[1] - o[1]) / 8) || 1, way = Array.from({ length: k }, (_, i) => [o[0] + ((p[0] - o[0]) * (i + 1)) / k, o[1] + ((p[1] - o[1]) * (i + 1)) / k]); cur.at = p;
  const a = cur.rub.filter((s) => !way.some((w) => near(s, w))); if (a.length !== cur.rub.length) { cur.rub = a; paint(cur.el, a); } };
document.addEventListener("pointermove", (e) => {
  if (on && e.pointerType === "pen") pen = Date.now(); // also while it hovers
  const f = fingers.get(e.pointerId);
  if (f) {
    const dx = e.clientX - f[0], dy = e.clientY - f[1]; fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (!cur) { const k = fingers.size; scrollBy(0, -dy / k); const b = e.target.closest?.(".pane"); if (b) b.scrollLeft -= dx / k; return; }
  }
  if (!cur || e.pointerId !== cur.id) return;
  for (const x of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) { const p = at(cur.el, x); if (cur.rub) rub(p); else { const l = cur.s.p.at(-1); if (Math.hypot(p[0] - l[0], p[1] - l[1]) > 1.5) cur.s.p.push(p); } }
  cur.live?.setAttribute("d", line(cur.s.p));
});
const up = (e) => {
  fingers.delete(e.pointerId); if (!cur || e.pointerId !== cur.id) return;
  const c = cur; if (e.pointerType === "pen") pen = Date.now(); if (e.type === "pointercancel" && e.pointerType !== "pen") return drop(); cur = null; // Android can cut a stylus line short: keep what is written
  if (c.rub) { if (c.rub.length !== c.old.length) change(c.el, c.rub); } else change(c.el, [...c.old, c.s]);
};
document.addEventListener("pointerup", up); document.addEventListener("pointercancel", up);
document.addEventListener("keydown", (e) => { if (!on) return; if (e.key === "Escape") toggle(false); else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !/INPUT|MATH-FIELD|TEXTAREA/.test(e.target.tagName)) { e.preventDefault(); undo(); } });
function undo() { const x = past.pop(); if (x) { last = x[0]; set(...x); } bar(); }
function here() { // what Clear works on: the last drawing if it is on the screen, or else the area nearest the middle
  const mid = innerHeight / 2, seen = areas(document).map((el) => [el, el.getBoundingClientRect()]).filter(([, r]) => r.height && r.bottom > 60 && r.top < innerHeight - 60);
  return seen.find(([el]) => el.dataset.dz === last && notes.get(name(last))?.length)?.[0] || seen.sort((a, b) => Math.abs((a[1].top + a[1].bottom) / 2 - mid) - Math.abs((b[1].top + b[1].bottom) / 2 - mid))[0]?.[0];
}

/* the button and the tools */
function bar() {
  const b = document.getElementById("dtools"); if (!b) return;
  for (const x of b.querySelectorAll("[data-tool]")) x.setAttribute("aria-pressed", x.dataset.tool === tool);
  for (const x of b.querySelectorAll("[data-color]")) x.setAttribute("aria-pressed", tool === "pen" && x.dataset.color === color);
  b.querySelector("[data-do=undo]").disabled = !past.length;
}
function toggle(v) {
  if (on === v) return;
  const el = areas(document).find((x) => x.getBoundingClientRect().bottom > 90), top = el?.getBoundingClientRect().top, root = document.documentElement;
  drop(); fingers.clear(); on = v; root.style.overflowAnchor = "none"; document.body.classList.toggle("dzon", v);
  if (el) scrollBy(0, el.getBoundingClientRect().top - top); // the space for working must not move the page
  requestAnimationFrame(() => requestAnimationFrame(() => (root.style.overflowAnchor = "")));
  document.getElementById("dtools")?.remove();
  const b = document.getElementById("dbtn"); if (b) b.hidden = v;
  if (!v) return b?.focus({ preventScroll: true });
  const t = (k, l, a) => `<button type="button" ${a}>${IC[k]}<span>${l}</span></button>`;
  document.body.insertAdjacentHTML("beforeend", `<div id="dtools" role="toolbar" aria-label="Drawing tools"><div>${t("pen", "Pen", 'data-tool="pen"')}${t("mark", "Highlight", 'data-tool="mark"')}${t("rub", "Eraser", 'data-tool="rub"')}</div><div class="dc">${COLORS.map(([c, n]) => `<button type="button" data-color="${c}" aria-label="${n}" title="${n}"><i style="background:${c}"></i></button>`).join("")}</div><div>${t("undo", "Undo", 'data-do="undo"')}${t("clear", "Clear", 'data-do="clear"')}${t("done", "Done", 'data-do="done"')}</div></div>`);
  bar(); document.getElementById("dtools").onclick = (e) => {
    const x = e.target.closest("button"); if (!x) return;
    if (x.dataset.tool) tool = x.dataset.tool; else if (x.dataset.color) { color = x.dataset.color; tool = "pen"; }
    else if (x.dataset.do === "undo") return undo(); else if (x.dataset.do === "done") return toggle(false);
    else { const a = here(); if (a && notes.get(name(a.dataset.dz))?.length) change(a, []); else say("There are no notes here to clear.", true); }
    bar();
  };
  if (matchMedia("(pointer:coarse)").matches) try { if (!localStorage.getItem("qb_drawtip")) { localStorage.setItem("qb_drawtip", 1); say("Draw with one finger or a stylus. Use two fingers to scroll.", true); } } catch { /* no tip */ }
}
export function drawButton(user, toast) { who = user; say = toast; document.getElementById("dbtn")?.remove(); document.body.insertAdjacentHTML("beforeend", `<button type="button" id="dbtn">${IC.pen}<span>Draw</span></button>`); document.getElementById("dbtn").onclick = () => toggle(true); }
export function endDraw() { toggle(false); document.getElementById("dbtn")?.remove(); past = []; last = null; if (who !== null) notes.clear(); }
export const forgetView = () => { for (const k of [...notes.keys()]) if (k.startsWith("null|")) notes.delete(k); }; // drawings in the student view last until it ends
