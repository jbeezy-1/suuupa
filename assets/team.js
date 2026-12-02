// Shared by both pages: loads the nightly data and works out whose team the viewer is looking through.
// A team comes from ?team=N in the link, else the viewer's last choice on this device, else the viewer picks one.

const KEY = "suuupa-team";
const store = {
  get() { try { return localStorage.getItem(KEY); } catch { return null; } },
  set(v) { try { localStorage.setItem(KEY, v); } catch { /* private mode: the ?team= link still works */ } },
};
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export async function loadJSON(file) {
  const res = await fetch(`data/${file}`, { cache: "no-cache" });
  if (!res.ok) throw new Error(`Couldn't load ${file} (${res.status})`);
  return res.json();
}

// Returns the chosen roster id, or null when the picker is showing.
export function resolveTeam(meta) {
  const ids = Object.keys(meta.teams);
  const q = new URLSearchParams(location.search).get("team");
  if (q && ids.includes(q)) { store.set(q); return Number(q); }
  const saved = store.get();
  if (saved && ids.includes(saved)) {
    const u = new URL(location.href); u.searchParams.set("team", saved); history.replaceState(null, "", u);
    return Number(saved);
  }
  showPicker(meta);
  return null;
}

export function goTeam(id) {
  store.set(String(id));
  const u = new URL(location.href); u.searchParams.set("team", id); location.href = u.toString();
}

export function teamSelect(meta, me, cls = "") {
  return `<label class="teamsel ${cls}"><span>Viewing as</span><select aria-label="Choose your team">${Object.entries(meta.teams)
    .map(([r, [t, u]]) => `<option value="${r}" ${+r === me ? "selected" : ""}>${esc(t)}${u ? " · " + esc(u) : ""}</option>`).join("")}</select></label>`;
}
export function wireTeamSelect(root = document) {
  root.querySelectorAll(".teamsel select").forEach(s => s.addEventListener("change", () => goTeam(s.value)));
}

export function showPicker(meta) {
  const el = document.createElement("div");
  el.className = "picker";
  el.innerHTML = `<div class="picker-card" role="dialog" aria-modal="true" aria-labelledby="pk-h">
    <div class="picker-eyebrow">${esc(meta.league)} · ${Object.keys(meta.teams).length}-team dynasty</div>
    <h2 id="pk-h">Which team is yours?</h2>
    <p>Everything on the site is shown from your team's point of view. You can switch any time from the top of the page, and this device will remember your pick.</p>
    <div class="picker-list">${Object.entries(meta.teams).map(([r, [t, u]]) =>
      `<button data-team="${r}"><b>${esc(t)}</b><span>${esc(u)}</span></button>`).join("")}</div></div>`;
  el.addEventListener("click", e => { const b = e.target.closest("[data-team]"); if (b) goTeam(b.dataset.team); });
  document.body.appendChild(el);
  el.querySelector("button")?.focus();
}

export function showError(e) {
  const el = document.createElement("div");
  el.className = "picker";
  el.innerHTML = `<div class="picker-card"><h2>Couldn't load the league data</h2><p>${esc(e.message || e)}</p><p>Try reloading. If it keeps happening, the nightly update may have failed.</p></div>`;
  document.body.appendChild(el);
}

// styles for the picker and the team switch, using each page's own colour variables
const css = `
.picker{position:fixed;inset:0;z-index:50;background:rgba(0,0,0,.55);display:grid;place-items:center;padding:16px;overflow:auto}
.picker-card{background:var(--surface);color:var(--fg,var(--ink));max-width:560px;width:100%;padding:22px 20px;border-top:6px solid var(--accent,var(--brass));display:grid;gap:10px;max-height:calc(100dvh - 32px);overflow:auto}
.picker-card h2{margin:0}
.picker-card p{margin:0;color:var(--muted);font-size:14.5px}
.picker-eyebrow{font-size:12.5px;letter-spacing:.12em;text-transform:uppercase;color:var(--muted);font-weight:700}
.picker-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:8px;margin-top:6px}
.picker-list button{display:grid;gap:2px;text-align:left;background:var(--bg);color:inherit;border:1px solid var(--line);padding:10px 12px;cursor:pointer;font:inherit}
.picker-list button:hover,.picker-list button:focus-visible{border-color:var(--accent,var(--brass));outline:none;box-shadow:inset 4px 0 0 var(--accent,var(--brass))}
.picker-list b{font-weight:700;overflow-wrap:anywhere}
.picker-list span{font-size:13px;color:var(--muted)}
.teamsel{display:inline-flex;align-items:center;gap:8px;font-size:13px}
.teamsel select{font:600 14px inherit;font-family:inherit;max-width:min(320px,70vw);padding:5px 8px;border-radius:0;width:auto}
`;
const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);

// Long explanatory notes fold away behind a small "How this works" toggle, so the numbers lead.
function foldNotes(root) {
  root.querySelectorAll?.("p.note").forEach(p => {
    if (p.closest("details.how") || p.textContent.trim().length < 200) return;
    const d = document.createElement("details");
    d.className = "how";
    const isSources = /^\s*(Original board )?Sources/i.test(p.textContent) || /^\s*Recent nightly research sources/i.test(p.textContent);
    d.innerHTML = `<summary>${isSources ? "Sources" : "How this works"}</summary>`;
    p.replaceWith(d); d.appendChild(p);
  });
}
new MutationObserver(list => { for (const m of list) m.addedNodes.forEach(n => n.nodeType === 1 && foldNotes(n.parentElement || n)); })
  .observe(document.documentElement, { childList: true, subtree: true });
document.addEventListener("DOMContentLoaded", () => foldNotes(document));
