// Helpers shared by the nightly scripts.
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const DATA = path.join(ROOT, "data");
export const FIX = process.env.FIXTURE_DIR; // offline testing: read saved responses instead of the network
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const readJSON = async (f, fallback) => { try { return JSON.parse(await fs.readFile(f, "utf8")); } catch { return fallback; } };

export async function fetchRaw(url, asText) {
  if (FIX) {
    const key = url.replace(/^https?:\/\//, "").replace(/[^a-z0-9]+/gi, "_").slice(0, 180);
    try { const t = await fs.readFile(path.join(FIX, key + (asText ? ".html" : ".json")), "utf8"); return asText ? t : JSON.parse(t); }
    catch { return null; }
  }
  let err;
  for (let i = 0; i < 4; i++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": UA, Accept: asText ? "text/html" : "application/json" }, signal: AbortSignal.timeout(60000) });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return asText ? await res.text() : await res.json();
    } catch (e) { err = e; await sleep(1500 * (i + 1)); }
  }
  throw new Error(`${url}: ${err?.message}`);
}

// Central-time labels. A run GitHub starts a little after midnight still counts as the previous evening.
export const ctFmt = (d, opts) => d.toLocaleString("en-US", { timeZone: "America/Chicago", ...opts });
export const NOW = new Date();
export const SNAP_DAY = new Date(NOW.getTime() - 3 * 3600e3);
export const YMD = ctFmt(SNAP_DAY, { year: "numeric", month: "2-digit", day: "2-digit" }).replace(/(\d+)\/(\d+)\/(\d+)/, "$3-$1-$2");
export const DAY_LABEL = ctFmt(SNAP_DAY, { month: "short", day: "numeric", year: "numeric" });
export const SHORT_DAY = ctFmt(SNAP_DAY, { month: "short", day: "numeric" });

export const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
  .replace(/[.'’`]/g, "").replace(/\b(jr|sr|ii|iii|iv|v)\b/g, "").replace(/[^a-z0-9]/g, "");

// KeepTradeCut pages embed their rankings as `var playersArray = [...]`.
export function parsePlayersArray(html) {
  // the page can mention playersArray more than once (an empty declaration, then the data); keep the biggest list
  let best = null;
  for (let i = html.indexOf("playersArray"); i >= 0; i = html.indexOf("playersArray", i + 12)) {
    const start = html.indexOf("[", i);
    if (start < 0 || start - i > 40) continue;
    const arr = readArray(html, start);
    if (arr && (!best || arr.length > best.length)) best = arr;
  }
  if (best && best.length) return best;
  // fallback: the array that holds the first superflexValues object
  const k = html.indexOf('"superflexValues"');
  if (k > 0) {
    for (let start = html.lastIndexOf("[{", k); start >= 0; start = html.lastIndexOf("[{", start - 1)) {
      const arr = readArray(html, start);
      if (arr && arr.length > 10) return arr;
      if (k - start > 20000) break;
    }
  }
  return best;
}
function readArray(html, start) {
  let depth = 0, inStr = false, esc = false;
  for (let j = start; j < html.length; j++) {
    const c = html[j];
    if (inStr) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === "[") depth++;
    else if (c === "]" && --depth === 0) { try { return JSON.parse(html.slice(start, j + 1)); } catch { return null; } }
  }
  return null;
}

// KTC rankings. The page names a dataset version; the full player list then comes from
// /<route>-rankings/player-pool. Older page versions embedded the list in the HTML, which is the fallback.
export async function fetchKTCPages(base) {
  const route = (base.match(/keeptradecut\.com\/(\w+)-rankings/) || [])[1] || "dynasty";
  try {
    const pool = await fetchKTCPool(route);
    if (pool.length > 40) return pool;
    console.log(`[ktc] ${route} player pool had ${pool.length} entries; trying the page itself`);
  } catch (e) { console.log(`[ktc] ${route} player pool failed: ${e.message}`); }
  const seen = new Map();
  for (let page = 0; page < 10; page++) {
    const html = await fetchRaw(`${base}${base.includes("?") ? "&" : "?"}page=${page}`, true);
    if (!html) break;
    const arr = parsePlayersArray(html);
    if (!arr || !arr.length) { if (page === 0) console.log(`[ktc] ${route} page has no embedded player list`); break; }
    let added = 0;
    for (const p of arr) { const id = p.playerID ?? p.slug ?? p.playerName; if (!seen.has(id)) { seen.set(id, p); added++; } }
    if (!added) break;
    if (!FIX) await sleep(800);
  }
  return [...seen.values()];
}

async function fetchKTCPool(route) {
  const page = `https://keeptradecut.com/${route}-rankings`, poolUrl = `${page}/player-pool`;
  if (FIX) return (await fetchRaw(poolUrl, false)) || [];
  let version = "", cookie = "";
  try {
    const res = await fetch(page, { headers: { "User-Agent": UA, Accept: "text/html" }, signal: AbortSignal.timeout(60000) });
    const html = await res.text();
    version = (html.match(/playersVersion\s*=\s*'([^']+)'/) || [])[1] || "";
    // the affinity cookie routes the pool request to the server that rendered the page
    cookie = (res.headers.getSetCookie?.() || []).map(c => c.split(";")[0]).join("; ");
  } catch (e) { console.log(`[ktc] ${route} page fetch failed: ${e.message}`); }
  const url = version ? `${poolUrl}?v=${encodeURIComponent(version)}&sr=2` : poolUrl;
  let err;
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json", Referer: page, ...(cookie ? { Cookie: cookie } : {}) }, signal: AbortSignal.timeout(90000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const list = Array.isArray(data) ? data : (data.players || data.pool || data.data || []);
      console.log(`[ktc] ${route} player pool: ${list.length} entries (version ${version || "none"})${list[0] ? "; fields: " + Object.keys(list[0]).slice(0, 14).join(",") : ""}`);
      return list;
    } catch (e) { err = e; await sleep(2000 * (i + 1)); }
  }
  throw err;
}
export const sfValue = p => Number(p.superflexValues?.value ?? p.superflexValues?.overallValue ?? NaN);
