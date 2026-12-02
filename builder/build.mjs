// pinup.wall daily precedent builder. Runs on GitHub Actions (see .github/workflows/build.yml).
// 1. Refreshes the architect index from Wikidata.
// 2. Carries over every architect wall already published on the live site.
// 3. Builds public-domain survey collections (HABS/HAER, Commons drawing folders), building by building.
// 4. Builds architect walls for the rest of the run: never built first, then the oldest.
// Publishes every 40 minutes; when a run ends, the workflow starts the next one, so it builds around the clock.
// Only links and credits are stored: every image stays on Wikimedia or the museum's server.
import fs from "node:fs/promises";
import { createRequire } from "node:module";
import { execFile } from "node:child_process";
const require = createRequire(import.meta.url);
const PWEngine = require("./engine.js");

const SITE = process.env.SITE_URL || "https://pinup-wall.pages.dev";
const OUT = "site/data";
const BATCH = +process.env.BATCH || 150;
// Bump when the wall rules change: walls built under older rules are rebuilt first.
const RULES = 2;
const MAX_MS = (+process.env.MAX_MIN || 300) * 60e3;
// Public-domain survey collections go first (most projects per hour); architects get the rest of the run.
const SURVEY_MS = (+process.env.SURVEY_MIN || 200) * 60e3;
const UA = "pinup-wall-builder/1.0 (https://pinup-wall.pages.dev; architecture pin-up site)";
const t0 = Date.now();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = (...a) => console.log(`[${((Date.now() - t0) / 60e3).toFixed(1)}m]`, ...a);

// Polite fetch: identifies itself, backs off on rate limits and on Wikimedia's maxlag signal.
async function get(u, o = {}) {
  for (let t = 0; t < 5; t++) {
    try {
      const r = await fetch(u, { ...o, headers: { "User-Agent": UA, "Api-User-Agent": UA, ...(o.headers || {}) } });
      if (r.ok) {
        const j = await r.json();
        if (j && j.error && j.error.code === "maxlag") { await sleep(5000 * (t + 1)); continue; }
        return j;
      }
      if (r.status === 429 || r.status >= 500) await sleep(4000 * (t + 1));
      else return {};
    } catch (e) { await sleep(1500 * (t + 1)); }
  }
  return {};
}
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const txt = h => String(h || "").replace(/<[^>]*>/g, " ")
  .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => e[0] === "#" ? String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : +e.slice(1)) : (ENT[e.toLowerCase()] ?? m))
  .replace(/\s+/g, " ").trim();
const E = PWEngine({ get, txt });
const pull = async p => { try { const r = await fetch(SITE + "/" + p + "?b=" + t0); if (r.ok) return await r.json(); } catch (e) {} return null; };

await fs.mkdir(OUT + "/a", { recursive: true });
// One entry per wall (building) with its cover, so the site can list every precedent wall up front.
const wallsOf = doc => { const by = new Map(); for (const x of doc.sheets || []) { if (!by.has(x.g)) by.set(x.g, []); by.get(x.g).push(x); }
  return [...by].map(([g, l]) => { const d = l.filter(x => /^(Drawing|Model)/.test(x.s)), c = d[0] || l[0]; return { g, n: d.length, c: { src: c.src, full: c.full, w: c.w, h: c.h, s: c.s, credit: c.credit } }; }); };

// 1. Index
log("Building the architect index…");
let idx = await E.buildIndex();
const prev = await pull("data/index.json");
if (!idx.arch.length) {
  if (!prev) throw new Error("Wikidata gave no architects and there is no previous index.");
  log("Wikidata gave no architects; keeping the previous index.");
  idx = { arch: prev.arch.map(a => ({ ...a })), hero: prev.hero };
}
const old = new Map((prev && prev.arch || []).map(a => [a.k, a]));
log(`${idx.arch.length} architects, ${Object.keys(idx.hero).length} with a cover.`);

// 2. Carry over published walls
const carried = [...old.values()].filter(a => a.b && idx.arch.some(x => x.k === a.k));
let nc = 0;
await Promise.all([...Array(12)].map(async () => {
  while (carried.length) {
    const a = carried.pop(), d = await pull("data/a/" + a.k + ".json");
    if (d && d.sheets) { await fs.writeFile(`${OUT}/a/${a.k}.json`, JSON.stringify(d)); old.set(a.k, { ...a, w: wallsOf(d) }); nc++; }
    else old.set(a.k, { ...a, b: 0 });
  }
}));
log(`Carried over ${nc} published architects.`);

