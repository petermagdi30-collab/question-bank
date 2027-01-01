// Pages for the teacher: class overview, parent report, worksheet maker, and the groups box on the Students page.
import { $, $$, esc, n, page, api, crumb, toast, level, LV, day, today, href, fail, gone, tried, grade, PARTS, pictures, picker, PICK, onSubmit, stuTabs, Q, D, tray, setTray, photo } from "./app.js";
import { streak } from "./stats.js";
import { coming } from "./exams.js";
const plain = (d) => new Date(d + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
const ago = (t) => { if (!t) return "Never"; const k = Math.round((new Date(today() + "T12:00:00") - new Date(new Date(t).toDateString()).setHours(12)) / 864e5); return k <= 0 ? "Today" : k === 1 ? "Yesterday" : `${k} days ago`; };
const groupsOf = (list) => [...new Set(list.flatMap((s) => s.groups || []))].sort((a, b) => a.localeCompare(b));
const count = (rows) => { const c = { yes: 0, later: 0, no: 0 }; for (const x of rows) if (x.o in c) c[x.o]++; return c; };
const sum = (c) => c.yes + c.later + c.no;

// ---- groups
export function groupBox(list, load) {
  const gs = groupsOf(list), box = $("#grp"); if (!list.length) { box.innerHTML = ""; return gs; }
  const row = (g) => { const a = list.filter((s) => s.groups.includes(g)); return `<li><strong>${esc(g)}</strong><span>${esc(a.map((s) => s.name).join(", "))}</span><span class="acts"><a class="btn q" href="#/class/${encodeURIComponent(g)}">Overview</a><button type="button" class="btn q" data-g="${esc(g)}">Edit</button></span></li>`; };
  box.innerHTML = `<div class="box"><div class="lh"><h2>Groups</h2><button type="button" class="btn q" data-g="">New group</button></div>${gs.length ? `<ul class="gl">${gs.map(row).join("")}</ul>` : `<p class="note">Put your students into groups, such as one for each class. Then you can give an assignment to a whole group at once.</p>`}<div id="gform"></div></div>`;
  box.onclick = async (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.g !== undefined) {
      const g = b.dataset.g; $("#gform").innerHTML = `<form class="ge"><h3>${g ? "Edit group" : "New group"}</h3><label class="f">Group name<input name="name" required maxlength="40" value="${esc(g)}" placeholder="Sunday class" autocomplete="off"></label><fieldset><legend>Students</legend><div class="ck">${list.map((s) => `<label><input type="checkbox" value="${esc(s.username)}"${g && s.groups.includes(g) ? " checked" : ""}>${esc(s.name)}</label>`).join("")}</div></fieldset><p class="err" role="alert"></p><div class="row"><button class="btn" type="submit">Save group</button><button class="btn q" type="button" data-c="1">Cancel</button>${g ? '<button class="btn x" type="button" data-del="1">Delete group</button>' : ""}</div></form>`;
      const f = $("#gform form"); onSubmit(f, async (d) => { await api("groups", { from: g, name: d.name, members: $$(":checked", f).map((x) => x.value) }); await load(); toast("Group saved.", true); }); f.elements.name.focus(); f.dataset.g = g;
    } else if (b.dataset.c) $("#gform").innerHTML = "";
    else if (b.dataset.del) { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = "Delete? The students stay."; return; } try { await api("groups", { from: b.form.dataset.g }, "DELETE"); await load(); } catch (x) { toast(x.message); } }
  };
  return gs;
}

