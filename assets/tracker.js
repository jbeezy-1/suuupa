// Team tracker: the War Room without the trade desk, seen through whichever team the viewer picked.
import { loadJSON, resolveTeam, teamSelect, wireTeamSelect, showError } from "./team.js";

let DATA, HISTORY, PROSPECTS;
try {
  [DATA, HISTORY, PROSPECTS] = await Promise.all([loadJSON("league.json"), loadJSON("history.json").catch(() => ({ snapshots: [] })), loadJSON("prospects.json").catch(() => null)]);
} catch (e) { showError(e); throw e; }
const M = DATA.meta, T = DATA.tracker;
const ME = resolveTeam(M);
// win-now blend: 0 = pure KTC dynasty value, 100 = pure current production (in KTC units)
const BLEND_KEY = "suuupa-blend";
let BLEND = (() => { const q = new URLSearchParams(location.search).get("blend"); let v = q ?? (() => { try { return localStorage.getItem(BLEND_KEY); } catch { return null; } })();
  v = Math.round(Number(v)); return Number.isFinite(v) ? Math.min(100, Math.max(0, v)) : 0; })();
if (ME !== null) render();

// Re-render everything after the blend changes: fresh section and tab elements drop the old listeners.
function rerender() {
  const y = scrollY;
  document.querySelectorAll(".wrap > section, nav.tabs button[data-tab], .tip").forEach(el => {
    if (el.classList.contains("tip")) { el.remove(); return; }
    const c = el.cloneNode(el.tagName === "BUTTON"); if (el.tagName === "SECTION") c.hidden = el.hidden; el.replaceWith(c);
  });
  render(); scrollTo(0, y);
}

