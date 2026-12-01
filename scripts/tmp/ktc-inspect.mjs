// Temporary: dumps how KeepTradeCut computes its blend and trade value adjustment.
const HDR = { "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36" };
const get = async (u, h = {}) => { const r = await fetch(u, { headers: { ...HDR, ...h } }); return { r, t: await r.text() }; };
const flat = s => s.replace(/\s+/g, " ");
const around = (label, text, keys, before = 400, after = 1000, max = 3) => {
  for (const k of keys) { let i = -1, n = 0; while ((i = text.indexOf(k, i + 1)) >= 0 && n++ < max) console.log(`== ${label} ${k}@${i}: ${text.slice(Math.max(0, i - before), i + after)}`); }
};
async function pool(route) {
  const { r, t } = await get(`https://keeptradecut.com/${route}-rankings`);
  const v = (t.match(/playersVersion\s*=\s*'([^']+)'/) || [])[1];
  const ck = (r.headers.getSetCookie?.() || []).map(c => c.split(";")[0]).join("; ");
  const { t: j } = await get(`https://keeptradecut.com/${route}-rankings/player-pool?v=${v}&sr=2`, { Cookie: ck, Accept: "application/json" });
  return { html: flat(t), list: JSON.parse(j) };
}
for (const route of ["dynasty", "fantasy"]) {
  const { html, list } = await pool(route);
  console.log(`== ${route}: ${list.length} entries`);
  const star = list.find(p => /Ja'Marr Chase/.test(p.playerName)) || list[0];
  console.log(`== ${route} sample: ${JSON.stringify(star).slice(0, 3500)}`);
  const pick = list.find(p => p.position === "RDP");
  if (pick) console.log(`== ${route} pick: ${JSON.stringify(pick).slice(0, 1500)}`);
  around(route + " html", html, ["blendRatio", "isBlendSliderEnabled", "blend-slider", "Contend", "Rebuild"]);
}
const { t: calcRaw } = await get("https://keeptradecut.com/trade-calculator");
const calc = flat(calcRaw);
const srcs = [...calcRaw.matchAll(/<script[^>]+src="([^"]+)"/g)].map(m => m[1]).filter(s => s.startsWith("/"));
console.log("== calc scripts:", srcs.join(" "));
around("calc html", calc, ["blendRatio", "alueAdjustment", "Value Adjustment", "value adjustment"]);
for (const s of srcs) {
  const { t: js } = await get("https://keeptradecut.com" + s);
  const f = flat(js);
  console.log(`== ${s}: ${f.length} chars`);
  around(s, f, ["blendRatio", "alueAdjustment", "lueAdjust", "Math.pow", "fantasyValue", "redraft", "blend"], 600, 1400, 4);
}
