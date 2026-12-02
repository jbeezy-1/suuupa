// Nightly data pull for the SUUUPA league site.
// Fetches the league from Sleeper and superflex values from KeepTradeCut, then writes
// data/league.json (everything the pages need), data/ktc.json (last good KTC values,
// used if KTC can't be reached) and data/history.json (one KTC snapshot per day).
//
// Usage: node scripts/build-data.mjs
// Offline test: FIXTURE_DIR=path node scripts/build-data.mjs  (reads saved responses instead of the network)

import fs from "node:fs/promises";
import path from "node:path";
import { ROOT, DATA, FIX, readJSON, fetchRaw, ctFmt, NOW as now, SNAP_DAY as snapDay, YMD as ymd, DAY_LABEL as dayLabel, norm, fetchKTCPages, sfValue } from "./lib.mjs";

const SLEEPER = "https://api.sleeper.app/v1";
const UNRANKED = 300; // value used for players KTC doesn't rank
const POS = ["QB", "RB", "WR", "TE"];

const log = (...a) => console.log("[build]", ...a);
const sl = p => fetchRaw(SLEEPER + p, false);
const stampLabel = ctFmt(now, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) + " CT";

// ---------- names ----------
const ord = n => { const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
const TIER = ["Early", "Mid", "Late"];
// KeepTradeCut's trade "raw adjustment" (reverse-engineered from KTC's client code, Javelin Fantasy Football, Sept 2022):
// p = asset value, t = best value in the trade, v = best value overall. A trade is even when each side's raw totals match.
const RAW = (p, t, v) => p <= 0 ? 0 : p * (0.1 + 0.04 * Math.pow(p / v, 8) + 0.11 * Math.pow(p / t, 1.3) + 0.22 * Math.pow(p / (v + 2000), 1.28));
// the value of the one extra player whose raw adjustment would close a gap (KTC finds it by trial and error too)
function evenUpValue(gap, t, v) {
  if (gap <= 0) return 0;
  let lo = 0, hi = Math.max(v, t) * 1.5;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; RAW(m, Math.max(t, m), v) < gap ? lo = m : hi = m; }
  return (lo + hi) / 2;
}

function makeAbbr(teams) {
  const used = new Set(), out = {};
  for (const [rid, name] of Object.entries(teams)) {
    const words = String(name).toUpperCase().replace(/[^A-Z0-9 ]/g, " ").split(/\s+/).filter(w => w && !["THE", "A", "AN", "OF"].includes(w));
    const cands = [words[0]?.slice(0, 3), words.map(w => w[0]).join("").slice(0, 3), (words.join("") + "XXX").slice(0, 3), "T" + rid];
    const pick = cands.find(c => c && c.length >= 2 && !used.has(c)) || "T" + rid;
    used.add(pick); out[rid] = pick;
  }
  return out;
}

// ---------- KTC ----------
async function fetchKTC() {
  const list = (await fetchKTCPages("https://keeptradecut.com/dynasty-rankings?filters=QB|WR|RB|TE|RDP&format=2"))
    .map(p => ({ name: p.playerName, pos: p.position, team: p.team, value: sfValue(p) }))
    .filter(p => p.name && Number.isFinite(p.value));
  return list.length > 100 ? list : null;
}
function pickValuesFrom(list) {
  const out = {};
  const RD = { "1st": 0, "2nd": 1, "3rd": 2, "4th": 3 };
  for (const p of list) {
    const m = /^(\d{4}) (Early|Mid|Late) (1st|2nd|3rd|4th)$/.exec(p.name.trim());
    if (!m) continue;
    const s = m[1];
    out[s] ??= [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];
    out[s][RD[m[3]]][TIER.indexOf(m[2])] = Math.round(p.value);
  }
  for (const s of Object.keys(out)) if (out[s].some(r => r.some(v => !v))) delete out[s]; // incomplete season
  return out;
}

