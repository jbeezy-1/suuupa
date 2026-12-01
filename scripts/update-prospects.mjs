// Nightly rookie board update.
//
// 1. KeepTradeCut devy values (free, every night): refreshes each prospect's KTC value and the watch list.
// 2. Research (optional, needs ANTHROPIC_API_KEY): Claude searches the web for injuries, early-entry
//    decisions, risers and fallers, and newer versions of the ranking boards, and returns structured updates.
// 3. Re-rank (every night): the board order is recomputed from each source's ranks, so it stays reproducible.
//
// Usage: node scripts/update-prospects.mjs

import fs from "node:fs/promises";
import path from "node:path";
import { ROOT, DATA, readJSON, norm, fetchKTCPages, sfValue, DAY_LABEL, SHORT_DAY, YMD } from "./lib.mjs";

const log = (...a) => console.log("[prospects]", ...a);
const FILE = path.join(DATA, "prospects.json");
const POS = ["QB", "RB", "WR", "TE"];
const BOARDS = ["bbgg", "clutch", "pfk", "ftp"]; // the extra boards kept in field 9
const FLAGS = ["", "Injury", "Banged up", "May return", "Off-field", "Declared", "Stock up", "Stock down"];
// tuple fields: [name, pos, school, ktcDevy, kiperRank, draftSharksRank, flag, note, dynastyNerdsRank, {board: rank}, sourceCount]

const cfg = await readJSON(path.join(ROOT, "config.json"), {});
const R = { enabled: true, model: "claude-opus-5-5", effort: "medium", everyNDays: 1, maxSearches: 12, maxFetches: 8, ...(cfg.research || {}) };
const board = await readJSON(FILE, null);
const league = await readJSON(path.join(DATA, "league.json"), null);
if (!board) { log("No data/prospects.json; nothing to update."); process.exit(0); }

const classYear = Number(league?.tracker?.SEASONS?.[0] || board.draftClass);
const byName = () => new Map(board.PROS.map(p => [norm(p[0]), p]));
const changes = [];

// A new rookie class: start a fresh board (research fills it, KTC seeds it).
if (classYear !== Number(board.draftClass)) {
  log(`Draft class moved from ${board.draftClass} to ${classYear}; starting a new board.`);
  board.previous = { draftClass: board.draftClass, asOf: board.asOf, top: board.PROS.slice(0, 24).map(p => p[0]) };
  board.PROS = []; board.WATCH = []; board.draftClass = classYear; board.watchClass = classYear + 1;
  board.boardNote = `The ${classYear} board is being rebuilt nightly from KeepTradeCut devy values and the research step's sources.`;
  board.sourcesHtml = "";
  changes.push(`started a new ${classYear} board`);
}

// ---------- 1. KTC devy values ----------
let ktcOK = false;
try {
  const list = (await fetchKTCPages("https://keeptradecut.com/devy-rankings?filters=QB|WR|RB|TE&format=2"))
    .map(p => ({ name: p.playerName, pos: p.position, school: p.team || p.college || "", value: sfValue(p),
      year: Number(p.draftYear ?? p.devyDraftYear ?? p.draftClass ?? p.class ?? NaN) }))
    .filter(p => p.name && Number.isFinite(p.value));
  if (list.length > 40) {
    ktcOK = true;
    const k = new Map(list.map(x => [norm(x.name), x]));
    let moved = 0;
    for (const p of board.PROS) { const x = k.get(norm(p[0])); if (x && Math.round(x.value) !== p[3]) { p[3] = Math.round(x.value); moved++; } }
    for (const w of board.WATCH) { const x = k.get(norm(w[0])); if (x) w[3] = Math.round(x.value); }
    // when KTC says which class a player is in, add highly valued players the board is missing
    const withYear = list.filter(x => Number.isFinite(x.year));
    if (withYear.length > list.length / 2) {
      const have = byName();
      // only players KTC values like a top-40 prospect on this board, and at least 3,000
      const vals = board.PROS.map(p => p[3] || 0).sort((a, b) => b - a), floor = Math.max(3000, vals[39] || 0);
      for (const x of withYear.filter(x => x.year === classYear && POS.includes(x.pos) && x.value >= floor && !have.has(norm(x.name)))) {
        board.PROS.push([x.name, x.pos, x.school, Math.round(x.value), null, null, "", `Added from KeepTradeCut's devy rankings on ${SHORT_DAY}; not yet ranked by the other boards.`, null, {}, 1]);
        changes.push(`added ${x.name} (KTC)`);
      }
      const nextClass = withYear.filter(x => x.year === classYear + 1 && POS.includes(x.pos)).sort((a, b) => b.value - a.value).slice(0, 10);
      if (nextClass.length >= 5) board.WATCH = nextClass.map(x => [x.name, x.pos, x.school, Math.round(x.value)]);
    }
    log(`KTC devy: ${list.length} players, ${moved} board values changed.`);
    if (moved) changes.push(`${moved} KTC devy values moved`);
  } else log("KTC devy returned too few players; keeping previous values.");
} catch (e) { log("KTC devy fetch failed:", e.message); }