// 4. Index file: a drawing as the cover wherever one exists, drawing-rich architects first on the site.
async function writeIndex() {
  const hero = {};
  for (const a of idx.arch) {
    const s = state.get(a.k);
    if (s.dh) hero[a.q] = { b: s.dh.g, g: s.dh.g, s: s.dh.s, src: s.dh.src, full: s.dh.full, w: s.dh.w, h: s.dh.h, credit: s.dh.credit };
    else if (idx.hero[a.q]) hero[a.q] = idx.hero[a.q];
  }
  const arch = idx.arch.map(a => { const s = state.get(a.k); return { ...a, ...(s.b ? { b: s.b, v: s.v } : {}), ...(s.dn != null ? { dn: s.dn } : {}), ...(s.dh ? { dh: s.dh } : {}), ...(s.w ? { w: s.w } : {}) }; });
  await fs.writeFile(`${OUT}/index.json`, JSON.stringify({ built: Date.now(), arch, hero }));
  return arch;
}
// Publish along the way (every 40 minutes), so a long run shows progress on the site.
const deploy = () => new Promise(ok => {
  if (!process.env.CLOUDFLARE_API_TOKEN) return ok(false);
  execFile("npx", ["--yes", "wrangler@3", "pages", "deploy", "site", "--project-name", "pinup-wall", "--branch", "main", "--commit-dirty=true"], { env: process.env, maxBuffer: 1 << 24 }, e => { log(e ? "Interim deploy failed: " + e.message.split("\n")[0] : "Interim deploy done."); ok(!e); });
});
let lastDeploy = Date.now(), deploying = null;
const maybeDeploy = async () => { if (deploying || Date.now() - lastDeploy < 40 * 60e3) return; lastDeploy = Date.now(); deploying = writeIndex().then(writeSurvey).then(deploy).finally(() => { deploying = null; }); };

// Architect state (used by the index writer).
const state = new Map(idx.arch.map(a => { const o = old.get(a.k) || {}; return [a.k, { b: o.b || 0, v: o.v || 1, dn: o.dn, dh: o.dh || null, w: o.w || null }]; }));
const due = k => { const st = state.get(k); return st.v === RULES ? (st.b || 0) : 0; };
let sw = 0;
// 3. Survey collections (public domain first): HABS/HAER drawing sets and Commons drawing folders, building-first.
// Walls are grouped into collections of up to 60 (one file each); the site loads the collection list in pages.
const S_DIR = OUT + "/survey"; await fs.mkdir(S_DIR, { recursive: true });
const meta = (await pull("data/survey/meta.json")) || { pages: 0, done: {}, groups: [] };
const groups = new Map();  // key -> {k, n, d, b, walls:[{g, place, sheets}]}
// Carry over published collections.
let gc = 0;
const gkeys = meta.groups.slice(); meta.groups = [];
await Promise.all([...Array(12)].map(async () => {
  while (gkeys.length) { const k = gkeys.pop(); const d = await pull("data/a/" + k + ".json"); if (d && d.walls) { groups.set(k, { ...d, k }); gc++; } }
}));
log(`Carried over ${gc} survey collections.`);
// Sheets already on architect walls are not repeated.
const usedSrc = new Set();
for (const f of await fs.readdir(OUT + "/a")) if (!f.startsWith("s-")) { try { const d = JSON.parse(await fs.readFile(OUT + "/a/" + f, "utf8")); for (const x of d.sheets || []) if (x.credit && x.credit.source) usedSrc.add(x.credit.source); } catch (e) {} }
const groupFor = (base, title, blurb) => { let i = 1; while (true) { const k = `s-${base}-${i}`; const g = groups.get(k); if (!g) { const ng = { k, title: i > 1 ? `${title} (${i})` : title, blurb, year: "", walls: [] }; groups.set(k, ng); return ng; } if (g.walls.length < 60) return g; i++; } };
const addWall = (grp, w) => { const sheets = w.sheets.filter(x => !(x.credit && usedSrc.has(x.credit.source))); if (sheets.filter(x => /^(Drawing|Model)/.test(x.s)).length < 5) return false; grp.walls.push({ g: w.g, place: w.place || "", sheets }); grp.b = Date.now(); return true; };
// Museum drawing archives on Europeana (public domain first), one collection per architect.
for (const a of E.EARCH) {
  if (Date.now() - t0 > SURVEY_MS || meta.done["E " + a.k]) continue;
  const recs = await E.euroArchive(a, log);
  const walls = E.euroProjects(a, recs);
  log(`${a.name}: ${recs.length} open sheets, ${walls.length} projects with 5+ sheets.`);
  for (const w of walls) {
    if (meta.done["E " + a.k + " " + w.g]) continue;
    const who = w.author || "Unknown architects";
    const grp = groupFor(a.k + "-" + E.slug(who), `${a.name} · ${who}`, `Drawings from the ${a.name}, in the public domain unless marked. Each wall is one project.`);
    if (addWall(grp, w)) sw++;
    meta.done["E " + a.k + " " + w.g] = 1;
  }
  if (recs.length > 1000) meta.done["E " + a.k] = Date.now();
  maybeDeploy();
}
for (const kind of ["HABS", "HAER"]) {
  if (Date.now() - t0 > SURVEY_MS) break;
  const sets = (await E.surveySets(kind)).filter(x => !meta.done[x.code]);
  log(`${kind}: ${sets.length} new drawing sets with 5+ sheets.`);
  await Promise.all([0, 1, 2, 3, 4, 5].map(async () => {
    while (sets.length && Date.now() - t0 < SURVEY_MS) {
      const set = sets.shift();
      try { const w = await E.surveyWall(set); const st = E.US[set.st] || "Other places";
        const grp = groupFor(kind.toLowerCase() + "-" + E.slug(st), `${kind === "HABS" ? "Historic American Buildings Survey" : "Historic American Engineering Record"} · ${st}`, `Measured drawings made for the ${kind === "HABS" ? "Historic American Buildings Survey" : "Historic American Engineering Record"} (U.S. National Park Service), now in the public domain. Each wall is one surveyed ${kind === "HABS" ? "building" : "structure"}.`);
        if (addWall(grp, { ...w, g: w.g })) { sw++; maybeDeploy(); } meta.done[set.code] = 1; } catch (e) {}
      if (sw && sw % 100 === 0) log(`${sw} survey walls so far…`);
    }
  }));
}
if (Date.now() - t0 < SURVEY_MS) {
  const fc = (await E.folderCandidates()).filter(o => !meta.done["F " + o.name]);
  log(`Commons drawing folders: ${fc.length} new buildings.`);
  await Promise.all([0, 1, 2, 3, 4, 5].map(async () => {
    while (fc.length && Date.now() - t0 < SURVEY_MS) {
      const o = fc.shift();
      try { const w = await E.folderWall(o); const grp = groupFor("drawings-" + E.slug(o.country || "elsewhere"), `Drawing archive · ${o.country || "Elsewhere"}`, "Plans, sections, elevations and models of buildings, gathered from Wikimedia Commons drawing collections. Public-domain sheets first.");
        if (addWall(grp, w)) { sw++; maybeDeploy(); } meta.done["F " + o.name] = 1; } catch (e) {}
    }
  }));
}
await writeSurvey();