// ---- class overview
let unit = "";
export async function classPage(group) {
  document.title = "Class overview | Peter²"; const h = location.hash;
  page(`<section class="hero"><div class="w"><h1>Class overview</h1><p>What your students find hard, so you know what to explain again.</p></div></section><main class="w" id="cl"><p class="msg">Loading…</p></main>`);
  try {
    const all = (await api("class")).students.filter((s) => s.active); if (gone(h)) return;
    if (!all.length) return void ($("#cl").innerHTML = `<p class="msg">Add your students first, on the <a href="#/students">Students</a> page.</p>`);
    for (const s of all) { s.rows = tried(s.log, s.done); s.last = Math.max(0, s.log.at(-1)?.t || 0, ...Object.values(s.done).filter((t) => t > 1e12)); s.st = streak(s.log, s.done); }
    const gs = groupsOf(all); if (!gs.includes(group)) group = "";
    $("#cl").innerHTML = `<div class="box clf">${gs.length ? `<label class="f">Students<select id="cg"><option value="">Everyone</option>${gs.map((g) => `<option${g === group ? " selected" : ""}>${esc(g)}</option>`).join("")}</select></label>` : ""}<div class="seg" id="cu" role="group" aria-label="Unit"></div></div><div id="co"></div>`;
    const draw = () => {
      const list = all.filter((s) => !group || s.groups.includes(group)), us = D.units.filter((u) => list.some((s) => s.units.includes(u.id)));
      const size = (u) => list.reduce((a, s) => a + s.rows.filter((x) => x.q.u === u).length, 0), u = us.find((x) => x.id === unit) || [...us].sort((a, b) => size(b) - size(a))[0];
      $("#cu").innerHTML = us.map((x) => `<button type="button" data-u="${x.id}" aria-pressed="${x === u}">${x.id}</button>`).join("");
      const who = list.filter((s) => s.units.includes(u.id)), rows = who.flatMap((s) => s.rows.filter((x) => x.q.u === u && x.o in { yes: 1, later: 1, no: 1 }).map((x) => ({ ...x, s })));
      const ts = u.topics.map((t) => { const r = rows.filter((x) => x.q.t === t), c = count(r); return { t, c, k: sum(c), g: grade(c), who: new Set(r.map((x) => x.s)).size }; }), weak = ts.filter((x) => x.g[0] === "we" || x.g[0] === "mi").sort((a, b) => a.g[2] - b.g[2]).slice(0, 3);
      const by = new Map(); for (const x of rows) (by.get(x.q) || by.set(x.q, []).get(x.q)).push(x);
      const hard = [...by].map(([q, r]) => ({ q, k: r.length, bad: r.filter((x) => x.o !== "yes") })).filter((x) => x.bad.length).sort((a, b) => b.bad.length - a.bad.length || b.bad.length / b.k - a.bad.length / a.k || a.q.n - b.q.n).slice(0, 10), quiet = who.filter((s) => Date.now() - s.last > 7 * 864e5);
      const table = who.map((s) => { const r = s.rows.filter((x) => x.q.u === u), c = count(r), w = u.topics.map((t) => ({ t, g: grade(count(r.filter((x) => x.q.t === t))) })).filter((x) => x.g[0] === "we").sort((a, b) => a.g[2] - b.g[2])[0]; return { s, c, k: sum(c), w }; });
      $("#co").innerHTML = `${quiet.length ? `<p class="qt"><strong>No practice in the last 7 days:</strong> ${esc(quiet.map((s) => s.name).join(", "))}</p>` : ""}
${weak.length ? `<div class="box"><h2>Explain these again</h2><ul class="nx">${weak.map((x) => `<li><strong>${esc(x.t.name)}</strong><span class="gr ${x.g[0]}">${x.g[1]}</span><span class="note">${n(x.who, "student")} tried it</span></li>`).join("")}</ul></div>` : ""}
<div class="box"><h2>Questions your students get wrong most</h2>${hard.length ? `<ol class="hq">${hard.map(({ q, k, bad }) => `<li><a href="${href(q)}">${esc(q.t.name)}, question ${q.n}</a><span><b>${bad.length} of ${k}</b> got it wrong at first</span><span class="note">${esc(bad.map((x) => x.s.name).join(", "))}</span><button type="button" class="btn q" data-q="${esc(q.id)}">Add</button></li>`).join("")}</ol><p class="note">Press Add to collect questions for an assignment or a worksheet.</p>` : `<p class="note">${rows.length ? "No mistakes in this unit yet." : "No answers in this unit yet."}</p>`}</div>
<div class="box ch"><h2>Topics</h2><p class="lg">${PARTS.map(([k, t]) => `<span><i class="${k}"></i>${t}</span>`).join("")}</p>${ts.filter((x) => x.k).map(({ t, c, k, g, who }) => `<div class="tr"><a href="#/${u.id}/${t.n}">${t.n}. ${esc(t.name)}</a><span class="gr ${g[0]}">${g[1]}</span><div class="sb" aria-hidden="true">${PARTS.map(([p, l]) => (c[p] ? `<i class="${p}" style="flex-grow:${c[p]}" title="${l}: ${c[p]}"></i>` : "")).join("")}</div><span class="nm">${k ? `${[[c.yes, "right first time"], [c.later, "after a mistake"], [c.no, "not right yet"]].filter(([v]) => v).map(([v, l]) => `${v} ${l}`).join(", ")}. From ${n(who, "student")}` : "No answers yet"}</span></div>`).join("")}${ts.some((x) => !x.k) ? `<p class="note ns"><b>No answers yet:</b> ${ts.filter((x) => !x.k).map(({ t }) => `${t.n}. ${esc(t.name)}`).join("; ")}</p>` : ""}</div>
<div class="box"><h2>Students</h2><div class="tw"><table class="clt"><thead><tr><th>Name</th><th>Tried in ${u.id}</th><th>Right first time</th><th>Weakest topic</th><th>Last practice</th><th>Streak</th><th></th></tr></thead><tbody>${table.map(({ s, c, k, w }) => `<tr><td><a href="#/progress/${encodeURIComponent(s.username)}">${esc(s.name)}</a></td><td>${k}</td><td>${k ? Math.round((100 * c.yes) / k) + "%" : ""}</td><td>${w ? esc(w.t.name) : ""}</td><td>${ago(s.last)}</td><td>${n(s.st.n, "day")}</td><td><a class="btn q" href="#/report/${encodeURIComponent(s.username)}">Report</a></td></tr>`).join("")}</tbody></table></div></div>`;
      marks();
    };
    const marks = () => $$("#co [data-q]").forEach((b) => { const on = tray.includes(b.dataset.q); b.textContent = on ? "Added" : "Add"; b.setAttribute("aria-pressed", on); });
    draw(); if ($("#cg")) $("#cg").onchange = (e) => { group = e.target.value; history.replaceState(null, "", "#/class" + (group ? "/" + encodeURIComponent(group) : "")); draw(); };
    $("#cl").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; if (b.dataset.u) { unit = b.dataset.u; draw(); } else if (b.dataset.q) { const x = b.dataset.q; setTray(tray.includes(x) ? tray.filter((y) => y !== x) : [...tray, x].slice(0, 100)); marks(); } };
    setTray(tray);
  } catch (e) { fail("#cl")(e); }
}