// ---------- 2. Research ----------
const lastResearch = board.researchedAt ? new Date(board.researchedAt + "T12:00:00Z") : null;
const daysSince = lastResearch ? (new Date(YMD + "T12:00:00Z") - lastResearch) / 864e5 : Infinity;
if (!process.env.ANTHROPIC_API_KEY) log("ANTHROPIC_API_KEY not set; skipping the research step (notes, flags and other boards stay as they are).");
else if (!R.enabled) log("Research turned off in config.json.");
else if (daysSince < R.everyNDays) log(`Researched ${daysSince} day(s) ago; next research in ${R.everyNDays - daysSince} day(s).`);
else {
  try { await research(); } catch (e) { log("Research step failed; keeping the board as it was:", e.message); }
}

// ---------- 3. Re-rank ----------
rerank();
board.asOf = DAY_LABEL;
board.ktcAt = ktcOK ? DAY_LABEL : board.ktcAt || null;
await fs.writeFile(FILE, JSON.stringify(board, null, 1) + "\n");
log(changes.length ? "Changes: " + changes.join("; ") : "No changes besides re-ranking.");

// Consensus: each player's average rank across the sources that rank him. A board deep enough to have ranked him
// but that left him off counts as one spot past its last pick. Mel Kiper's top 25 gives a one-spot bump.
// Players no source ranks keep their place relative to the player above them.
function rerank() {
  const P = board.PROS;
  const ktcOrder = [...P].filter(p => p[3]).sort((a, b) => b[3] - a[3]);
  const ktcRank = new Map(ktcOrder.map((p, i) => [p, i + 1]));
  const SRC = [p => ktcRank.get(p), p => p[5], p => p[8], ...BOARDS.map(b => p => p[9]?.[b])];
  const depth = SRC.map(f => Math.max(0, ...P.map(f).filter(Boolean)));
  let prev = 0;
  const scored = P.map(p => {
    const r = SRC.map(f => f(p)), have = r.filter(Boolean);
    p[10] = have.length + (p[4] ? 1 : 0);
    if (!have.length) { prev += 0.001; return { p, s: prev }; }
    const mean = have.reduce((a, b) => a + b, 0) / have.length;
    const all = [...have]; r.forEach((x, i) => { if (!x && depth[i] >= mean) all.push(depth[i] + 1); });
    let s = all.reduce((a, b) => a + b, 0) / all.length;
    if (p[4] && p[4] <= 25) s -= 1;
    prev = s; return { p, s };
  });
  board.PROS = scored.sort((a, b) => a.s - b.s).map(x => x.p);
}