async function writeSurvey() {
// Write collections (as architect-style docs) and the paged collection list.
const all = [...groups.values()].filter(g => g.walls.length);
for (const g of all) {
  // Stored once, as walls; the site turns them into sheets when a collection is opened.
  const doc = { title: g.title, year: "", blurb: g.blurb, b: g.b, walls: g.walls, dn: g.walls.reduce((t, w) => t + w.sheets.filter(x => /^(Drawing|Model)/.test(x.s)).length, 0) };
  await fs.writeFile(`${OUT}/a/${g.k}.json`, JSON.stringify(doc));
}
const entries = all.map(g => ({ k: g.k, n: g.title, y: "", d: g.blurb, b: g.b || Date.now(), dn: g.walls.reduce((t, w) => t + w.sheets.length, 0),
  w: g.walls.map(w => { const c = w.sheets.find(x => /^(Drawing|Model)/.test(x.s)) || w.sheets[0]; return { g: w.g, n: w.sheets.filter(x => /^(Drawing|Model)/.test(x.s)).length, c: { src: c.src, full: c.full, w: c.w, h: c.h, s: c.s, credit: c.credit } }; }) }));
entries.sort((a, b) => b.w.length - a.w.length);
const PAGE = 12; let pages = 0;
for (let i = 0; i < entries.length; i += PAGE) await fs.writeFile(`${S_DIR}/${pages++}.json`, JSON.stringify({ arch: entries.slice(i, i + PAGE), hero: {} }));
meta.pages = pages; meta.groups = all.map(g => g.k); meta.walls = all.reduce((t, g) => t + g.walls.length, 0);
await fs.writeFile(`${S_DIR}/meta.json`, JSON.stringify(meta));
return log(`Survey: ${sw} new walls this run; ${meta.walls} survey walls in ${all.length} collections.`);
}

// 5. Architect walls, for the rest of the run: never built first, then the oldest.
const order = idx.arch.slice().sort((x, y) => due(x.k) - due(y.k)).slice(0, BATCH);
let built = 0, drawings = 0;
await Promise.all([0, 1, 2, 3].map(async () => {
  while (order.length && Date.now() - t0 < MAX_MS) {
    const a = order.shift();
    try {
      const doc = await E.buildArchitect(a.q, a.n, { title: a.n, year: a.y, blurb: a.d ? a.d.charAt(0).toUpperCase() + a.d.slice(1) + "." : "" });
      await fs.writeFile(`${OUT}/a/${a.k}.json`, JSON.stringify(doc));
      const first = doc.sheets.find(s => /^(Drawing|Model)/.test(s.s));
      state.set(a.k, { b: Date.now(), v: RULES, dn: doc.dn, dh: first || null, w: wallsOf(doc) });
      built++; drawings += doc.dn;
      log(`${a.n}: ${doc.dn} drawings on ${new Set(doc.sheets.map(s => s.g)).size} walls`);
      maybeDeploy();
    } catch (e) { log(`${a.n}: failed (${e.message})`); }
  }
}));

if (deploying) await deploying;
const arch = await writeIndex();
const total = arch.filter(a => a.b).length;
log(`Built ${built} architects (${drawings} drawings). ${total} of ${arch.length} architects now have walls.`);

await writeSurvey();