// ---------- main ----------
async function main() {
  const cfg = await readJSON(path.join(ROOT, "config.json"), {});
  const state = await sl("/state/nfl");
  let league = await sl(`/league/${cfg.leagueId}`);
  if (!league) throw new Error("League not found: " + cfg.leagueId);

  // follow the league into a new season once Sleeper renews it
  const nflSeason = Number(state.league_season || state.season);
  if (nflSeason > Number(league.season)) {
    const users = (await sl(`/league/${league.league_id}/users`)) || [];
    for (const u of users.slice(0, 4)) {
      const ls = (await sl(`/user/${u.user_id}/leagues/nfl/${nflSeason}`)) || [];
      const next = ls.find(l => l.previous_league_id === league.league_id);
      if (next) {
        log(`League renewed for ${nflSeason}: ${next.league_id}`);
        cfg.leagueId = next.league_id; league = next;
        await fs.writeFile(path.join(ROOT, "config.json"), JSON.stringify(cfg, null, 2) + "\n");
        break;
      }
    }
  }
  const LID = league.league_id;
  const season = Number(league.season);
  const playoffStart = league.settings?.playoff_week_start || 15;
  const playoffTeams = league.settings?.playoff_teams || 6;
  const complete = league.status === "complete" || Number(state.season) > season;
  const preseason = !complete && (league.status === "pre_draft" || league.status === "drafting" || state.season_type === "pre" || Number(state.season) < season);
  const liveWeek = complete ? 99 : preseason ? 1 : Math.max(1, Number(state.week) || 1);
  const lastWeek = playoffStart + Math.ceil(Math.log2(Math.max(2, playoffTeams))) - 1;

  const [users, rosters, traded, drafts, bracket, players] = await Promise.all([
    sl(`/league/${LID}/users`), sl(`/league/${LID}/rosters`), sl(`/league/${LID}/traded_picks`),
    sl(`/league/${LID}/drafts`), sl(`/league/${LID}/winners_bracket`), sl(`/players/nfl`),
  ]);
  if (!rosters?.length) throw new Error("No rosters returned");
  const PL = players || {};
  const userById = Object.fromEntries((users || []).map(u => [u.user_id, u]));
  const ridByOwner = Object.fromEntries(rosters.map(r => [r.owner_id, r.roster_id]));
  const RIDS = rosters.map(r => r.roster_id).sort((a, b) => a - b);
  const teams = {}, usernames = {};
  for (const r of rosters) {
    const u = userById[r.owner_id];
    teams[r.roster_id] = (u?.metadata?.team_name || u?.display_name || `Team ${r.roster_id}`).trim();
    usernames[r.roster_id] = u?.display_name || "";
  }
  const abbr = makeAbbr(teams);
  const commishUser = (users || []).find(u => u.is_owner);
  const commish = commishUser ? ridByOwner[commishUser.user_id] ?? null : null;

  // matchups
  const maxWeek = complete ? lastWeek : Math.min(liveWeek, lastWeek);
  const MU = {}, PROD = {}; // PROD: sid -> [games with points, total points]
  for (let w = 1; w <= maxWeek; w++) {
    const rows = (await sl(`/league/${LID}/matchups/${w}`)) || [];
    const kept = rows.filter(r => r.matchup_id != null).map(r => [r.roster_id, r.matchup_id, Math.round((r.points || 0) * 100) / 100, r.starters || [], (r.starters_points || []).map(x => Math.round(x * 100) / 100)]);
    if (kept.length) MU[w] = kept;
    // season production for the win-now blend: every rostered player's points, not just starters
    if (w < liveWeek && w < playoffStart) for (const r of rows) {
      const pts = r.players_points || Object.fromEntries((r.starters || []).map((sid, i) => [sid, (r.starters_points || [])[i] || 0]));
      for (const [sid, v] of Object.entries(pts)) if (v) { const x = (PROD[sid] ??= [0, 0]); x[0]++; x[1] = Math.round((x[1] + v) * 100) / 100; }
    }
  }
  const weeks = Object.keys(MU).map(Number).sort((a, b) => a - b);
  const finalWeeks = weeks.filter(w => w < liveWeek);

  // transactions (Sleeper files them by "leg" = week)
  const TX = [];
  const txWeeks = complete ? lastWeek + 1 : Math.min(Math.max(liveWeek, 1) + 1, 18);
  for (let w = 1; w <= txWeeks; w++) {
    for (const t of (await sl(`/league/${LID}/transactions/${w}`)) || []) {
      if (!["trade", "waiver", "free_agent"].includes(t.type)) continue;
      TX.push({
        id: t.transaction_id, t: t.type, ok: t.status === "complete", w: t.leg || w, ts: t.created || t.status_updated || 0,
        r: t.roster_ids || [],
        a: Object.entries(t.adds || {}).map(([p, r]) => [p, r]),
        d: Object.entries(t.drops || {}).map(([p, r]) => [p, r]),
        pk: (t.draft_picks || []).map(p => [Number(p.season), p.round, p.roster_id, p.previous_owner_id, p.owner_id]),
        fb: (t.waiver_budget || []).map(b => [b.sender, b.receiver, b.amount]),
        bid: t.type === "waiver" ? (t.settings?.waiver_bid ?? 0) : null,
      });
    }
  }
  TX.sort((a, b) => b.ts - a.ts);

  // drafts held in this league (startup, then rookie drafts)
  const DRAFTS = [];
  for (const d of (drafts || []).filter(d => d.status === "complete").sort((a, b) => a.season - b.season || a.start_time - b.start_time)) {
    const picks = (await sl(`/draft/${d.draft_id}/picks`)) || [];
    const s2r = d.slot_to_roster_id || {};
    const rows = picks.filter(p => p.player_id).sort((a, b) => a.pick_no - b.pick_no).map(p => {
      const md = p.metadata || {}, pl = PL[p.player_id] || {};
      return [p.pick_no, p.round, p.draft_slot, p.roster_id ?? ridByOwner[p.picked_by] ?? s2r[p.draft_slot],
        String(p.player_id), `${md.first_name || pl.first_name || ""} ${md.last_name || pl.last_name || ""}`.trim(),
        md.position || pl.position || "", md.team || pl.team || "FA"];
    });
    DRAFTS.push({ season: Number(d.season), type: d.type, rounds: d.settings?.rounds || Math.max(0, ...rows.map(r => r[1])),
      start: d.start_time, s2r, rows });
  }
  const draftSeasons = new Set(DRAFTS.map(d => d.season));

  // ---------- KTC values ----------
  const prevKTC = await readJSON(path.join(DATA, "ktc.json"), { asOf: null, players: {}, picks: {} });
  let ktcList = null;
  try { ktcList = await fetchKTC(); } catch (e) { log("KTC fetch failed:", e.message); }
  const relevant = new Set();
  rosters.forEach(r => [...(r.players || []), ...(r.taxi || []), ...(r.reserve || [])].forEach(p => relevant.add(String(p))));
  DRAFTS.forEach(d => d.rows.forEach(r => relevant.add(r[4])));
  TX.forEach(t => [...t.a, ...t.d].forEach(x => relevant.add(String(x[0]))));
  relevant.delete("0");

  let ktc = prevKTC, ktcFresh = false;
  if (ktcList) {
    const byKey = new Map(), byName = new Map();
    for (const k of ktcList) {
      if (k.pos === "RDP") continue;
      byKey.set(norm(k.name) + "|" + k.pos, k.value);
      const n = norm(k.name); byName.set(n, byName.has(n) ? null : k.value);
    }
    const vals = {};
    for (const sid of relevant) {
      const p = PL[sid]; if (!p) continue;
      const nm = norm(p.full_name || `${p.first_name} ${p.last_name}`);
      const v = byKey.get(nm + "|" + p.position) ?? byName.get(nm);
      if (v != null) vals[sid] = Math.round(v);
    }
    const picks = { ...prevKTC.picks, ...pickValuesFrom(ktcList) };
    // only trust the scrape if it matched a healthy share of rostered players
    if (Object.keys(vals).length > relevant.size * 0.4) {
      ktc = { asOf: dayLabel, players: vals, picks, top: Math.round(Math.max(...ktcList.filter(k => k.pos !== "RDP").map(k => k.value))) };
      ktcFresh = true;
    } else log(`KTC matched only ${Object.keys(vals).length} players; keeping previous values`);
  }
  const val = sid => ktc.players[sid];
  const vOr = sid => val(sid) ?? UNRANKED;

  // ---------- standings, projected rookie order ----------
  const dec = (a, b) => (a || 0) + (b || 0) / 100;
  const REC = rosters.map(r => {
    const s = r.settings || {};
    return [r.roster_id, s.wins || 0, s.losses || 0, dec(s.fpts, s.fpts_decimal), dec(s.fpts_against, s.fpts_against_decimal), dec(s.ppts, s.ppts_decimal)];
  }).sort((a, b) => a[0] - b[0]);
  const stand = [...REC].sort((a, b) => b[1] - a[1] || b[3] - a[3]);
  const po = stand.slice(0, playoffTeams).map(r => r[0]);
  const draftOrder = [...REC.filter(r => !po.includes(r[0])).sort((a, b) => a[5] - b[5]).map(r => r[0]), ...po.slice().reverse()];
  const projSlot = t => draftOrder.indexOf(t) + 1;
  const n = RIDS.length, third = Math.ceil(n / 3);
  const tierOf = t => { const s = projSlot(t); return s <= third ? 0 : s <= 2 * third ? 1 : 2; };

  // pick seasons the tracker shows: the next three without a completed draft
  const SEASONS = [];
  for (let y = season + (draftSeasons.has(season) || complete ? 1 : 0); SEASONS.length < 3; y++) if (!draftSeasons.has(y)) SEASONS.push(String(y));
  const PICKV = {};
  const known = Object.keys(ktc.picks).sort();
  for (const s of SEASONS) PICKV[s] = ktc.picks[s] || ktc.picks[known.filter(k => k <= s).pop() || known[0]] || [[5500, 5000, 4500], [3400, 3100, 2900], [2500, 2300, 2200], [1900, 1700, 1500]];
  const pickValue = (s, round, orig) => {
    const t = String(s) === SEASONS[0] ? tierOf(orig) : 1;
    return { tier: t, v: (PICKV[String(s)] || PICKV[SEASONS[0]])[Math.min(round, 4) - 1][t] };
  };
  const TRADED = (traded || []).filter(p => SEASONS.includes(String(p.season)) && p.round <= 4).map(p => [String(p.season), p.round, p.roster_id, p.owner_id]);

  // ---------- rosters for the tracker ----------
  const SLOTMAP = { SUPER_FLEX: "SF", FLEX: "FLEX", REC_FLEX: "FLEX", WRRB_FLEX: "FLEX" };
  const SLOTS = (league.roster_positions || []).filter(p => !["BN", "IR", "TAXI"].includes(p)).map(p => SLOTMAP[p] || p);
  const pName = sid => { const p = PL[sid]; return p ? (p.full_name || `${p.first_name} ${p.last_name}`) : `Player ${sid}`; };
  const LEAGUE = [];
  for (const r of rosters) {
    const st = (r.starters || []).map(String), tx = new Set((r.taxi || []).map(String)), ir = new Set((r.reserve || []).map(String));
    for (const sid of new Set((r.players || []).map(String))) {
      const p = PL[sid] || {};
      if (p.position && !POS.includes(p.position)) continue;
      const si = st.indexOf(sid);
      const slot = si >= 0 ? "start" : ir.has(sid) ? "ir" : tx.has(sid) ? "taxi" : "bench";
      const v = val(sid);
      LEAGUE.push([r.roster_id, pName(sid), p.position || "?", p.team || "FA", p.age || 0, v ?? UNRANKED, slot, si, v == null ? 1 : 0, sid, p.injury_status || null]);
    }
  }
  LEAGUE.sort((a, b) => a[0] - b[0] || b[5] - a[5]);

  // ---------- season results (for the Hall of Fame) ----------
  const G = [], PGall = [], SP = {};
  for (const w of finalWeeks) {
    const byM = {};
    MU[w].forEach(r => (byM[r[1]] ??= []).push(r));
    if (w < playoffStart) for (const pair of Object.values(byM)) if (pair.length === 2) G.push([w, pair[0][0], pair[0][2], pair[1][0], pair[1][2]]);
    for (const r of MU[w]) r[3].forEach((sid, i) => {
      if (!sid || sid === "0") return;
      const pts = r[4][i] || 0;
      SP[sid] = Math.round(((SP[sid] || 0) + pts) * 100) / 100;
      if (w < playoffStart) PGall.push([w, r[0], sid, pts]);
    });
  }
  const PG = PGall.sort((a, b) => b[3] - a[3]).slice(0, 25);

  // ---------- report cards ----------
  const startup = DRAFTS[0] || null;
  const D = startup ? startup.rows : [];
  const DV = D.map((d, i) => {
    const v = val(d[4]);
    const win = [];
    for (let j = Math.max(0, i - 6); j <= Math.min(D.length - 1, i + 6); j++) if (j !== i) win.push(vOr(D[j][4]));
    win.sort((a, b) => a - b);
    const med = win.length ? (win.length % 2 ? win[(win.length - 1) / 2] : (win[win.length / 2 - 1] + win[win.length / 2]) / 2) : 0;
    return [v ?? UNRANKED, v == null ? 1 : 0, Math.round(med), 0];
  });
  [...DV.keys()].sort((a, b) => DV[b][0] - DV[a][0]).forEach((i, k) => DV[i][3] = k + 1);

  const ptsSince = (rid, sid, fromWeek) => {
    let s = 0;
    for (const w of finalWeeks) if (w >= fromWeek) for (const r of MU[w]) if (r[0] === rid) { const i = r[3].indexOf(sid); if (i >= 0) s += r[4][i] || 0; }
    return Math.round(s * 100) / 100;
  };
  const draftedWith = (s, round, origRid) => {
    const dr = DRAFTS.find(d => d.season === s); if (!dr) return null;
    const slot = Object.entries(dr.s2r).find(([, r]) => r === origRid)?.[0];
    return dr.rows.find(x => x[1] === round && String(x[2]) === String(slot)) || null;
  };
  const TR = TX.filter(t => t.ok && t.t === "trade").sort((a, b) => a.ts - b.ts).map(t => {
    const got = {};
    t.r.forEach(r => got[r] = []);
    for (const [sid, r] of t.a) {
      const from = t.d.find(x => x[0] === sid)?.[1];
      const v = val(sid);
      (got[r] ??= []).push({ k: "player", l: pName(sid), pos: PL[sid]?.position || "", v: v ?? UNRANKED, u: v == null, pid: sid, f: from, pts: ptsSince(r, sid, t.w) });
    }
    for (const [s, round, orig, prev, owner] of t.pk) {
      const dd = draftedWith(s, round, orig);
      if (dd) {
        const v = val(dd[4]);
        (got[owner] ??= []).push({ k: "pick", l: `${s} Rd ${round} (${dd[5]})`, v: v ?? UNRANKED, u: v == null, pid: dd[4], o: orig, by: dd[3], f: prev });
      } else {
        const pv = pickValue(s, round, orig);
        (got[owner] ??= []).push({ k: "pick", l: `${s} ${String(s) === SEASONS[0] ? TIER[pv.tier] + " " : ""}${ord(round)}`, v: pv.v, u: false, o: orig, f: prev });
      }
    }
    for (const [from, to, amt] of t.fb) (got[to] ??= []).push({ k: "faab", l: `$${amt} FAAB`, v: 0, u: false, f: from });
    const all = Object.values(got).flat();
    const v = ktc.top || 9999, tBest = Math.max(1, ...all.map(x => x.v));
    const raw = x => RAW(x.v, tBest, v);
    const sides = Object.entries(got).map(([r, items]) => {
      r = Number(r);
      const out = all.filter(x => x.f === r);
      const inVal = items.reduce((a, x) => a + x.v, 0), outVal = out.reduce((a, x) => a + x.v, 0);
      const inAdj = items.reduce((a, x) => a + raw(x), 0), outAdj = out.reduce((a, x) => a + raw(x), 0);
      const gap = inAdj - outAdj, base = Math.max(inAdj, outAdj) || 1;
      // net in plain KTC value: the player the losing side of this exchange would have to add to even it
      const net = Math.sign(gap) * evenUpValue(Math.abs(gap), tBest, v);
      return { r, got: items, inRaw: Math.round(inVal), outRaw: Math.round(outVal), inAdj: Math.round(inAdj), outAdj: Math.round(outAdj),
        net: Math.round(net), pct: Math.round(gap / base * 1000) / 10, pts: Math.round(items.reduce((a, x) => a + (x.pts || 0), 0) * 100) / 100 };
    });
    return { id: t.id, ts: t.ts, w: t.w, sides };
  });

  // ---------- trophy case ----------
  const seasonRow = { year: season, status: complete ? "done" : "live", champion: null, runnerUp: null, third: null, regTitle: null, pointsTitle: null };
  if (complete) {
    const fin = (bracket || []).find(m => m.p === 1), th = (bracket || []).find(m => m.p === 3);
    seasonRow.champion = fin?.w ?? null; seasonRow.runnerUp = fin?.l ?? null; seasonRow.third = th?.w ?? null;
    seasonRow.regTitle = stand[0]?.[0] ?? null; seasonRow.pointsTitle = [...REC].sort((a, b) => b[3] - a[3])[0]?.[0] ?? null;
    if (seasonRow.champion == null) seasonRow.status = "done-nobracket";
  }

  // players referenced anywhere
  const P = {};
  const addP = sid => { sid = String(sid); if (!sid || sid === "0" || P[sid]) return; const p = PL[sid]; P[sid] = [p ? pName(sid) : `Player ${sid}`, p?.position || "", p?.team || "FA"]; };
  relevant.forEach(addP); PG.forEach(x => addP(x[2])); Object.values(MU).flat().forEach(r => r[3].forEach(addP)); Object.keys(SP).forEach(addP);
  const NAMES = {};
  Object.values(MU).flat().forEach(r => r[3].forEach(sid => { if (P[sid]) NAMES[sid] = [P[sid][0], P[sid][1]]; }));

  const meta = {
    league: cfg.leagueName || league.name, leagueId: LID, founded: cfg.founded || season, season,
    asOf: dayLabel, generated: now.toISOString(), stamp: stampLabel, week: complete ? null : liveWeek, liveWeek: complete ? 99 : liveWeek,
    complete, preseason, playoffTeams, playoffStart, teams: Object.fromEntries(RIDS.map(r => [r, [teams[r], usernames[r]]])), abbr, commish,
    ktcAsOf: ktc.asOf, ktcFresh,
    draft: startup ? { season: startup.season, type: (startup.season === (cfg.founded || season) ? "Startup " : "Rookie ") + (startup.type || "snake"),
      rounds: startup.rounds, date: startup.start ? ctFmt(new Date(startup.start), { month: "short", day: "numeric", year: "numeric" }) : "", loaded: D.length, note: "" } : null,
    seasons: [seasonRow],
  };

  const out = {
    meta,
    tracker: { SLOTS, REC, LEAGUE, TRADED, PICKV, SEASONS, MU, NAMES, PROD },
    hof: { P, D, TX, G, PG, SP, GR: { TR, DV, ktcAsOf: ktc.asOf, ktcTop: ktc.top || 9999, method: "ktc-raw-2022" } },
  };

  // ---------- history ----------
  const hist = await readJSON(path.join(DATA, "history.json"), { snapshots: [] });
  if (ktcFresh) {
    const v = {};
    LEAGUE.forEach(p => { if (!p[8]) v[p[9]] = p[5]; });
    const snap = { date: ymd, label: dayLabel, week: liveWeek === 99 ? null : liveWeek, v };
    hist.snapshots = hist.snapshots.filter(s => s.date !== ymd);
    hist.snapshots.push(snap);
    hist.snapshots.sort((a, b) => a.date.localeCompare(b.date));
    const keepFrom = new Date(snapDay.getTime() - (cfg.historyDays || 400) * 864e5).toISOString().slice(0, 10);
    hist.snapshots = hist.snapshots.filter(s => s.date >= keepFrom);
  }

  await fs.mkdir(DATA, { recursive: true });
  await fs.writeFile(path.join(DATA, "league.json"), JSON.stringify(out));
  await fs.writeFile(path.join(DATA, "ktc.json"), JSON.stringify(ktc));
  await fs.writeFile(path.join(DATA, "history.json"), JSON.stringify(hist));
  log(`League ${LID} season ${season}, week ${liveWeek}${complete ? " (complete)" : ""}: ${rosters.length} teams, ${LEAGUE.length} players, ${weeks.length} weeks of matchups, ${TX.length} transactions, ${D.length} draft picks.`);
  log(`KTC ${ktcFresh ? "updated" : "NOT updated (kept " + (ktc.asOf || "no") + " values)"}; ${LEAGUE.filter(p => p[8]).length} rostered players unranked. History: ${hist.snapshots.length} snapshots.`);
}

main().catch(e => { console.error(e); process.exit(1); });