async function research() {
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const client = new Anthropic();
  const fresh = board.PROS.length === 0;
  const lines = board.PROS.slice(0, 90).map((p, i) => {
    const ranks = [p[5] && `DS ${p[5]}`, p[8] && `DN ${p[8]}`, p[4] && `Kiper ${p[4]}`, ...BOARDS.filter(b => p[9]?.[b]).map(b => `${b} ${p[9][b]}`)].filter(Boolean).join(", ");
    return `${i + 1}. ${p[0]} | ${p[1]} | ${p[2]} | flag: ${p[6] || "none"} | ranks: ${ranks || "none"} | latest note: ${String(p[7]).slice(-280)}`;
  }).join("\n");

  const system = `You keep a dynasty fantasy football rookie board up to date for a 12-team superflex PPR league. The board covers players eligible for the ${classYear} NFL draft (three years removed from high school). Today is ${DAY_LABEL}.

Sources the board tracks, with their keys: Draft Sharks superflex rookie rankings (ds), Dynasty Nerds rookie big board (dn), Mel Kiper's big board (kiper, overall NFL rank), The Big Board superflex rookie rankings at thebigboard.gg (bbgg), Clutch Dynasty superflex rookie rankings (clutch), Play For Keeps rookie rankings (pfk), FantasyTrade.pro superflex rookie rankings (ftp). The board last used these source versions: ${board.sourceVersions ? JSON.stringify(board.sourceVersions) : "see the dates in the board note"}.

Write in plain language for league mates. Paraphrase everything in your own words and never quote more than a short phrase from any source.`;

  const task = fresh
    ? `There is no ${classYear} board yet. Build one: find the current ${classYear} superflex rookie rankings from the sources above (as many as have published one), and report the top 60 fantasy-relevant QB/RB/WR/TE prospects with each source's rank, school, and a one- or two-sentence scouting note.`
    : `Here is the current board (rank. name | pos | school | flag | source ranks | end of latest note):\n${lines}\n\nFind what has changed for these prospects in roughly the last week: injuries and returns from injury, announcements that a player is entering the draft or returning to school, transfers, suspensions or off-field issues, and notable risers and fallers. Also check whether any of the sources has published a newer version of its ${classYear} rankings than the board uses; if so, report the new ranks for the players on this board and any fantasy-relevant prospect in that source's top 40 who is missing from the board. Only report changes you found a source for. Skip players with no news.`;

  const tools = [
    { type: "web_search_20260209", name: "web_search", max_uses: R.maxSearches },
    { type: "web_fetch_20260209", name: "web_fetch", max_uses: R.maxFetches },
  ];
  const messages = [{ role: "user", content: `${task}\n\nFinish with a plain-text report. For each player with news give: name, what changed, the date it happened, and a suggested flag (one of: ${FLAGS.filter(Boolean).join(", ")}, or none). Then list any new source ranks by source, with the date of that source version.` }];

  let report = "", cites = new Map(), usage = { in: 0, out: 0 };
  for (let turn = 0; turn < 6; turn++) {
    const stream = client.beta.messages.stream({
      model: R.model, max_tokens: 32000, system, tools, messages,
      output_config: { effort: R.effort },
      betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
    });
    const msg = await stream.finalMessage();
    usage.in += msg.usage.input_tokens + (msg.usage.cache_read_input_tokens || 0); usage.out += msg.usage.output_tokens;
    if (msg.stop_reason === "refusal") throw new Error("research request was declined");
    for (const b of msg.content) if (b.type === "text") {
      report += b.text;
      for (const c of b.citations || []) if (c.url && /^https:\/\//.test(c.url)) cites.set(c.url, c.title || c.url);
    }
    if (msg.stop_reason !== "pause_turn") break;
    messages.push({ role: "assistant", content: msg.content }); // server resumes where it paused
  }
  if (report.trim().length < 40) throw new Error("research returned no report");
  log(`Research: ${usage.in} input / ${usage.out} output tokens, ${cites.size} sources cited.`);

  // Turn the report into structured edits.
  const rankProps = { ds: { anyOf: [{ type: "integer" }, { type: "null" }] }, dn: { anyOf: [{ type: "integer" }, { type: "null" }] }, kiper: { anyOf: [{ type: "integer" }, { type: "null" }] },
    ...Object.fromEntries(BOARDS.map(b => [b, { anyOf: [{ type: "integer" }, { type: "null" }] }])) };
  const ranks = { type: "object", properties: rankProps, required: Object.keys(rankProps), additionalProperties: false };
  const schema = {
    type: "object", additionalProperties: false, required: ["updates", "additions", "removals", "sourceVersions", "summary"],
    properties: {
      updates: { type: "array", items: { type: "object", additionalProperties: false, required: ["name", "flag", "note", "ranks"], properties: {
        name: { type: "string", description: "exactly as written on the board" },
        flag: { type: "string", enum: [...FLAGS, "keep"], description: "new flag; 'keep' leaves it unchanged; empty string clears it" },
        note: { type: "string", description: "one dated sentence to add to the player's note, or empty" },
        ranks: ranks } } },
      additions: { type: "array", items: { type: "object", additionalProperties: false, required: ["name", "pos", "school", "flag", "note", "ranks"], properties: {
        name: { type: "string" }, pos: { type: "string", enum: POS }, school: { type: "string" }, flag: { type: "string", enum: FLAGS }, note: { type: "string" }, ranks } } },
      removals: { type: "array", items: { type: "object", additionalProperties: false, required: ["name", "reason"], properties: { name: { type: "string" }, reason: { type: "string" } } } },
      sourceVersions: { type: "array", items: { type: "object", additionalProperties: false, required: ["key", "date"], properties: { key: { type: "string", enum: ["ds", "dn", "kiper", ...BOARDS] }, date: { type: "string" } } } },
      summary: { type: "string", description: "one or two sentences on what changed tonight" },
    },
  };
  const names = board.PROS.map(p => p[0]).join("; ");
  const parsed = await client.beta.messages.create({
    model: R.model, max_tokens: 16000,
    output_config: { effort: "low", format: { type: "json_schema", schema } },
    betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
    system: "Convert a scouting research report into edits for a rookie board. Use only facts in the report. Notes are one sentence in plain language that starts with the date (for example 'Dec 2: ...'). Use a removal only when the report says the player is returning to school, is not eligible for this draft, or has left football.",
    messages: [{ role: "user", content: `Board players: ${names}\n\nReport:\n${report}` }],
  });
  if (parsed.stop_reason === "refusal" || parsed.stop_reason === "max_tokens") throw new Error("could not turn the report into edits (" + parsed.stop_reason + ")");
  const text = parsed.content.filter(b => b.type === "text").map(b => b.text).join("");
  const edits = JSON.parse(text);
  applyEdits(edits, [...cites].slice(0, 25));
}

function applyEdits(e, cites) {
  const have = byName();
  const setRanks = (p, r) => {
    if (!r) return;
    if (r.ds != null) p[5] = r.ds; if (r.dn != null) p[8] = r.dn; if (r.kiper != null) p[4] = r.kiper;
    p[9] = p[9] || {}; for (const b of BOARDS) if (r[b] != null) p[9][b] = r[b];
  };
  const addNote = (p, n) => {
    n = String(n || "").trim(); if (!n) return;
    let note = `${p[7] || ""} ${n}`.trim();
    while (note.length > 1900 && note.includes(". ")) note = note.slice(note.indexOf(". ") + 2); // drop the oldest sentence
    p[7] = note;
  };
  for (const u of e.updates || []) {
    const p = have.get(norm(u.name)); if (!p) continue;
    if (u.flag !== "keep" && FLAGS.includes(u.flag) && u.flag !== p[6]) { changes.push(`${p[0]}: ${u.flag || "flag cleared"}`); p[6] = u.flag; }
    addNote(p, u.note); setRanks(p, u.ranks);
  }
  for (const a of e.additions || []) {
    if (have.has(norm(a.name))) continue;
    const p = [a.name, a.pos, a.school, null, null, null, a.flag || "", a.note || "", null, {}, 0];
    setRanks(p, a.ranks); board.PROS.push(p); have.set(norm(a.name), p); changes.push(`added ${a.name}`);
  }
  for (const r of e.removals || []) {
    const p = have.get(norm(r.name)); if (!p) continue;
    board.PROS = board.PROS.filter(x => x !== p);
    (board.removed ||= []).unshift({ name: p[0], reason: r.reason, date: DAY_LABEL });
    board.removed = board.removed.slice(0, 30);
    changes.push(`removed ${p[0]} (${r.reason})`);
  }
  board.sourceVersions = { ...(board.sourceVersions || {}), ...Object.fromEntries((e.sourceVersions || []).map(v => [v.key, v.date])) };
  board.researchedAt = YMD;
  board.researchLog = [{ date: DAY_LABEL, summary: e.summary || "", sources: cites.map(([url, title]) => ({ url, title })) }, ...(board.researchLog || [])].slice(0, 14);
}
