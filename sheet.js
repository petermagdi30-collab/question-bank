// The Formulas button: Pearson's official formula pages for the unit, shown beside the question.
let cache = new Map(), us = [], cur = null, size = 100, file, kept = [];
const X = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">';
const el = (id) => document.getElementById(id);
async function show(u) {
  cur = u; for (const b of document.querySelectorAll("#fsheet [data-u]")) b.setAttribute("aria-pressed", b.dataset.u === u.id);
  const box = el("fpages"); box.textContent = "Loading…"; box.scrollTop = 0;
  try {
    if (!cache.has(u.id)) cache.set(u.id, Promise.all(u.f.map(async ([w, h, v], i) => ({ w, h, src: URL.createObjectURL(new Blob([await file(u.id, `${u.id}-f${i + 1}.bin`, v)], { type: "image/webp" })) }))));
    const a = await cache.get(u.id); if (cur !== u || !el("fpages")) return;
    el("fpages").innerHTML = a.map((x, i) => `<img src="${x.src}" width="${x.w}" height="${x.h}" alt="Formula sheet for ${u.id}, page ${i + 1} of ${a.length}">`).join("") + `<p class="note">${/H$/.test(u.id) ? "The official International GCSE formulae sheet, as printed in the exam paper." : "From Pearson's Mathematical Formulae and Statistical Tables for International AS/A Level, Issue 2."}</p>`; zoom(0);
  } catch (e) { cache.delete(u.id); if (cur === u && el("fpages")) el("fpages").textContent = e.status ? e.message : "The formula sheet did not load. Please try again."; }
}
const zoom = (d) => { size = Math.max(100, Math.min(300, size + d)); for (const i of document.querySelectorAll("#fpages img")) i.style.width = size + "%"; };
function toggle(on) {
  el("fsheet")?.remove(); document.body.classList.toggle("fson", on); const b = el("fbtn"); if (b) { b.hidden = on; if (!on) b.focus({ preventScroll: true }); }
  if (!on) return;
  document.body.insertAdjacentHTML("beforeend", `<aside id="fsheet" aria-label="Formula sheet"><div class="fh"><strong>Formulas</strong>${us.length > 1 ? `<div class="seg" role="group" aria-label="Unit">${us.map((u) => `<button type="button" data-u="${u.id}">${u.id}</button>`).join("")}</div>` : ""}<span><button type="button" data-z="-50" aria-label="Smaller">${X}<path d="M5 12h14"/></svg></button><button type="button" data-z="50" aria-label="Bigger">${X}<path d="M5 12h14M12 5v14"/></svg></button><button type="button" data-x="1" aria-label="Close">${X}<path d="m6 6 12 12M18 6 6 18"/></svg></button></span></div><div id="fpages" tabindex="0"></div></aside>`);
  el("fsheet").onclick = (e) => { const x = e.target.closest("button"); if (!x) return; if (x.dataset.x) toggle(false); else if (x.dataset.z) zoom(+x.dataset.z); else show(us.find((u) => u.id === x.dataset.u)); };
  el("fsheet").oncontextmenu = (e) => e.preventDefault();
  show(us.find((u) => u.id === cur?.id) || us[0]);
}
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && el("fsheet") && !el("dtools")) toggle(false); });
export function sheetButton(list, load) { us = list.filter((u) => u.f?.length); file = load; if (!us.length) return; el("fbtn")?.remove(); document.body.insertAdjacentHTML("beforeend", `<button type="button" id="fbtn">${X}<path d="M17 5H7l6 7-6 7h10"/></svg><span>Formulas</span></button>`); el("fbtn").onclick = () => toggle(true); }
export function endSheet() { if (el("fsheet")) toggle(false); el("fbtn")?.remove(); size = 100; }
export function forgetSheets() { for (const p of cache.values()) p.then((a) => a.forEach((x) => URL.revokeObjectURL(x.src))).catch(() => {}); cache = new Map(); }