// ---- parent report: a short message the teacher can change, then send on WhatsApp
function reportText(s, log, done, tasks, days) {
  const from = days ? new Date(new Date().setHours(0, 0, 0, 0)).getTime() - (days - 1) * 864e5 : 0, now = log.filter((x) => x.t >= from), seen = new Set(now.map((x) => x.i)), rows = tried(log, done).filter((x) => seen.has(x.q.id)), c = count(rows), st = streak(log, done), act = new Set(now.map((x) => new Date(x.t).toDateString())).size;
  const ts = D.units.filter((u) => s.units.includes(u.id)).flatMap((u) => u.topics.map((t) => ({ name: `${t.name} (${u.id})`, g: grade(count(tried(log).filter((x) => x.q.t === t))) }))), pick = (k, d) => ts.filter((x) => x.g[0] === k).sort((a, b) => d * (a.g[2] - b.g[2])).slice(0, 3).map((x) => x.name);
  const strong = pick("st", -1), weak = pick("we", 1), ex = coming(s.exams, s.units, today()).filter((x) => x.date), ok = (a) => a.qs.every((q) => done[q]), due = tasks.filter((a) => ok(a) || a.due < today()), miss = due.filter((a) => !ok(a)), open = tasks.filter((a) => !ok(a) && a.due >= today());
  const o = [`*Maths progress report: ${s.name}*`, days ? `${plain(new Date(from - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10))} to ${plain(today())}` : `Up to ${plain(today())}`, ""];
  if (rows.length) { o.push("*Practice*", `Questions tried: ${rows.length}`, `Right the first time: ${c.yes}`); if (c.later) o.push(`Right after a mistake: ${c.later}`); if (c.no) o.push(`Still to fix: ${c.no}`); o.push(`Days practised: ${act}`); if (st.n > 1) o.push(`Current streak: ${st.n} days in a row`); } else o.push(`No practice on the website ${days ? "in these days" : "yet"}.`);
  if (strong.length || weak.length) { o.push("", "*Topics*"); if (strong.length) o.push(`Strong: ${strong.join(", ")}`); if (weak.length) o.push(`Needs more practice: ${weak.join(", ")}`); }
  if (tasks.length) { o.push("", "*Assignments*", `Finished: ${tasks.filter(ok).length} of ${tasks.length}`); if (miss.length) o.push(`Past the due date: ${miss.map((a) => a.title).join(", ")}`); if (open.length) o.push(`Still open: ${open.map((a) => a.title).join(", ")}`); }
  if (ex.length) o.push("", "*Next exam*", `${ex[0].u} on ${plain(ex[0].date)} (${ex[0].days ? `${n(ex[0].days, "day")} left` : "today"})`);
  return [...o, "", "Mr. Peter Magdy"].join("\n");
}
export async function reportPage(name) {
  document.title = "Parent report | Peter²"; const h = location.hash;
  page(`<section class="hero"><div class="w">${crumb([["Students", "#/students"], ["Progress", "#/progress/" + encodeURIComponent(name)], ["Parent report"]])}<h1 id="rn">Parent report</h1><p>Read it, change anything you like, then send it.</p></div></section><main class="w" id="rp"><p class="msg">Loading…</p></main>`);
  try {
    const [r, a] = await Promise.all([api(`students/${encodeURIComponent(name)}/log`), api("assignments")]); if (gone(h)) return;
    const s = r.student, tasks = a.assignments.filter((x) => x.to.includes(s.username)); let days = 7; $("#rn").textContent = `Report for ${s.name}`;
    $("#rp").innerHTML = `<div class="box rp"><div class="seg" role="group" aria-label="Period">${[[7, "Last 7 days"], [30, "Last 30 days"], [0, "All time"]].map(([d, t]) => `<button type="button" data-d="${d}" aria-pressed="${d === 7}">${t}</button>`).join("")}</div><label class="f">Message<textarea id="rt" rows="20" spellcheck="false"></textarea></label><div class="row"><a class="btn wa" id="wa" target="_blank" rel="noopener noreferrer">Send on WhatsApp</a><button type="button" class="btn q" id="rc">Copy</button></div><p class="note">WhatsApp opens with this message, and you choose the parent there. The stars make a line bold in WhatsApp.</p></div>`;
    const link = () => { $("#wa").href = "https://wa.me/?text=" + encodeURIComponent($("#rt").value); }, fill = () => { $("#rt").value = reportText(s, r.log, r.done, tasks, days); link(); };
    fill(); $("#rt").oninput = link; $("#rp .seg").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; days = +b.dataset.d; for (const x of b.parentNode.children) x.setAttribute("aria-pressed", x === b); fill(); };
    $("#rc").onclick = async () => { try { await navigator.clipboard.writeText($("#rt").value); } catch { $("#rt").select(); document.execCommand("copy"); } toast("Copied.", true); };
  } catch (e) { fail("#rp")(e); }
}

