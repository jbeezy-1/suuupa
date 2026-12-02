// Run at deploy time: adds ?v=<version> to the pages' script and style links (and the shared module import)
// so browsers fetch the new files after every deploy instead of a cached copy.
// Usage: node scripts/stamp-assets.mjs <version>
import fs from "node:fs";
const v = (process.argv[2] || Date.now().toString(36)).slice(0, 12);
const edit = (file, fn) => { const before = fs.readFileSync(file, "utf8"), after = fn(before); if (after !== before) fs.writeFileSync(file, after); };
for (const f of ["index.html", "hall-of-fame.html"]) edit(f, s => s.replace(/(href|src)="(assets\/[\w.-]+\.(?:css|js))"/g, `$1="$2?v=${v}"`));
for (const f of ["assets/tracker.js", "assets/hof.js"]) edit(f, s => s.replace(/from "\.\/team\.js"/g, `from "./team.js?v=${v}"`));
console.log(`Stamped assets with v=${v}`);