function render() {
const SNAP = { asOf: M.asOf, week: M.liveWeek, me: ME };
const TEAMS = Object.fromEntries(Object.entries(M.teams).map(([r, [t]]) => [r, t]));
const RIDS = Object.keys(TEAMS).map(Number);
const NT = RIDS.length;
const ABBR = M.abbr;
const { SLOTS, REC, LEAGUE, TRADED, PICKV, SEASONS, MU, NAMES } = T, PROD = T.PROD || {};
const S0 = SEASONS[0], TIER = ["Early", "Mid", "Late"];
const PO = M.playoffTeams || 6;

const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const ord = n => { const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
const fmt = n => Math.round(n).toLocaleString("en-US");
const slotLbl = (r, s) => `${r}.${String(s).padStart(2, "0")}`;

document.title = `${TEAMS[ME]} · ${M.league} tracker`;
$("#tname").textContent = TEAMS[ME];
$("#lg").textContent = `${M.league} · ${NT}-team superflex dynasty, PPR`;
$("#switch").innerHTML = teamSelect(M, ME);
wireTeamSelect($("#switch"));
document.querySelectorAll("a[data-keep-team]").forEach(a => { const u = new URL(a.href, location.href); u.searchParams.set("team", ME); a.href = u.pathname.split("/").pop() + u.search; });

// standings + projected rookie order
const stand = [...REC].sort((a, b) => b[1] - a[1] || b[3] - a[3]);
const standRank = {}; stand.forEach((r, i) => standRank[r[0]] = i + 1);
const DRAFTORDER = (() => { const po = stand.slice(0, PO).map(r => r[0]); const non = REC.filter(r => !po.includes(r[0])).sort((a, b) => a[5] - b[5]).map(r => r[0]); return [...non, ...po.slice().reverse()]; })();
const projSlot = t => DRAFTORDER.indexOf(t) + 1;
const third = Math.ceil(NT / 3);
const tierNext = t => { const s = projSlot(t); return s <= third ? 0 : s <= 2 * third ? 1 : 2; };
const maxPfRank = [...REC].sort((a, b) => b[5] - a[5]).findIndex(r => r[0] === ME) + 1;
const me = REC.find(r => r[0] === ME);

// assets
const W = PROD_OK_PRE() ? BLEND / 100 : 0;
function PROD_OK_PRE() { return Object.keys(PROD).length > 0 && Object.keys(MU).filter(w => +w < (M.liveWeek || 99)).length >= 4; }
const own = {}; SEASONS.forEach(s => [1, 2, 3, 4].forEach(r => RIDS.forEach(t => own[`${s}-${r}-${t}`] = t)));
TRADED.forEach(([s, r, o, n]) => { const k = `${s}-${r}-${o}`; if (k in own) own[k] = n; });
const PICKS = Object.entries(own).map(([k, owner]) => {
  const [s, r, o] = k.split("-"); const ti = s === S0 ? tierNext(+o) : 1;
  const dyn = PICKV[s][+r - 1][ti];
  return { kind: "pick", id: "k" + k, team: owner, season: s, round: +r, orig: +o, tier: ti, dyn, now: 0, v: dyn * (1 - W),
    label: s === S0 ? `${s} ${TIER[ti]} ${ord(+r)}` : `${s} ${ord(+r)}`, via: +o !== owner ? TEAMS[+o] : null };
});
const PLAYERS = LEAGUE.map((p, i) => ({ kind: "player", id: "p" + i, team: p[0], n: p[1], pos: p[2], nfl: p[3], age: p[4], dyn: p[5], v: p[5], slot: p[6], si: p[7], unr: !!p[8], sid: p[9], inj: p[10],
  gp: (PROD[p[9]] || [0])[0], pts: (PROD[p[9]] || [0, 0])[1] }));
// "Now" value: rank each position by points per game (3+ games first), then give each rank the KTC value of the
// player holding that rank by dynasty value, so production is priced in KTC's own scale.
const PROD_OK = PROD_OK_PRE();
for (const pos of ["QB", "RB", "WR", "TE"]) {
  const group = PLAYERS.filter(p => p.pos === pos);
  const curve = group.map(p => p.dyn).sort((a, b) => b - a);
  const order = [...group].sort((a, b) => ((b.gp >= 3) - (a.gp >= 3)) || (b.gp >= 3 ? b.pts / b.gp - a.pts / a.gp : b.dyn - a.dyn));
  order.forEach((p, i) => { p.now = curve[i]; p.ppg = p.gp ? p.pts / p.gp : 0; });
}
PLAYERS.forEach(p => { p.now ??= p.dyn; p.v = p.dyn * (1 - W) + p.now * W; });
const teamVal = t => {
  const pl = PLAYERS.filter(p => p.team === t), pk = PICKS.filter(p => p.team === t);
  return { t, players: pl.reduce((a, p) => a + p.v, 0), start: pl.filter(p => p.slot === "start").reduce((a, p) => a + p.v, 0), picks: pk.reduce((a, p) => a + p.v, 0),
    age: pl.length ? pl.reduce((a, p) => a + p.age, 0) / pl.length : 0, qb: pl.filter(p => p.pos === "QB").reduce((a, p) => a + p.v, 0) };
};
const TV = RIDS.map(t => { const x = teamVal(t); x.total = x.players + x.picks; return x; });
const rankBy = k => { const s = [...TV].sort((a, b) => b[k] - a[k]); return t => s.findIndex(x => x.t === t) + 1; };
const rTotal = rankBy("total"), rStart = rankBy("start"), rPicks = rankBy("picks");

// masthead
{
  const my1 = PICKS.filter(p => p.team === ME && p.season === S0 && p.round === 1).map(p => projSlot(p.orig)).sort((a, b) => a - b);
  $("#meta").innerHTML = `<div class="rec"><b>${me[1]}–${me[2]}</b><span>Record</span></div><div><b>${ord(standRank[ME])}</b><span>of ${NT}</span></div><div><b>${me[5].toFixed(0)}</b><span>Max PF, ${ord(maxPfRank)}</span></div><div><b>${my1.map(s => slotLbl(1, s)).join(" ") || "–"}</b><span>Projected ${S0} first${my1.length === 1 ? "" : "s"}</span></div>`;
  $("#asof").textContent = `${M.complete ? `${M.season} season complete` : M.preseason ? `${M.season} preseason` : `Week ${M.liveWeek}`} · updated nightly at 11:59 PM CT, last pull ${M.stamp} · values from KeepTradeCut superflex${M.ktcAsOf ? ", " + M.ktcAsOf : ""}${W ? ` · blended ${BLEND}% toward win-now` : ""}`;
  const sl = $("#blend");
  if (sl) {
    sl.innerHTML = `<span>Future</span><input type="range" min="0" max="100" step="10" value="${PROD_OK ? BLEND : 0}" ${PROD_OK ? "" : "disabled"} aria-label="Value blend: future to win now" aria-valuetext="${BLEND}% win now"><span>Win now</span><output>${PROD_OK ? (BLEND ? BLEND + "%" : "KTC") : "–"}</output>`;
    sl.title = PROD_OK ? "0 = KTC dynasty values. Toward Win now, each player's value mixes in what his points per game this season are worth at his position; picks count only toward the future." : "Available once a few weeks of games are final.";
    const input = sl.querySelector("input"), out = sl.querySelector("output");
    input.addEventListener("input", () => { out.textContent = input.value === "0" ? "KTC" : input.value + "%"; });
    input.addEventListener("change", () => {
      BLEND = +input.value; try { localStorage.setItem(BLEND_KEY, String(BLEND)); } catch { /* private mode */ }
      const u = new URL(location.href); BLEND ? u.searchParams.set("blend", BLEND) : u.searchParams.delete("blend"); history.replaceState(null, "", u);
      rerender();
    });
  }
}

// ---------- My team ----------
const INJTAG = s => !s ? "" : `<span class="tag ${["IR", "Out", "PUP", "Sus", "NA"].includes(s) ? "bad" : "warn"}">${esc(s)}</span>`;
const pRow = (p, slotLabel) => `<div class="row"><div class="slot">${slotLabel || p.pos}</div><div class="name"><span class="pos">${p.pos}</span>${esc(p.n)}${INJTAG(p.inj)}${p.unr ? `<span class="tag mut">unranked</span>` : ""}<div class="sub">${esc(p.nfl)} · age ${p.age || "–"}${p.gp ? ` · ${p.ppg.toFixed(1)} ppg` : ""}${W ? ` · KTC ${p.unr ? "&lt;350" : fmt(p.dyn)}, now ${fmt(p.now)}` : ""}</div></div><div class="val">${p.unr && !W ? "&lt;350" : fmt(p.v)}</div></div>`;
function rosterGroups(t) {
  const pl = PLAYERS.filter(p => p.team === t);
  const st = pl.filter(p => p.slot === "start").sort((a, b) => a.si - b.si);
  const g = (title, list, useSlot) => `<div class="grp"><h3><span>${title}</span><span>${fmt(list.reduce((a, p) => a + p.v, 0))}</span></h3>${list.map(p => pRow(p, useSlot ? SLOTS[p.si] : null)).join("") || '<div class="row"><div></div><div class="sub">Nobody</div><div></div></div>'}</div>`;
  const by = s => pl.filter(p => p.slot === s).sort((a, b) => b.v - a.v);
  return g("Starting lineup", st, true) + g("Bench", by("bench")) + (by("taxi").length ? g("Taxi squad", by("taxi")) : "") + (by("ir").length ? g("Injured reserve", by("ir")) : "");
}
const picksGroup = t => { const pk = PICKS.filter(p => p.team === t).sort((a, b) => a.season - b.season || a.round - b.round || b.v - a.v);
  return `<div class="grp"><h3><span>Draft picks</span><span>${fmt(pk.reduce((a, p) => a + p.v, 0))}</span></h3>${pk.map(p => `<div class="row"><div class="slot">PICK</div><div class="name">${p.label}${p.season === S0 ? ` <span class="sub">proj. ${slotLbl(p.round, projSlot(p.orig))}</span>` : ""}<div class="sub">${p.via ? "via " + esc(p.via) : "own pick"}</div></div><div class="val">${fmt(p.v)}</div></div>`).join("") || '<div class="row"><div></div><div class="sub">No future picks</div><div></div></div>'}</div>`; };

// this week's matchup
const WEEKS = Object.keys(MU).map(Number).sort((a, b) => a - b);
const LIVEWK = SNAP.week;
function pairs(w) {
  const g = {}; (MU[w] || []).forEach(r => (g[r[1]] ??= []).push(r));
  return Object.values(g).map(p => p.sort((a, b) => (b[0] === ME) - (a[0] === ME))).sort((a, b) => (b.some(r => r[0] === ME)) - (a.some(r => r[0] === ME)));
}
function myMatchFlag() {
  const w = WEEKS.includes(LIVEWK) ? LIVEWK : WEEKS[WEEKS.length - 1]; if (w == null) return "";
  const p = pairs(w).find(x => x.some(r => r[0] === ME)); if (!p || p.length < 2) return "";
  const [a, b] = p, live = w === LIVEWK, d = a[2] - b[2];
  const head = live ? (a[2] === 0 && b[2] === 0 ? `Week ${w}: you face ${esc(TEAMS[b[0]])}` : `Week ${w}: ${d >= 0 ? "leading" : "trailing"} ${esc(TEAMS[b[0]])} ${a[2].toFixed(2)}–${b[2].toFixed(2)}`)
    : `Week ${w}: ${d > 0 ? "beat" : d < 0 ? "lost to" : "tied"} ${esc(TEAMS[b[0]])} ${a[2].toFixed(2)}–${b[2].toFixed(2)}`;
  const note = live ? `Scores as of the last nightly pull (${esc(M.stamp)}). For live scoring, use the Sleeper app.` : `Final. Opponent is ${ord(standRank[b[0]])} in the standings.`;
  return `<div class="flag ${live ? "info" : d >= 0 ? "info" : "bad"}"><strong>${head}</strong><span>${note}</span></div>`;
}
const myTV = TV.find(x => x.t === ME);
const myPl = PLAYERS.filter(p => p.team === ME);
function attention() {
  const out = [myMatchFlag()];
  const hurtStart = myPl.filter(p => p.slot === "start" && ["IR", "Out", "Doubtful", "Sus", "PUP", "NA"].includes(p.inj));
  if (hurtStart.length) out.push(`<div class="flag bad"><strong>${hurtStart.length === 1 ? "A starter is" : hurtStart.length + " starters are"} hurt or out</strong><span>${hurtStart.map(p => `${esc(p.n)} (${esc(p.inj)})`).join(", ")} ${hurtStart.length === 1 ? "is" : "are"} in your lineup. Statuses are as of the last nightly pull.</span></div>`);
  const q = myPl.filter(p => p.slot === "start" && p.inj === "Questionable");
  if (q.length) out.push(`<div class="flag"><strong>Questionable in your lineup</strong><span>${q.map(p => esc(p.n)).join(", ")}. Check the news before kickoff.</span></div>`);
  const empty = myPl.length && (() => { let n = 0; MU[LIVEWK]?.find(r => r[0] === ME)?.[3].forEach(s => { if (!s || s === "0") n++; }); return n; })();
  if (empty) out.push(`<div class="flag bad"><strong>${empty} empty starting slot${empty === 1 ? "" : "s"}</strong><span>Your week ${LIVEWK} lineup has ${empty === 1 ? "a hole" : "holes"} in it.</span></div>`);
  const benchIR = myPl.filter(p => p.slot === "bench" && p.inj === "IR");
  if (benchIR.length) out.push(`<div class="flag"><strong>${benchIR.length === 1 ? "An IR-eligible player is" : benchIR.length + " IR-eligible players are"} on your bench</strong><span>${benchIR.map(p => esc(p.n)).join(", ")} ${benchIR.length === 1 ? "is" : "are"} tagged IR. Moving ${benchIR.length === 1 ? "him" : "them"} to an open IR slot frees a bench spot.</span></div>`);
  const benchBest = myPl.filter(p => p.slot === "bench").sort((a, b) => b.v - a.v)[0], startWorst = myPl.filter(p => p.slot === "start").sort((a, b) => a.v - b.v)[0];
  if (benchBest && startWorst && benchBest.v > startWorst.v + 1500 && !benchBest.inj) out.push(`<div class="flag"><strong>A high-value player is on your bench</strong><span>${esc(benchBest.n)} (${fmt(benchBest.v)}) isn't starting, while ${esc(startWorst.n)} (${fmt(startWorst.v)}) is. KTC measures long-term value, not this week's matchup, so this may be fine.</span></div>`);
  return out.filter(Boolean).join("") || `<div class="flag info"><strong>Nothing flagged</strong><span>No injuries in your lineup and no empty slots.</span></div>`;
}
$("#roster").innerHTML = `
<div class="stats">
 <div class="stat"><div class="v">${fmt(myTV.total)}</div><div class="k">Total value · ${ord(rTotal(ME))} of ${NT}</div></div>
 <div class="stat"><div class="v">${fmt(myTV.start)}</div><div class="k">Starting lineup · ${ord(rStart(ME))} of ${NT}</div></div>
 <div class="stat"><div class="v">${fmt(myTV.picks)}</div><div class="k">Pick value · ${ord(rPicks(ME))} of ${NT}</div></div>
 <div class="stat"><div class="v">${myTV.age.toFixed(1)}</div><div class="k">Average age</div></div>
</div>
<div><h2>Needs attention</h2><div class="flags">${attention()}</div></div>
${rosterGroups(ME)}
${picksGroup(ME)}
<p class="note">Values are KeepTradeCut superflex values on a 0–9,999 scale. ${S0} picks are tiered by projected draft slot (1–${third} Early, ${third + 1}–${2 * third} Mid, ${2 * third + 1}–${NT} Late); later years use KTC's mid-round value.</p>`;

// ---------- League values ----------
let viewTeam = ME;
function renderValues() {
  const s = [...TV].sort((a, b) => b.total - a.total), max = s[0].total;
  $("#values").innerHTML = `<div><h2>Power rankings by value</h2><p class="note">Players plus picks${W ? `, blended ${BLEND}% toward win-now` : ", valued by KTC"}. Tap a team to see its roster.</p></div>
  <div class="tbl"><table><thead><tr><th>#</th><th>Team</th><th class="n">Total</th><th></th><th class="n">Lineup</th><th class="n">QBs</th><th class="n">Picks</th><th class="n">Age</th></tr></thead><tbody>
  ${s.map((x, i) => `<tr class="${x.t === ME ? "me" : ""}" data-team="${x.t}" style="cursor:pointer"><td>${i + 1}</td><td>${esc(TEAMS[x.t])}</td><td class="n">${fmt(x.total)}</td><td><div class="bar"><i style="width:${(x.total / max * 100).toFixed(0)}%"></i></div></td><td class="n">${fmt(x.start)}</td><td class="n">${fmt(x.qb)}</td><td class="n">${fmt(x.picks)}</td><td class="n">${x.age.toFixed(1)}</td></tr>`).join("")}
  </tbody></table></div>
  <div><h2>Roster viewer</h2><select id="viewteam" aria-label="Team to view">${Object.entries(TEAMS).map(([k, n]) => `<option value="${k}" ${+k === viewTeam ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></div>
  <div style="display:grid;gap:14px">${rosterGroups(viewTeam)}${picksGroup(viewTeam)}</div>`;
}
$("#values").addEventListener("click", e => { const tr = e.target.closest("tr[data-team]"); if (tr) { viewTeam = +tr.dataset.team; renderValues(); $("#viewteam").scrollIntoView({ block: "start", behavior: "smooth" }); } });
$("#values").addEventListener("change", e => { if (e.target.id === "viewteam") { viewTeam = +e.target.value; renderValues(); } });

// ---------- Standings ----------
const maxPF = Math.max(...REC.map(r => r[3]), 1);
$("#stand").innerHTML = `<div><h2>Standings</h2><p class="note">Sorted by record, then points for. Top ${PO} make the playoffs (dashed line). Max PF is the most a team could have scored with its best possible lineup; it sets the rookie draft order for teams below the line.</p></div>
<div class="tbl"><table><thead><tr><th>#</th><th>Team</th><th class="n">W-L</th><th class="n">PF</th><th>PF vs. best</th><th class="n">PA</th><th class="n">Max PF</th><th class="n">Proj. ${S0} pick</th><th class="n">Value rank</th></tr></thead><tbody>
${stand.map((r, i) => `<tr class="${r[0] === ME ? "me" : ""} ${i === PO ? "cut" : ""}"><td>${i + 1}</td><td>${esc(TEAMS[r[0]])}</td><td class="n">${r[1]}-${r[2]}</td><td class="n">${r[3].toFixed(1)}</td><td><div class="bar"><i style="width:${(r[3] / maxPF * 100).toFixed(0)}%"></i></div></td><td class="n">${r[4].toFixed(1)}</td><td class="n">${r[5].toFixed(1)}</td><td class="n">${slotLbl(1, projSlot(r[0]))}</td><td class="n">${ord(rTotal(r[0]))}</td></tr>`).join("")}
</tbody></table></div>`;

// ---------- Draft capital ----------
const myPicks = PICKS.filter(p => p.team === ME);
const cap = TV.map(x => { const p = PICKS.filter(k => k.team === x.t); return { t: x.t, v: x.picks, r1: p.filter(k => k.round === 1).length, r2: p.filter(k => k.round === 2).length, n: p.length }; }).sort((a, b) => b.v - a.v);
const chip = p => `<span class="chip ${p.via ? "ext" : ""}">${p.label}${p.season === S0 ? " (" + slotLbl(p.round, projSlot(p.orig)) + ")" : ""}${p.via ? " · via " + esc(p.via) : ""}</span>`;
$("#picks").innerHTML = `<div><h2>Your picks</h2><p class="note">Green is your own pick, amber is acquired. ${S0} slots are projected: non-playoff teams by lowest Max PF, then playoff teams by record.</p></div>
${SEASONS.map(s => `<div><div class="eyebrow" style="margin-bottom:6px">${s}</div><div class="chips">${myPicks.filter(p => p.season === s).sort((a, b) => a.round - b.round).map(chip).join("") || '<span class="note">None</span>'}</div></div>`).join("")}
<div><h2>League draft capital</h2><p class="note">Every team's picks over the next three drafts, valued by KTC.</p></div>
<div class="tbl"><table><thead><tr><th>Team</th><th class="n">Pick value</th><th class="n">1sts</th><th class="n">2nds</th><th class="n">Total picks</th></tr></thead><tbody>
${cap.map(c => `<tr class="${c.t === ME ? "me" : ""}"><td>${esc(TEAMS[c.t])}</td><td class="n">${fmt(c.v)}</td><td class="n">${c.r1}</td><td class="n">${c.r2}</td><td class="n">${c.n}</td></tr>`).join("")}
</tbody></table></div>
<div><h2>Projected ${S0} first round</h2><p class="note">Where each 1st would land if the season ended today.</p></div>
<div class="tbl"><table><thead><tr><th>Pick</th><th>Original team</th><th>Owned by</th></tr></thead><tbody>
${DRAFTORDER.map((t, i) => { const pk = PICKS.find(p => p.season === S0 && p.round === 1 && p.orig === t); return `<tr class="${pk && pk.team === ME ? "me" : ""}"><td>${slotLbl(1, i + 1)}</td><td>${esc(TEAMS[t])}</td><td>${pk ? esc(TEAMS[pk.team]) : "–"}</td></tr>`; }).join("")}
</tbody></table></div>`;

// ---------- Analytics ----------
const TOPK = { QB: 2, RB: 3, WR: 4, TE: 2 };
const POS = ["QB", "RB", "WR", "TE"];
const posTop = (t, pos) => PLAYERS.filter(p => p.team === t && p.pos === pos).sort((a, b) => b.v - a.v).slice(0, TOPK[pos]).reduce((a, p) => a + p.v, 0);
TV.forEach(x => { x.pos = {}; POS.forEach(p => x.pos[p] = posTop(x.t, p));
  x.young = PLAYERS.filter(p => p.team === x.t && p.age && p.age <= 24).reduce((a, p) => a + p.v, 0);
  x.future = x.young + x.picks;
  x.wavg = x.players ? PLAYERS.filter(p => p.team === x.t).reduce((a, p) => a + p.age * p.v, 0) / x.players : 0; });
const posRank = {}; POS.forEach(p => { [...TV].sort((a, b) => b.pos[p] - a.pos[p]).forEach((x, i) => { (posRank[x.t] ??= {})[p] = i + 1; }); });
const half = Math.floor(NT / 2);
const nextOpp = (() => { const w = WEEKS.includes(LIVEWK) ? LIVEWK : WEEKS[WEEKS.length - 1]; const p = w != null && pairs(w).find(x => x.some(r => r[0] === ME)); return p && p[1] ? p[1][0] : RIDS.find(r => r !== ME); })();
const ANA = { a: ME, b: nextOpp, pa: null, pb: null };
const profile = x => { const s = [...TV].sort((p, q) => q.start - p.start).findIndex(y => y.t === x.t) + 1, f = [...TV].sort((p, q) => q.future - p.future).findIndex(y => y.t === x.t) + 1;
  return s <= half && f <= half ? "Strong now and later" : s <= half ? "Win-now contender" : f <= half ? "Built for later" : "Stuck in the middle"; };
const tip = document.createElement("div"); tip.className = "tip"; tip.hidden = true; document.body.appendChild(tip);
document.addEventListener("pointerover", e => { const t = e.target.closest("[data-tip]"); if (!t) { tip.hidden = true; return; } tip.textContent = t.dataset.tip; tip.hidden = false; });
document.addEventListener("pointermove", e => { if (!tip.hidden) { tip.style.left = Math.min(e.clientX + 12, innerWidth - 230) + "px"; tip.style.top = (e.clientY + 14) + "px"; } });
const median = a => { const s = a.slice().sort((x, y) => x - y), m = s.length / 2; return s.length % 2 ? s[Math.floor(m)] : (s[m - 1] + s[m]) / 2; };
function scatterSVG() {
  const W = 640, H = 380, m = { l: 56, r: 16, t: 16, b: 44 };
  const xs = TV.map(x => x.start), ys = TV.map(x => x.future);
  const x0 = Math.floor(Math.min(...xs) / 5000) * 5000, x1 = Math.max(x0 + 5000, Math.ceil(Math.max(...xs) / 5000) * 5000);
  const y0 = Math.floor(Math.min(...ys) / 10000) * 10000, y1 = Math.max(y0 + 10000, Math.ceil(Math.max(...ys) / 10000) * 10000);
  const X = v => m.l + (v - x0) / (x1 - x0) * (W - m.l - m.r), Y = v => H - m.b - (v - y0) / (y1 - y0) * (H - m.t - m.b);
  const medx = median(xs), medy = median(ys);
  let g = "";
  for (let v = x0; v <= x1; v += 5000) g += `<line class="grid" x1="${X(v)}" x2="${X(v)}" y1="${m.t}" y2="${H - m.b}"/><text x="${X(v)}" y="${H - m.b + 16}" text-anchor="middle">${v / 1000}k</text>`;
  for (let v = y0; v <= y1; v += 10000) g += `<line class="grid" x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end">${v / 1000}k</text>`;
  g += `<line x1="${X(medx)}" x2="${X(medx)}" y1="${m.t}" y2="${H - m.b}" stroke="var(--muted)" stroke-dasharray="4 4"/><line x1="${m.l}" x2="${W - m.r}" y1="${Y(medy)}" y2="${Y(medy)}" stroke="var(--muted)" stroke-dasharray="4 4"/>`;
  g += `<text x="${W - m.r - 4}" y="${m.t + 12}" text-anchor="end" class="tl">Strong now + later</text><text x="${m.l + 6}" y="${m.t + 12}" class="tl">Rebuilding</text><text x="${W - m.r - 4}" y="${H - m.b - 8}" text-anchor="end" class="tl">Win-now</text><text x="${m.l + 6}" y="${H - m.b - 8}" class="tl">Stuck</text>`;
  g += `<text x="${(W + m.l) / 2}" y="${H - 6}" text-anchor="middle">Win now: starting lineup value →</text><text transform="translate(14 ${(H - m.b + m.t) / 2}) rotate(-90)" text-anchor="middle">Future: age ≤24 + picks →</text>`;
  const order = [...TV].sort((a, b) => (a.t === ANA.a || a.t === ANA.b) - (b.t === ANA.a || b.t === ANA.b));
  order.forEach(x => { const c = x.t === ANA.a ? "a" : x.t === ANA.b ? "b" : ""; const cx = X(x.start), cy = Y(x.future);
    g += `<g data-tip="${esc(TEAMS[x.t])} · lineup ${fmt(x.start)} · future ${fmt(x.future)}"><circle cx="${cx}" cy="${cy}" r="14" fill="transparent"/><circle class="dot ${c}" cx="${cx}" cy="${cy}" r="${c ? 7 : 5}"/><text x="${cx + 9}" y="${cy - 7}" class="${c ? "tl" : ""}">${esc(ABBR[x.t])}</text></g>`; });
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Teams plotted by win-now value versus future value">${g}</svg>`;
}
function posBars() {
  const max = Math.max(1, ...TV.flatMap(x => POS.map(p => x.pos[p])));
  const A = TV.find(x => x.t === ANA.a), B = TV.find(x => x.t === ANA.b);
  return `<div class="pbar">${POS.map(p => `<div class="lbl">${p}</div><div class="bars">
    <div class="b" style="width:${A.pos[p] / max * 80}%;background:var(--ca)" data-tip="${esc(TEAMS[A.t])} ${p}: ${fmt(A.pos[p])} (${ord(posRank[A.t][p])} in league)"><span>${fmt(A.pos[p])} · ${ord(posRank[A.t][p])}</span></div>
    <div class="b" style="width:${B.pos[p] / max * 80}%;background:var(--cb)" data-tip="${esc(TEAMS[B.t])} ${p}: ${fmt(B.pos[p])} (${ord(posRank[B.t][p])} in league)"><span>${fmt(B.pos[p])} · ${ord(posRank[B.t][p])}</span></div></div>`).join("")}</div>`;
}
function playerOpts(sel) { return [...PLAYERS].sort((a, b) => b.v - a.v).map(p => `<option value="${p.id}" ${p.id === sel ? "selected" : ""}>${esc(p.n)} · ${p.pos} · ${fmt(p.v)}</option>`).join(""); }
const PRIME = { QB: 33, RB: 27, WR: 29, TE: 30 };
function pCard(p, cls) {
  const rk = PLAYERS.filter(x => x.pos === p.pos && x.v > p.v).length + 1; const yrs = Math.max(0, (PRIME[p.pos] || 30) - p.age);
  return `<div class="card ${cls}"><div class="name"><span class="pos">${p.pos}</span>${esc(p.n)}${INJTAG(p.inj)}</div><div class="sub">${esc(p.nfl)} · owned by ${esc(TEAMS[p.team])}</div><div class="big">${p.unr ? "&lt;350" : fmt(p.v)}</div>
  <div class="kv"><span>${p.pos} rank in league</span><span>${ord(rk)}</span></div>
  <div class="kv"><span>Age</span><span>${p.age || "–"}</span></div>
  <div class="kv"><span>Prime years left</span><span>~${yrs}</span></div>
  <div class="kv"><span>Roster spot</span><span>${{ start: "Starter", bench: "Bench", taxi: "Taxi", ir: "IR" }[p.slot]}</span></div></div>`;
}
function renderAna() {
  if (!ANA.pa) { const m = myPl.slice().sort((a, b) => b.v - a.v); ANA.pa = (m[0] || PLAYERS[0]).id; const ref = m[0] || PLAYERS[0]; ANA.pb = (PLAYERS.filter(p => p.team !== ME && p.pos === ref.pos).sort((a, b) => Math.abs(a.v - ref.v) - Math.abs(b.v - ref.v))[0] || PLAYERS[1]).id; }
  const A = TV.find(x => x.t === ANA.a), B = TV.find(x => x.t === ANA.b), ra = REC.find(r => r[0] === ANA.a), rb = REC.find(r => r[0] === ANA.b);
  const opt = cur => Object.entries(TEAMS).map(([k, n]) => `<option value="${k}" ${+k === cur ? "selected" : ""}>${esc(n)}</option>`).join("");
  const row = (label, va, vb, f, hiGood = true) => { const w = va === vb ? 0 : (va > vb) === hiGood ? 1 : 2; return `<tr><td>${label}</td><td class="n ${w === 1 ? "win" : ""}">${f(va)}</td><td class="n ${w === 2 ? "win" : ""}">${f(vb)}</td></tr>`; };
  const pa = PLAYERS.find(p => p.id === ANA.pa), pb = PLAYERS.find(p => p.id === ANA.pb);
  const diff = pa.v - pb.v, hi = Math.max(pa.v, pb.v, 1);
  $("#ana").innerHTML = `
  <div><h2>League landscape</h2><p class="note">Every team by how good it is now (x) versus how much young talent and pick value it holds (y). Dashed lines are the league medians. Hover a dot for numbers.</p></div>
  <div class="chartbox">${scatterSVG()}</div>
  <div><h2>Team vs team</h2><p class="note">Starts with you against this week's opponent.</p><div class="pair">
    <div><label class="note" for="ana-a"><span class="sw" style="background:var(--ca)"></span>Team A</label><select id="ana-a">${opt(ANA.a)}</select></div>
    <div><label class="note" for="ana-b"><span class="sw" style="background:var(--cb)"></span>Team B</label><select id="ana-b">${opt(ANA.b)}</select></div></div></div>
  <div class="tbl"><table class="cmp"><thead><tr><th></th><th class="n"><span class="sw" style="background:var(--ca)"></span>${esc(ABBR[ANA.a])}</th><th class="n"><span class="sw" style="background:var(--cb)"></span>${esc(ABBR[ANA.b])}</th></tr></thead><tbody>
    <tr><td>Profile</td><td class="n">${profile(A)}</td><td class="n">${profile(B)}</td></tr>
    <tr><td>Record</td><td class="n ${ra[1] > rb[1] ? "win" : ""}">${ra[1]}-${ra[2]}</td><td class="n ${rb[1] > ra[1] ? "win" : ""}">${rb[1]}-${rb[2]}</td></tr>
    ${row("Points for", ra[3], rb[3], v => v.toFixed(1))}
    ${row("Total value", A.total, B.total, fmt)}
    ${row("Starting lineup value", A.start, B.start, fmt)}
    ${row("Bench + taxi + IR value", A.players - A.start, B.players - B.start, fmt)}
    ${row("Pick value", A.picks, B.picks, fmt)}
    ${row("Value in players 24 or younger", A.young, B.young, fmt)}
    ${row("Value-weighted age", A.wavg, B.wavg, v => v.toFixed(1), false)}
  </tbody></table></div>
  <div><h2>Positional strength</h2><p class="note">Value of each team's top ${Object.entries(TOPK).map(([p, k]) => k + " " + p + "s").join(", ")} (a full superflex lineup), with league rank.</p></div>
  <div class="chartbox">${posBars()}</div>
  <div><h2>Positional ranks, all teams</h2><p class="note">1 = strongest in the league. Darker is better.</p></div>
  <div class="tbl"><table class="heat"><thead><tr><th>Team</th>${POS.map(p => `<th class="n" style="text-align:center">${p}</th>`).join("")}<th>Profile</th></tr></thead><tbody>
  ${[...TV].sort((a, b) => b.total - a.total).map(x => `<tr class="${x.t === ME ? "me" : ""}"><td>${esc(TEAMS[x.t])}</td>${POS.map(p => { const r = posRank[x.t][p], al = (NT + 1 - r) / NT; return `<td class="c" style="background:rgba(var(--heat),${(al * 0.85).toFixed(2)});color:${al > 0.55 ? "var(--bg)" : "var(--fg)"}" data-tip="${fmt(x.pos[p])} at ${p}">${r}</td>`; }).join("")}<td class="sub">${profile(x)}</td></tr>`).join("")}
  </tbody></table></div>
  <div><h2>Player vs player</h2><div class="pair">
    <select id="pl-a" aria-label="First player">${playerOpts(ANA.pa)}</select>
    <select id="pl-b" aria-label="Second player">${playerOpts(ANA.pb)}</select></div></div>
  <div class="pc">${pCard(pa, "")}${pCard(pb, "b")}</div>
  <p class="note">${diff === 0 ? "Same value." : `<strong>${esc((diff > 0 ? pa : pb).n)}</strong> is worth ${fmt(Math.abs(diff))} more (${(Math.abs(diff) / hi * 100).toFixed(0)}% of the higher value).`} "Prime years left" assumes typical fantasy peaks: RB through 27, WR 29, TE 30, QB 33.</p>`;
}
$("#ana").addEventListener("change", e => { const id = e.target.id;
  if (id === "ana-a") ANA.a = +e.target.value; else if (id === "ana-b") ANA.b = +e.target.value;
  else if (id === "pl-a") ANA.pa = e.target.value; else if (id === "pl-b") ANA.pb = e.target.value; else return;
  const y = scrollY; renderAna(); scrollTo(0, y); });

// ---------- Rookie draft ----------
const BLAB = { bbgg: "The Big Board", clutch: "Clutch", pfk: "Play For Keeps", ftp: "FantasyTrade.pro" };
const MYROOK = PICKS.filter(p => p.team === ME && p.season === S0).map(p => ({ ...p, slot: projSlot(p.orig), overall: (p.round - 1) * NT + projSlot(p.orig) })).sort((a, b) => a.overall - b.overall);
let shortlist = new Set(); try { shortlist = new Set(JSON.parse(localStorage.getItem("shortlist-" + ME) || "[]")); } catch (e) { /* no storage */ }
let rookPos = "ALL";
function renderRook() {
  if (!PROSPECTS || String(PROSPECTS.draftClass) !== S0) {
    $("#rook").innerHTML = `<div><h2>Your ${S0} rookie picks</h2></div><div class="pk">${MYROOK.map(k => `<div class="stat"><div class="v">${slotLbl(k.round, k.slot)}</div><div class="k">${k.via ? "via " + esc(k.via) : "Own pick"} · KTC ${fmt(k.dyn)}</div></div>`).join("") || '<p class="note">No picks in this draft.</p>'}</div><p class="note">The ${S0} prospect board hasn't been added yet.</p>`;
    return;
  }
  const researched = PROSPECTS.researchedAt ? new Date(PROSPECTS.researchedAt + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : PROSPECTS.asOf;
  const log0 = (PROSPECTS.researchLog || [])[0];
  const latest = log0 || (PROSPECTS.removed || []).length ? `<div class="flags">${log0 && log0.summary ? `<div class="flag info"><strong>Latest research, ${esc(log0.date)}</strong><span>${esc(log0.summary)}</span></div>` : ""}${(PROSPECTS.removed || []).length ? `<div class="flag"><strong>Off the board</strong><span>${PROSPECTS.removed.slice(0, 6).map(r => `${esc(r.name)} (${esc(r.reason)}, ${esc(r.date)})`).join("; ")}</span></div>` : ""}</div>` : "";
  const board = PROSPECTS.PROS.map((p, i) => ({ rk: i + 1, n: p[0], pos: p[1], sch: p[2], v: p[3], pff: p[4], ds: p[5], flag: p[6], note: p[7], alt: p[8], ex: p[9] || {}, ns: p[10] || 0 }));
  const near = r => MYROOK.filter(k => Math.abs(k.overall - r) <= 1);
  const win = r => near(r).map(k => slotLbl(k.round, k.slot));
  const gold = r => near(r).some(k => k.round <= 2);
  const list = board.filter(p => rookPos === "ALL" || (rookPos === "STAR" ? shortlist.has(p.n) : p.pos === rookPos));
  const posCount = POS.map(p => [p, board.filter(x => x.pos === p).length]);
  const firsts = MYROOK.filter(k => k.round === 1);
  const summary = MYROOK.length ? `You hold ${MYROOK.length} pick${MYROOK.length === 1 ? "" : "s"} in the ${S0} draft${firsts.length ? `, including ${firsts.length === 1 ? "a first" : firsts.length + " firsts"} (${firsts.map(k => `${slotLbl(1, k.slot)}${k.via ? " via " + esc(k.via) : ""}`).join(", ")})` : ", but no first-rounder"}.` : `You don't hold any ${S0} picks right now.`;
  $("#rook").innerHTML = `
  <div><h2>Your ${S0} rookie picks</h2><p class="note">Projected with the league's rule: teams that miss the playoffs pick 1–${NT - PO} by lowest Max PF, then playoff teams ${NT - PO + 1}–${NT} by record. Based on current standings and Max PF, so slots will move.</p></div>
  <div class="pk">${MYROOK.map(k => { const b = board[k.overall - 1]; return `<div class="stat"><div class="v">${slotLbl(k.round, k.slot)}</div><div class="k">${k.via ? "via " + esc(k.via) : "Own pick"} · KTC ${fmt(k.dyn)}</div><div class="sub">${b ? "Board range: " + esc(b.n) : "Past the top of this board"}</div></div>`; }).join("") || '<p class="note">No picks in this draft.</p>'}</div>
  <div class="flags">
    <div class="flag info"><strong>${MYROOK.length ? "Your draft capital" : "No picks yet"}</strong><span>${summary}</span></div>
    <div class="flag"><strong>Underclassmen can return to school</strong><span>Prospects tagged "may return" are draft-eligible but haven't committed. Final early-entry decisions come in January, so this board will shrink.</span></div>
  </div>
  <div><h2>${S0} prospect board</h2><p class="note">${PROSPECTS.boardNote} Gold rows sit within one pick of your projected 1st- and 2nd-round slots; "in range" tags cover every round. Tap ★ to shortlist; your shortlist stays on this device.</p><p class="note">Source versions in use: ${Object.entries({ bbgg: "The Big Board", pfk: "Play For Keeps", clutch: "Clutch Dynasty", ftp: "FantasyTrade.pro", ds: "Draft Sharks", dn: "Dynasty Nerds", kiper: "Mel Kiper" }).filter(([k]) => PROSPECTS.sourceVersions?.[k]).map(([k, l]) => `${l} (${esc(PROSPECTS.sourceVersions[k])})`).join(", ") || "see sources below"}, plus KeepTradeCut devy values.</p><p class="note">Updated nightly: KTC devy values as of ${esc(PROSPECTS.ktcAt || PROSPECTS.asOf)}; news, injury flags and the other boards last researched ${esc(researched)}. The order is recomputed every night from each source's ranks.</p></div>
  ${latest}
  <div class="filters" role="group" aria-label="Position filter">${[["ALL", "All " + board.length], ...posCount.map(([p, c]) => [p, p + " " + c]), ["STAR", "★ Shortlist " + shortlist.size]].map(([k, l]) => `<button data-pos="${k}" aria-pressed="${rookPos === k}">${l}</button>`).join("")}</div>
  <div class="grp">${list.map(p => { const w = win(p.rk); const div = rookPos === "ALL" && (p.rk - 1) % NT === 0 ? `<h3><span>Round ${(p.rk - 1) / NT + 1} range</span><span>${p.rk}–${Math.min(p.rk + NT - 1, board.length)}</span></h3>` : ""; return `${div}<div class="prospect ${gold(p.rk) ? "win" : ""}"><div class="rk">${p.rk}</div>
    <div class="name"><span class="pos">${p.pos}</span>${esc(p.n)}${p.flag ? ` <span class="tag ${p.flag === "Injury" || p.flag === "Off-field" ? "bad" : p.flag === "Stock up" || p.flag === "Declared" ? "good" : "warn"}">${esc(p.flag)}</span>` : ""}${w.length ? ` <span class="tag mut">in range ${w.join(", ")}</span>` : ""}<div class="sub">${esc(p.sch)}${p.v ? ` · KTC ${fmt(p.v)}` : ""}${p.ds ? ` · Draft Sharks #${p.ds}` : ""}${p.alt ? ` · Dynasty Nerds #${p.alt}` : ""}${Object.entries(p.ex).map(([k, r]) => ` · ${BLAB[k] || k} #${r}`).join("")}${p.pff ? ` · Kiper #${p.pff}` : ""}${p.ns ? ` · ${p.ns} source${p.ns === 1 ? "" : "s"}` : ""}</div></div>
    <button class="star" data-star="${esc(p.n)}" aria-pressed="${shortlist.has(p.n)}" aria-label="Shortlist ${esc(p.n)}">★</button>
    <div class="nt">${esc(p.note)}</div></div>`; }).join("") || '<div class="prospect"><div></div><div class="sub">Nothing here yet. Tap ★ on a prospect to add them.</div></div>'}</div>
  <div><h2>${PROSPECTS.watchClass} class watch list</h2><p class="note">Highly valued devy players who aren't draft-eligible until ${PROSPECTS.watchClass}.</p></div>
  <div class="chips">${PROSPECTS.WATCH.map(w => `<span class="chip">${w[1]} ${esc(w[0])} · ${esc(w[2])} · ${fmt(w[3])}</span>`).join("")}</div>
  ${(PROSPECTS.researchLog || []).some(l => l.sources?.length) ? `<p class="note">Recent nightly research sources: ${PROSPECTS.researchLog.flatMap(l => l.sources || []).slice(0, 20).filter(x => /^https:\/\//.test(x.url)).map(x => `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title)}</a>`).join(", ")}.</p>` : ""}
  ${PROSPECTS.sourcesHtml ? `<p class="note">Original board sources: ${PROSPECTS.sourcesHtml}</p>` : ""}`;
}
$("#rook").addEventListener("click", e => {
  const f = e.target.closest("[data-pos]"); if (f) { rookPos = f.dataset.pos; renderRook(); return; }
  const s = e.target.closest("[data-star]"); if (s) { const n = s.dataset.star; shortlist.has(n) ? shortlist.delete(n) : shortlist.add(n); try { localStorage.setItem("shortlist-" + ME, JSON.stringify([...shortlist])); } catch (e) { /* no storage */ } renderRook(); }
});

// ---------- Scoreboard ----------
let scoreWk = WEEKS.includes(LIVEWK) ? LIVEWK : WEEKS[WEEKS.length - 1];
const REGWEEKS = WEEKS.filter(w => w < (M.playoffStart || 15));
const SEASON = {}; RIDS.forEach(t => SEASON[t] = { w: 0, l: 0, ti: 0, pf: 0, pa: 0, apW: 0, apL: 0, hi: 0, scores: {} });
REGWEEKS.filter(w => w < LIVEWK).forEach(w => { const rows = MU[w];
  pairs(w).forEach(([a, b]) => { if (!b) return; [[a, b], [b, a]].forEach(([x, y]) => { const s = SEASON[x[0]]; s.pf += x[2]; s.pa += y[2]; x[2] > y[2] ? s.w++ : x[2] < y[2] ? s.l++ : s.ti++; }); });
  rows.forEach(r => { const s = SEASON[r[0]]; s.scores[w] = r[2]; s.hi = Math.max(s.hi, r[2]); rows.forEach(o => { if (o !== r) { r[2] > o[2] ? s.apW++ : r[2] < o[2] ? s.apL++ : 0; } }); }); });
WEEKS.filter(w => w >= LIVEWK || w >= (M.playoffStart || 15)).forEach(w => MU[w].forEach(r => { if (SEASON[r[0]]) SEASON[r[0]].scores[w] = r[2]; }));
const FINAL = REGWEEKS.filter(w => w < LIVEWK).length;
function lineupCol(r) { return (r[3] || []).map((id, i) => { const nm = NAMES[id], pts = (r[4] || [])[i] ?? 0;
  return `<div class="lu ${pts >= 20 ? "hot" : pts === 0 ? "zero" : ""}"><span class="s">${SLOTS[i] || ""}</span><span class="p">${nm ? esc(nm[0]) : "Empty"}${nm ? ` <span class="sub">${nm[1]}</span>` : ""}</span><span class="v">${pts.toFixed(1)}</span></div>`; }).join(""); }
function renderScore() {
  if (!WEEKS.length) { $("#score").innerHTML = `<div><h2>Scoreboard</h2><p class="note">No games yet this season.</p></div>`; return; }
  const live = scoreWk === LIVEWK, ps = pairs(scoreWk), all = (MU[scoreWk] || []).map(r => r[2]);
  const hi = Math.max(...all), lo = Math.min(...all), hiT = MU[scoreWk].find(r => r[2] === hi)[0];
  const card = ([a, b]) => { const side = (r, o) => `<div class="side ${!live && o && r[2] > o[2] ? "w" : !live && o && r[2] < o[2] ? "l" : ""}"><span class="tn">${esc(TEAMS[r[0]])}</span><span class="pts">${r[2].toFixed(2)}</span></div>`;
    const mine = a[0] === ME || (b && b[0] === ME);
    return `<details class="mu ${mine ? "mine" : ""}" ${mine ? "open" : ""}><summary>${side(a, b)}${b ? side(b, a) : ""}<span class="more">Show lineups</span></summary>${b ? `<div class="lineups"><div>${lineupCol(a)}</div><div>${lineupCol(b)}</div></div>` : ""}</details>`; };
  const rows = Object.entries(SEASON).map(([t, s]) => ({ t: +t, ...s, exp: s.apW / Math.max(1, s.apW + s.apL) * FINAL })).sort((a, b) => b.w - a.w || b.pf - a.pf);
  $("#score").innerHTML = `
  <div><h2>Week ${scoreWk}${scoreWk >= (M.playoffStart || 15) ? " · playoffs" : ""} ${live ? '<span class="live">In progress</span>' : ""}</h2><p class="note">${live ? `Scores as of the last nightly pull (${esc(M.stamp)}). The site updates once a day at 11:59 PM CT; use the Sleeper app for live scoring.` : `Final. Tap a matchup to see both lineups.`}</p></div>
  <div class="filters" role="group" aria-label="Week">${WEEKS.map(w => `<button data-wk="${w}" aria-pressed="${w === scoreWk}">Wk ${w}${w === LIVEWK ? " •" : ""}</button>`).join("")}</div>
  <div class="mus">${ps.map(card).join("")}</div>
  <p class="note">${live ? "Leading" : "Top"} score: ${esc(TEAMS[hiT])}, ${hi.toFixed(2)}. Week average ${(all.reduce((a, b) => a + b, 0) / all.length).toFixed(1)}, low ${lo.toFixed(2)}.</p>
  <div><h2>Season results</h2><p class="note">Regular season, through ${FINAL} final week${FINAL === 1 ? "" : "s"}. All-play is a team's record if it had played every team every week; luck is actual wins minus the wins that all-play record would expect.</p></div>
  <div class="tbl"><table><thead><tr><th>Team</th><th class="n">W-L</th><th class="n">All-play</th><th class="n">Luck</th><th class="n">PF</th><th class="n">PA</th><th class="n">Avg</th><th class="n">High</th></tr></thead><tbody>
  ${rows.map(s => { const luck = s.w - s.exp; return `<tr class="${s.t === ME ? "me" : ""}"><td>${esc(TEAMS[s.t])}</td><td class="n">${s.w}-${s.l}${s.ti ? "-" + s.ti : ""}</td><td class="n">${s.apW}-${s.apL}</td><td class="n" style="color:${luck >= 0.75 ? "var(--ok)" : luck <= -0.75 ? "var(--bad)" : "inherit"}">${luck > 0 ? "+" : ""}${luck.toFixed(1)}</td><td class="n">${s.pf.toFixed(1)}</td><td class="n">${s.pa.toFixed(1)}</td><td class="n">${(s.pf / Math.max(1, FINAL)).toFixed(1)}</td><td class="n">${s.hi.toFixed(1)}</td></tr>`; }).join("")}
  </tbody></table></div>
  <div><h2>Weekly scores</h2><p class="note">Darker means a higher score that week, relative to the league.${WEEKS.includes(LIVEWK) ? ` Week ${LIVEWK} is in progress.` : ""}</p></div>
  <div class="tbl"><table class="wk heat"><thead><tr><th>Team</th>${WEEKS.map(w => `<th class="n" style="text-align:center">${w}${w === LIVEWK ? "*" : ""}</th>`).join("")}</tr></thead><tbody>
  ${rows.map(s => `<tr class="${s.t === ME ? "me" : ""}"><td>${esc(TEAMS[s.t])}</td>${WEEKS.map(w => { const v = s.scores[w]; if (v == null) return '<td class="c">–</td>'; const ws = MU[w].map(r => r[2]), mn = Math.min(...ws), mx = Math.max(...ws), al = (v - mn) / Math.max(1, mx - mn); return `<td class="c" style="background:rgba(var(--heat),${(al * 0.8).toFixed(2)});color:${al > 0.6 ? "var(--bg)" : "var(--fg)"}" data-tip="${esc(TEAMS[s.t])}, week ${w}: ${v.toFixed(2)}">${v.toFixed(1)}</td>`; }).join("")}</tr>`).join("")}
  </tbody></table></div>`;
}
$("#score").addEventListener("click", e => { const b = e.target.closest("[data-wk]"); if (b) { scoreWk = +b.dataset.wk; renderScore(); } });

// ---------- Value movers ----------
const HIST = HISTORY.snapshots || [];
const MV = { base: null };
function renderMovers() {
  const el = $("#movers"), last = HIST.length - 1;
  if (HIST.length < 2) { el.innerHTML = `<div><h2>Value movers</h2><p class="note">Only one KTC snapshot so far. Movers appear after the next nightly pull with new KTC values.</p></div>`; return; }
  if (MV.base === null) { const target = new Date(HIST[last].date); target.setDate(target.getDate() - 7); const t = target.toISOString().slice(0, 10); let b = 0; HIST.forEach((h, i) => { if (i < last && h.date <= t) b = i; }); MV.base = b; }
  const B = HIST[MV.base], C = HIST[last];
  const mv = PLAYERS.filter(p => !p.unr).map(p => ({ p, was: B.v[p.sid], now: C.v[p.sid] })).filter(x => x.was != null && x.now != null).map(x => ({ ...x, d: x.now - x.was }));
  const fmtD = d => (d > 0 ? "+" : d < 0 ? "−" : "±") + fmt(Math.abs(d));
  const row = (x, team = true) => `<div class="mvr"><span class="name"><span class="pos">${x.p.pos}</span>${esc(x.p.n)}</span><span class="d ${x.d > 0 ? "up" : x.d < 0 ? "dn" : ""}">${fmtD(x.d)}</span><span class="sub">${team ? esc(TEAMS[x.p.team]) + " · " : ""}${fmt(x.was)} → ${fmt(x.now)}${x.was ? ` (${x.d > 0 ? "+" : ""}${(x.d / x.was * 100).toFixed(1)}%)` : ""}</span></div>`;
  const ups = mv.filter(x => x.d > 0).sort((a, b) => b.d - a.d), dns = mv.filter(x => x.d < 0).sort((a, b) => a.d - b.d);
  const teams = RIDS.map(t => { const m = mv.filter(x => x.p.team === t); return { t, net: m.reduce((a, x) => a + x.d, 0), up: m.filter(x => x.d > 0).sort((a, b) => b.d - a.d), dn: m.filter(x => x.d < 0).sort((a, b) => a.d - b.d) }; }).sort((a, b) => (b.t === ME) - (a.t === ME) || b.net - a.net);
  const netRank = [...teams].sort((a, b) => b.net - a.net).map(x => x.t);
  const lbl = h => `${esc(h.label)}${h.week ? ` (week ${h.week})` : ""}`;
  const opts = HIST.slice(0, last).map((h, i) => `<option value="${i}" ${i === MV.base ? "selected" : ""}>${lbl(h)}</option>`).reverse().join("");
  const card = x => `<div class="grp" ${x.t === ME ? 'style="border-color:var(--accent)"' : ""}><h3><span>${esc(TEAMS[x.t])}</span><span class="${x.net > 0 ? "up" : x.net < 0 ? "dn" : ""}">${fmtD(x.net)} · ${ord(netRank.indexOf(x.t) + 1)}</span></h3>
    <div class="mvh">Risers</div>${x.up.slice(0, 3).map(r => row(r, false)).join("") || '<div class="mvr"><span class="sub">No risers</span></div>'}
    <div class="mvh">Fallers</div>${x.dn.slice(0, 3).map(r => row(r, false)).join("") || '<div class="mvr"><span class="sub">No fallers</span></div>'}</div>`;
  const mine = teams.find(x => x.t === ME);
  el.innerHTML = `<div><h2>Value movers</h2><p class="note">KTC superflex value change for every rostered player between two dates, grouped by the team that rosters him now. A snapshot is saved every night, so you can compare against any earlier day. Picks and players KTC doesn't rank are left out.</p></div>
  <div class="pair"><div><label class="note" for="mv-base">Compare from</label><select id="mv-base">${opts}</select></div><div><span class="note">to</span><div style="padding:8px 0;font-weight:600">${lbl(C)}</div></div></div>
  <div class="stats"><div class="stat"><div class="v ${mine.net > 0 ? "up" : mine.net < 0 ? "dn" : ""}">${fmtD(mine.net)}</div><div class="k">Your roster's net change · ${ord(netRank.indexOf(ME) + 1)} of ${NT}</div></div>
    <div class="stat"><div class="v">${mine.up[0] ? fmtD(mine.up[0].d) : "–"}</div><div class="k">Your top riser${mine.up[0] ? ": " + esc(mine.up[0].p.n) : ""}</div></div>
    <div class="stat"><div class="v">${mine.dn[0] ? fmtD(mine.dn[0].d) : "–"}</div><div class="k">Your top faller${mine.dn[0] ? ": " + esc(mine.dn[0].p.n) : ""}</div></div></div>
  <div class="pair"><div class="grp"><h3><span>Biggest risers, league</span></h3>${ups.slice(0, 5).map(r => row(r)).join("") || '<div class="mvr"><span class="sub">None</span></div>'}</div>
    <div class="grp"><h3><span>Biggest fallers, league</span></h3>${dns.slice(0, 5).map(r => row(r)).join("") || '<div class="mvr"><span class="sub">None</span></div>'}</div></div>
  <div><h2>By team</h2><p class="note">Net is the sum of every rostered player's change, with the team's rank (1st = gained the most).</p></div>
  <div class="tbl"><table><thead><tr><th>Team</th><th class="n">Net</th><th>Biggest riser</th><th>Biggest faller</th></tr></thead><tbody>
  ${[...teams].sort((a, b) => b.net - a.net).map(x => `<tr class="${x.t === ME ? "me" : ""}"><td>${esc(TEAMS[x.t])}</td><td class="n ${x.net > 0 ? "up" : x.net < 0 ? "dn" : ""}">${fmtD(x.net)}</td><td>${x.up[0] ? `${esc(x.up[0].p.n)} <span class="up">${fmtD(x.up[0].d)}</span>` : "–"}</td><td>${x.dn[0] ? `${esc(x.dn[0].p.n)} <span class="dn">${fmtD(x.dn[0].d)}</span>` : "–"}</td></tr>`).join("")}
  </tbody></table></div>
  <div class="mvs">${teams.map(card).join("")}</div>
  <p class="note">${mv.length} players compared. Players new to a roster count for their current team. Values that KTC didn't change between the two dates show as ±0.</p>`;
}
$("#movers").addEventListener("change", e => { if (e.target.id === "mv-base") { MV.base = +e.target.value; renderMovers(); } });

renderValues(); renderAna(); renderRook(); renderScore(); renderMovers();

// tabs
const TABS = ["roster", "score", "ana", "rook", "values", "movers", "stand", "picks"];
const show = id => { document.querySelectorAll("nav button[data-tab]").forEach(x => x.setAttribute("aria-selected", x.dataset.tab === id)); TABS.forEach(t => $("#" + t).hidden = t !== id); try { localStorage.setItem("tab", id); } catch (e) { /* no storage */ } };
document.querySelectorAll("nav button[data-tab]").forEach(b => b.addEventListener("click", () => show(b.dataset.tab)));
try { const h = location.hash.slice(1), t = TABS.includes(h) ? h : localStorage.getItem("tab"); if (t && TABS.includes(t)) show(t); } catch (e) { /* no storage */ }
}