// ---- worksheet maker
const W = { title: "", ms: true, space: "0", src: true, name: true }; let made = [];
const drop = () => { made.forEach((u) => URL.revokeObjectURL(u)); made = []; };
// cuts a picture into strips at blank lines, so a long question can run over two pages without cutting a line of text
async function strips(src) {
  const im = new Image(); im.src = src; await im.decode(); const w = im.naturalWidth, h = im.naturalHeight, c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d", { willReadFrequently: true }); g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); g.drawImage(im, 0, 0);
  if (h < w * 0.5) return [{ src, w, h }];
  const d = g.getImageData(0, 0, w, h).data, cuts = [0]; let run = 0;
  for (let y = 0; y < h; y++) { let blank = true; for (let x = y * w * 4, e = x + w * 4; x < e; x += 8) if (d[x] < 235 || d[x + 1] < 235 || d[x + 2] < 235) { blank = false; break; } if (blank) run++; else { if (run >= 14 && y - run / 2 - cuts.at(-1) > 180) cuts.push(Math.round(y - run / 2)); run = 0; } }
  if (cuts.length > 1 && h - cuts.at(-1) < 60) cuts.pop(); cuts.push(h); if (cuts.length === 2) return [{ src, w, h }];
  return Promise.all(cuts.slice(1).map(async (y, i) => { const k = document.createElement("canvas"), t = cuts[i]; k.width = w; k.height = y - t; k.getContext("2d").drawImage(c, 0, t, w, y - t, 0, 0, w, y - t); const b = await new Promise((r) => k.toBlob(r, "image/png")), u = URL.createObjectURL(b); made.push(u); return { src: u, w, h: y - t }; }));
}
export function worksheetPage() {
  document.title = "Worksheet maker | Peter²"; const h = location.hash;
  page(`<section class="hero"><div class="w"><h1>Worksheet maker</h1><p>Choose questions, then print them or save them as a PDF.</p></div></section><main class="w" id="wm"><form id="wf"><div class="box"><label class="f">Title<input name="title" maxlength="100" value="${esc(W.title)}" placeholder="Differentiation practice"></label><div class="ck wo"><label><input type="checkbox" name="name"${W.name ? " checked" : ""}>Lines for name and date</label><label><input type="checkbox" name="src"${W.src ? " checked" : ""}>Show which exam each question is from</label><label><input type="checkbox" name="ms"${W.ms ? " checked" : ""}>Mark schemes at the end</label></div><label class="f">Space for working<select name="space"><option value="0">None</option><option value="40">Small</option><option value="80">Large</option></select></label></div><div class="box">${PICK}</div><p class="err" role="alert"></p><div class="row"><button class="btn" type="submit">Make the worksheet</button></div></form><div id="wp"></div></main>`);
  const f = $("#wf"); f.elements.space.value = W.space; picker(() => tray, setTray);
  f.addEventListener("input", () => { for (const k of ["title", "space"]) W[k] = f.elements[k].value; for (const k of ["ms", "src", "name"]) W[k] = f.elements[k].checked; $("#wp").innerHTML = ""; });
  $("#ql").addEventListener("click", () => ($("#wp").innerHTML = "")); $("#ab").addEventListener("click", () => ($("#wp").innerHTML = ""));
  onSubmit(f, async () => {
    const qs = tray.map((x) => Q[x]).filter(Boolean); if (!qs.length) throw new Error("Please add at least one question.");
    drop(); const load = async (k) => { const out = []; for (const s of await pictures(qs, k)) out.push(await strips(s)); return out; };
    const a = await load("q"), b = W.ms ? await load("m") : null; if (gone(h)) return;
    const pic = (x, alt) => x.map((i, j) => `<img src="${i.src}" width="${i.w}" height="${i.h}" alt="${j ? "" : alt}">`).join("");
    const top = (t, x) => `<div class="wt"><div><h2>${esc(t)}</h2><p>${x}</p></div><div class="wn">${photo("")}<strong>Mr. Peter Magdy</strong></div></div>`, marks = qs.reduce((s, q) => s + q.m, 0), title = W.title.trim() || "Worksheet";
    $("#wp").innerHTML = `<div class="row wb"><h2>Your worksheet</h2><button type="button" class="btn" id="wg">Print or save as PDF</button></div><div id="ws"><section>${top(title, `${n(qs.length, "question")}, ${n(marks, "mark")}`)}${W.name ? '<p class="wl"><span>Name</span><span>Date</span></p>' : ""}${qs.map((q, i) => `<div class="wq"><p class="wh"><b>Question ${i + 1}</b><span>${W.src ? esc(q.s) + ", " : ""}${n(q.m, "mark")}</span></p>${pic(a[i], `Question ${i + 1}`)}${+W.space ? `<div class="wk" style="height:${W.space}mm"></div>` : ""}</div>`).join("")}</section>${b ? `<section class="wm">${top("Mark schemes", esc(title))}${qs.map((q, i) => `<div class="wq"><p class="wh"><b>Question ${i + 1}</b><span>${n(q.m, "mark")}</span></p>${pic(b[i], `Mark scheme for question ${i + 1}`)}</div>`).join("")}</section>` : ""}</div>`;
    $("#wg").onclick = async () => { const t = document.title; await Promise.all($$("#ws img").map((i) => i.decode().catch(() => {}))); document.title = title; print(); document.title = t; };
    $("#wp").scrollIntoView({ behavior: "smooth" });
  });
}

// ---- logins: one ready message for each student, with the link, username and password
const sent = new Set(), SITE = () => location.origin + location.pathname;
const loginText = (s) => `Hello ${s.name.split(" ")[0]},\nHere is your login for Peter², your maths practice website.\n\nWebsite: ${SITE()}\nUsername: ${s.username}\nPassword: ${s.password}\n\nOpen the link on your own phone, tablet or computer. Your account works only on the first device you sign in on.\n\nMr. Peter Magdy`;
export async function loginsPage(one) {
  document.title = "Share logins | Peter²"; const h = location.hash;
  page(`<section class="hero"><div class="w"><h1>Share logins</h1><p>Send each student the website link with their own username and password.</p>${stuTabs("students/share")}</div></section><main class="w" id="lo"><p class="msg">Loading…</p></main>`);
  try {
    const all = (await api("logins")).students; if (gone(h)) return;
    if (!all.length) return void ($("#lo").innerHTML = `<p class="msg">Add your students first, on the <a href="#/students">Students</a> page.</p>`);
    const gs = groupsOf(all), can = !!navigator.share;
    $("#lo").innerHTML = `<div class="box clf"><label class="f">Find a student<input id="lq" type="search" autocomplete="off" placeholder="Name"></label>${gs.length ? `<label class="f">Group<select id="lg"><option value="">Everyone</option>${gs.map((g) => `<option>${esc(g)}</option>`).join("")}</select></label>` : ""}<label class="lw"><input type="checkbox" id="ln0">Only students who have not signed in yet</label></div><div id="ll"></div>`;
    if (one) { const s = all.find((x) => x.username === one); if (s) $("#lq").value = s.name; }
    const draw = () => {
      const q = $("#lq").value.trim().toLowerCase(), g = $("#lg")?.value, list = all.filter((s) => (!q || (s.name + " " + s.username).toLowerCase().includes(q)) && (!g || s.groups.includes(g)) && (!$("#ln0").checked || !(s.seen || s.device)));
      $("#ll").innerHTML = list.map((s) => `<article class="box lc" data-u="${esc(s.username)}"><div class="lh"><h2>${esc(s.name)}</h2><span class="gr ${!s.active ? "we" : s.seen || s.device ? "st" : "few"}">${!s.active ? "Paused" : s.seen || s.device ? "Has signed in" : "Not signed in yet"}</span></div><dl><div><dt>Username</dt><dd class="mono">${esc(s.username)}</dd></div><div><dt>Password</dt><dd class="mono">${s.password ? esc(s.password) : "Not saved"}</dd></div></dl>${s.password ? `<div class="row">${can ? `<button type="button" class="btn" data-d="share">Share</button>` : ""}<button type="button" class="btn${can ? " q" : ""}" data-d="copy">Copy message</button>${sent.has(s.username) ? '<span class="note">Sent or copied</span>' : ""}</div><details><summary>See the message</summary><pre>${esc(loginText(s))}</pre></details>` : `<p class="note">Press New password beside this student on the <a href="#/students">Students</a> page, then come back.</p>`}</article>`).join("") || `<p class="msg">No students like that.</p>`;
    };
    draw(); $("#lq").oninput = draw; $("#ln0").onchange = draw; if ($("#lg")) $("#lg").onchange = draw;
    $("#ll").onclick = async (e) => {
      const b = e.target.closest("[data-d]"); if (!b) return; const s = all.find((x) => x.username === b.closest("article").dataset.u), text = loginText(s);
      try { if (b.dataset.d === "share") await navigator.share({ text }); else { await navigator.clipboard.writeText(text); toast(`Copied. Paste it in your chat with ${s.name.split(" ")[0]}.`, true); } sent.add(s.username); draw(); }
      catch (x) { if (x.name !== "AbortError") toast(b.dataset.d === "share" ? "Sharing did not open. Please press Copy message." : "Copying was blocked. Open See the message and copy it there."); }
    };
  } catch (e) { fail("#lo")(e); }
}
