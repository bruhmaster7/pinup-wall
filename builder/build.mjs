import { createHash } from "node:crypto";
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
const { articleTags, baseTags, langOf, indexable, wikidataTags, wikidataSearch, normTags } = await import("./articles.mjs");

const SITE = process.env.SITE_URL || "https://pinup-wall.pages.dev";
const OUT = "site/data";
// Survey collections are stored in 1,024 bundles (data/as/<n>.json, keyed by collection) instead of one file each,
// so the deploy stays far under Cloudflare's 20,000-file limit however many collections there are.
const PACK = 1024, packOf = k => { let h = 2166136261; for (let i = 0; i < k.length; i++) { h ^= k.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) % PACK; };
const packCache = new Map(), pullPacked = async k => { const b = packOf(k); if (!packCache.has(b)) packCache.set(b, pull(`data/as/${b}.json`)); const p = await packCache.get(b); return p && p[k] ? p[k] : pull("data/a/" + k + ".json"); };
const BATCH = +process.env.BATCH || 150;
// Bump when the wall rules change: walls built under older rules are rebuilt first.
const RULES = 2;
const MAX_MS = (+process.env.MAX_MIN || 300) * 60e3;
// Public-domain survey collections go first (most projects per hour); architects get the rest of the run.
const SURVEY_MS = (+process.env.SURVEY_MIN || 150) * 60e3;
// Image tagging (CLIP) gets this long each run, after the survey collections.
const TAG_MS = (+(process.env.TAG_MIN ?? 75)) * 60e3;
const ART_MS = (+(process.env.ART_MIN ?? 50)) * 60e3;  // reading Wikipedia/Wikidata articles for wall tags
const UA = "pinup-wall-builder/1.0 (https://pinup-wall.pages.dev; architecture pin-up site)";
const t0 = Date.now();
const sleep = ms => new Promise(r => setTimeout(r, ms));
// The log also goes to data/build.json, so the admin page can show the latest run's summary.
const LOGS = [];
const log = (...a) => { const l = `[${((Date.now() - t0) / 60e3).toFixed(1)}m] ` + a.join(" "); console.log(l); LOGS.push(l); if (LOGS.length > 400) LOGS.splice(0, LOGS.length - 400); };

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
// Admin settings (set on the admin site, stored in Supabase): hidden walls/collections and switched-off sources.
let CFG = { hidden: [], sources: {} };
if (process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY) {
  try { const r = await fetch(process.env.SUPABASE_URL + "/rest/v1/docs?collection=eq.admin&id=eq.config&select=data", { headers: { apikey: process.env.SUPABASE_ANON_KEY } });
    const j = await r.json(); if (Array.isArray(j) && j[0] && j[0].data) CFG = { hidden: [], sources: {}, ...j[0].data }; console.log("Admin settings loaded."); } catch (e) { console.log("Admin settings unavailable: " + e.message); }
}
const HIDDEN = new Set(CFG.hidden || []);
const on = k => !(CFG.sources && CFG.sources[k] === false);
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
  const arch = idx.arch.map(a => { const s = state.get(a.k); return { ...a, ...(s.b ? { b: s.b, v: s.v } : {}), ...(s.dn != null ? { dn: s.dn } : {}), ...(s.dh ? { dh: s.dh } : {}), ...(s.w ? { w: s.w.filter(w => !HIDDEN.has(a.k) && !HIDDEN.has(a.k + "|" + w.g)).map(w => ({ ...w, t: tagsFor(a.k, w.g, w.c && w.c.src) })) } : {}) }; });
  archEntries = arch.filter(a => a.w);
  await fs.writeFile(`${OUT}/index.json`, JSON.stringify({ built: Date.now(), arch, hero }));
  return arch;
}
// Image tags: src -> "plan,greek,stone", kept in data/tags/c<i>.json shards and carried over between runs.
const TAGS = new Map(), wallSrc = new Map();
{ const tm = await pull("data/tags/meta.json"); const n = (tm && tm.shards) || 0; const ids = [...Array(n).keys()];
  await Promise.all([0, 1, 2, 3].map(async () => { while (ids.length) { const d = await pull("data/tags/c" + ids.pop() + ".json"); if (d) for (const [k, v] of Object.entries(d)) TAGS.set(k, v); } }));
  log(`Carried over tags for ${TAGS.size} images.`); }
// Images that could not be read (count of failed tries); after 2 they are left alone.
const FAIL = new Map(Object.entries((await pull("data/tags/fail.json")) || {}));
// Article tags per wall ("collection|wall" -> {t: [tags], u: article link, at}), kept in 256 bundles.
const ART = new Map(), ARTB = 256;
const xtra = r => ({ ...(r.al && r.al.length ? { al: r.al } : {}), ...(r.ty && r.ty.length ? { ty: r.ty } : {}), ...(r.pl && r.pl.length ? { pl: r.pl } : {}), ...(r.cat ? { cat: r.cat } : {}) });
await Promise.all([...Array(ARTB).keys()].map(async i => { const d = await pull(`data/articles/b${i}.json`); if (d) for (const [k, v] of Object.entries(d)) ART.set(k, v); }));
if (ART.size) log(`Carried over article tags for ${ART.size} walls.`);
// Drawings the finder turned up ("collection|wall" -> {at, name, sheets}), waiting for approval in admin.
const FINDS = new Map(Object.entries((await pull("data/finds.json")) || {}));
// Town-level locations for walls without their own coordinates ("place" -> [lat, lon] or 0 when not found).
const GEO = new Map(Object.entries((await pull("data/geo.json")) || {}));
const placeOf = w => { const p = String(w.place || "").trim() || String(w.g).split(/,\s*/).slice(1).join(", "); return p.replace(/\s+/g, " ").slice(0, 120); };
// Once: give TU Berlin and other Europeana-sourced images another try, now through Europeana's thumbnails.
if (FAIL.get("__v") !== 2) { for (const k of [...FAIL.keys()]) if (/tu-berlin\.de|albertina\.at|landesarchiv-bw\.de/.test(k)) FAIL.delete(k); FAIL.set("__v", 2); }
const tagsFor = (k, g, cover) => { const cnt = new Map();
  for (const s of (wallSrc.get(k + "|" + g) || (cover ? [cover] : []))) for (const id of String(TAGS.get(s) || "").split("|")[0].split(",").filter(Boolean)) cnt.set(id, (cnt.get(id) || 0) + 1);
  const t = [...cnt].sort((a, b) => b[1] - a[1]).map(x => x[0]).slice(0, 8); return t.length ? t : undefined; };
let surveyEntries = [], archEntries = [];
const LIKE = new Map(), WT = new Map(); let LIKE_AT = 0;
// A wall's search tags: what the images show, what its article says, and what its archive, place and captions say.
const wallTags = (g, w, cover) => { const out = new Set(tagsFor(g.k, w.g, cover) || []), a = ART.get(g.k + "|" + w.g);
  if (a && a.t) for (const t of a.t) out.add(t);
  try { for (const t of baseTags(g.k, g.title, w)) out.add(t); } catch (e) {}
  const ed = (CFG.tagEdits || {})[g.k + "|" + w.g]; if (ed) { for (const t of ed.remove || []) out.delete(t); for (const t of ed.add || []) out.add(String(t).toLowerCase()); }
  const t = [...normTags(out)].slice(0, 30); return t.length ? t : undefined; };
async function writeTags() {
  await fs.mkdir(OUT + "/articles", { recursive: true });
  const ab = [...Array(ARTB)].map(() => ({})); for (const [k, v] of ART) ab[packOf(k) % ARTB][k] = v;
  await Promise.all(ab.map((d, i) => fs.writeFile(`${OUT}/articles/b${i}.json`, JSON.stringify(d))));
  await fs.writeFile(`${OUT}/finds.json`, JSON.stringify(Object.fromEntries(FINDS)));
  await fs.writeFile(`${OUT}/geo.json`, JSON.stringify(Object.fromEntries(GEO)));
  await fs.mkdir(OUT + "/tags/idx", { recursive: true });
  const all = [...TAGS], SH = 20000; let shards = 0;
  for (let i = 0; i < all.length; i += SH) await fs.writeFile(`${OUT}/tags/c${shards++}.json`, JSON.stringify(Object.fromEntries(all.slice(i, i + SH))));
  // One index file per tag: the walls carrying it, grouped by collection, so search can reach walls not loaded yet.
  const by = new Map();
  const { WORDS } = await import("./tagger.mjs");
  // Index files only for the image tagger's vocabulary and the fixed article vocabulary, named safely (town hall -> town-hall).
  const idxOK = id => Object.prototype.hasOwnProperty.call(WORDS, id) || indexable(id), fileOf = id => String(id).replace(/[^a-z0-9]+/g, "-");
  for (const e of archEntries.concat(surveyEntries)) for (const w of e.w || []) if ((w.n || 0) >= 1 || (w.p || 0) >= 1) for (const id of w.t || []) { if (!idxOK(id)) continue;
    if (!by.has(id)) by.set(id, []); by.get(id).push([e, w]); }
  for (const [id, l] of by) {
    l.sort((x, y) => (y[1].n || 0) - (x[1].n || 0)); const grp = new Map();
    for (const [e, w] of l.slice(0, 1500)) { if (!grp.has(e.k)) grp.set(e.k, { k: e.k, n: e.n, y: e.y || "", d: e.d || "", dn: e.dn, w: [] }); grp.get(e.k).w.push(w); }
    await fs.writeFile(`${OUT}/tags/idx/${fileOf(id)}.json`, JSON.stringify({ arch: [...grp.values()], hero: {} }));
  }
  await fs.writeFile(`${OUT}/tags/words.json`, JSON.stringify({ words: WORDS, tags: [...by.keys()] }));
  await fs.writeFile(`${OUT}/tags/fail.json`, JSON.stringify(Object.fromEntries(FAIL)));
  await fs.writeFile(`${OUT}/build.json`, JSON.stringify({ at: Date.now(), started: t0, run: process.env.GITHUB_RUN_ID || "", lines: LOGS.slice(-200) }));
  const { TAGV, MODEL } = await import("./tagger.mjs");
  await fs.writeFile(`${OUT}/tags/meta.json`, JSON.stringify({ shards, images: TAGS.size, current: [...TAGS.values()].filter(v => String(v).split("|")[2] === TAGV).length, failed: [...FAIL.values()].filter(n => n >= 2).length, v: TAGV, model: MODEL }));
}
// Publish along the way (every 40 minutes), so a long run shows progress on the site.
const deploy = () => new Promise(ok => {
  if (!process.env.CLOUDFLARE_API_TOKEN) return ok(false);
  execFile("npx", ["--yes", "wrangler@3", "pages", "deploy", "site", "--project-name", "pinup-wall", "--branch", "main", "--commit-dirty=true"], { env: process.env, maxBuffer: 1 << 24 }, e => { log(e ? "Interim deploy failed: " + e.message.split("\n")[0] : "Interim deploy done."); ok(!e); });
});
let lastDeploy = Date.now(), deploying = null;
const maybeDeploy = async () => { if (deploying || Date.now() - lastDeploy < 40 * 60e3) return; lastDeploy = Date.now(); deploying = writeIndex().then(writeSurvey).then(writeTags).then(deploy).finally(() => { deploying = null; }); };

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
  while (gkeys.length) { const k = gkeys.pop(); const d = await pullPacked(k); if (d && d.walls) { groups.set(k, { ...d, k }); gc++; } }
}));
log(`Carried over ${gc} survey collections.`);
// One-time repair (Dec 2026): the first fingerprints of the new tagger wrongly removed thousands of drawings as "repeats".
// Put back every wall and drawing from the last deploy before that; the duplicate check then runs again with the fixed fingerprints.
const RESTORE = "https://1b22dfd7.pinup-wall.pages.dev";
if (!meta.restored1) {
  const pullR = async p => { try { const r = await fetch(RESTORE + "/" + p); if (r.ok) return await r.json(); } catch (e) {} return null; };
  const om = await pullR("data/survey/meta.json"); let rw = 0, rs = 0, read = 0;
  if (om && om.groups && om.groups.length) { const ks = om.groups.slice();
    await Promise.all([...Array(8)].map(async () => { while (ks.length) { const k = ks.pop(); const d = await pullR("data/a/" + k + ".json"); if (!d || !d.walls) continue; read++;
      let g = groups.get(k); if (!g) { g = { ...d, k, walls: [] }; groups.set(k, g); }
      const byName = new Map(g.walls.map(w => [w.g, w]));
      for (const ow of d.walls) { const cw = byName.get(ow.g);
        if (!cw) { g.walls.push(ow); rw++; continue; }
        const now = new Set(cw.sheets.map(x => x.src)), old = new Set(ow.sheets.map(x => x.src)), miss = ow.sheets.filter(x => !now.has(x.src)).length;
        if (miss) { cw.sheets = ow.sheets.concat(cw.sheets.filter(x => !old.has(x.src))); rs += miss; } } } }));
    if (read >= om.groups.length * 0.9) { meta.restored1 = Date.now(); log(`Repair: put back ${rw} walls and ${rs} drawings removed by the faulty fingerprints.`); }
    else log(`Repair: read only ${read} of ${om.groups.length} earlier collections; will finish next run.`); }
  else log("Repair: the earlier copy could not be read; will try again next run.");
}
// Sheets already on architect walls are not repeated.
const usedSrc = new Set();
for (const f of await fs.readdir(OUT + "/a")) if (!f.startsWith("s-")) { try { const d = JSON.parse(await fs.readFile(OUT + "/a/" + f, "utf8")); for (const x of d.sheets || []) if (x.credit && x.credit.source) usedSrc.add(x.credit.source); } catch (e) {} }
const groupFor = (base, title, blurb) => { let i = 1; while (true) { const k = `s-${base}-${i}`; const g = groups.get(k); if (!g) { const ng = { k, title: i > 1 ? `${title} (${i})` : title, blurb, year: "", walls: [] }; groups.set(k, ng); return ng; } if (g.walls.length < 60) return g; i++; } };
// A wall with 5+ drawings goes on the main collection; 1 to 4 drawings go on its "Small sets" twin, which the site keeps out of the main feeds.
const HIST = {};
const tally = (src, n) => { const h = HIST[src] || (HIST[src] = [0, 0, 0, 0, 0, 0]); h[Math.min(n, 5)]++; };
const smallFor = grp => { const base = grp.k.replace(/^s-/, "").replace(/-\d+$/, ""), t = String(grp.title || "").replace(/ \(\d+\)$/, "");
  return groupFor("small-" + base, "Small sets · " + t, "Buildings with only 1 to 4 drawings in the open archives. " + (grp.blurb || "")); };
// Buildings with no drawings but 5+ photographs go on "Photo sets" collections, tagged apart from the drawing walls.
const PHIST = {};
const photoFor = grp => { const base = grp.k.replace(/^s-/, "").replace(/-\d+$/, ""), t = String(grp.title || "").replace(/ \(\d+\)$/, "");
  return groupFor("photo-" + base, "Photo sets · " + t, "Buildings documented in photographs only, from the open archives. " + (grp.blurb || "")); };
const addWall = (grp, w) => { const sheets = w.sheets.filter(x => !(x.credit && usedSrc.has(x.credit.source)));
  const dn = sheets.filter(x => /^(Drawing|Model)/.test(x.s)).length; tally(grp.k.replace(/^s-/, "").split("-")[0], dn);
  if (dn < 1) { const pn = sheets.filter(x => /^Photo/.test(x.s)).length; if (pn < 5) return false;
    const src = grp.k.replace(/^s-/, "").split("-")[0]; PHIST[src] = (PHIST[src] || 0) + 1;
    const pg = photoFor(grp); pg.walls.push({ g: w.g, place: w.place || "", sheets }); pg.b = Date.now(); return true; }
  const g = dn >= 5 ? grp : smallFor(grp);
  g.walls.push({ g: w.g, place: w.place || "", sheets }); g.b = Date.now(); return true; };
// Sources that had nothing new are left alone for a few days instead of being re-read every run.
meta.empty = meta.empty || {};
const resting = (k, days) => meta.empty[k] && Date.now() - meta.empty[k] < days * 864e5;
const rest = (k, nothing) => { if (nothing) meta.empty[k] = Date.now(); else delete meta.empty[k]; };
// Museum drawing archives on Europeana (public domain first), one collection per architect.
for (const a of E.EARCH) {
  const dk = "E " + a.k + (a.v ? " v" + a.v : "");
  if (Date.now() - t0 > SURVEY_MS || meta.done[dk] || !on(a.k) || resting(dk, 7)) continue;
  const recs = await E.euroArchive(a, log);
  const walls = E.euroProjects(a, recs);
  log(`${a.name}: ${recs.length} open sheets, ${walls.length} projects with drawings.`);
  let added = 0; const why = { done: 0, few: 0 };
  const have = new Set([...groups.values()].filter(g => g.k.startsWith("s-" + a.k + "-") || g.k.startsWith("s-small-" + a.k + "-") || g.k.startsWith("s-photo-" + a.k + "-")).flatMap(g => g.walls.map(w => w.g)));
  for (const w of walls) {
    if (have.has(w.g)) { why.done++; continue; }
    const who = w.author || "Unknown architects";
    const grp = groupFor(a.k + "-" + E.slug(who), `${a.name} · ${who}`, `Drawings from the ${a.name}, in the public domain unless marked. Each wall is one project.`);
    // Only projects that made it onto a wall are marked done, so a project turned away now can come in after a fix.
    if (addWall(grp, w)) { sw++; added++; meta.done["E " + a.k + " " + w.g] = 1; } else why.few++;
  }
  log(`${a.name}: ${added} new walls (${why.done} already on the site, ${why.few} with no drawings left after removing repeats).`);
  if (recs.length > 0) meta.done[dk] = Date.now(); else rest(dk, true);
  maybeDeploy();
}
for (const kind of ["HABS", "HAER"]) {
  if (Date.now() - t0 > SURVEY_MS) break;
  if (!on(kind.toLowerCase()) || resting(kind + "2", 3)) continue;
  const sets = (await E.surveySets(kind)).filter(x => !meta.done[x.code]);
  log(`${kind}: ${sets.length} new drawing sets.`); rest(kind + "2", !sets.length);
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
// HABS/HAER sites documented in photographs only: one state at a time, carrying on from where the last run stopped.
if (on("habsphotos")) {
  const states = Object.keys(E.US), jobs = []; for (const kind of ["HABS", "HAER"]) for (const st of states) jobs.push([kind, st]);
  let i = meta.hp || 0, done = 0, made = 0;
  while (done < jobs.length && Date.now() - t0 < SURVEY_MS * 0.8) {
    const [kind, st] = jobs[i % jobs.length]; i++; done++;
    try { const sets = (await E.photoSets(kind, st)).filter(x => !meta.done[x.code] && !meta.done["P " + x.code]);
      await Promise.all([0, 1, 2].map(async () => { while (sets.length && Date.now() - t0 < SURVEY_MS) { const set = sets.shift();
        try { const w = await E.photoWall(set); const stn = E.US[st] || "Other places";
          const grp = groupFor(kind.toLowerCase() + "-" + E.slug(stn), `${kind === "HABS" ? "Historic American Buildings Survey" : "Historic American Engineering Record"} · ${stn}`, `Photographs and drawings made for the ${kind === "HABS" ? "Historic American Buildings Survey" : "Historic American Engineering Record"}, public domain.`);
          if (addWall(grp, w)) { sw++; made++; maybeDeploy(); } meta.done["P " + set.code] = 1; } catch (e) {} } }));
    } catch (e) { log(`${kind} ${st} photos: ${e.message}`); }
    meta.hp = i % jobs.length;
  }
  log(`HABS/HAER photographs: ${done} states read, ${made} new photo walls.`);
}
if (Date.now() - t0 < SURVEY_MS && on("folders") && !resting("folders2", 3)) {
  const fc = (await E.folderCandidates()).filter(o => !meta.done["F " + o.name]);
  log(`Commons drawing folders: ${fc.length} new buildings.`); rest("folders2", !fc.length);
  await Promise.all([0, 1, 2, 3, 4, 5].map(async () => {
    while (fc.length && Date.now() - t0 < SURVEY_MS) {
      const o = fc.shift();
      try { const w = await E.folderWall(o); const grp = groupFor("drawings-" + E.slug(o.country || "elsewhere"), `Drawing archive · ${o.country || "Elsewhere"}`, "Plans, sections, elevations and models of buildings, gathered from Wikimedia Commons drawing collections. Public-domain sheets first.");
        if (addWall(grp, w)) { sw++; maybeDeploy(); } meta.done["F " + o.name] = 1; } catch (e) {}
    }
  }));
}
// Building sweep (runs until the survey time is used up, then resumes next run where it stopped).
if (Date.now() - t0 < SURVEY_MS && on("sweep")) {
  const st = (await pull("data/sweep/state.json")) || { t: 0, off: 0, hits: [] };
  const hits = new Set(st.hits || []), tasks = E.sweepTasks(); let seen = 0, added = 0;
  const saveSweep = async () => { await fs.mkdir(OUT + "/sweep", { recursive: true }); await fs.writeFile(`${OUT}/sweep/state.json`, JSON.stringify({ t: st.t, off: st.off, hits: [...hits], tasks: tasks.length, at: Date.now() })); };
  log(`Building sweep: task ${st.t + 1} of ${tasks.length}, ${hits.size} buildings found so far.`);
  while (st.t < tasks.length && Date.now() - t0 < SURVEY_MS) {
    const task = tasks[st.t];
    let page; try { page = await E.sweepPage(task, st.off); } catch (e) { page = { ids: [], total: 0 }; }
    const cand = (await E.sweepCheck(page.ids.filter(q => !hits.has(q)), E.SW_COUNTRIES[task[1]]).catch(() => []));
    seen += page.ids.length;
    await Promise.all([0, 1, 2].map(async () => { while (cand.length) { const o = cand.shift();
      try { const w = await E.sweepWall({ ...o, photos: on("sweepphotos") }); if (w) { const grp = groupFor("drawings-" + E.slug(o.country || "elsewhere"), `Drawing archive · ${o.country || "Elsewhere"}`, "Plans, sections, elevations and models of buildings, gathered from Wikimedia Commons. Public-domain sheets first.");
        if (addWall(grp, w)) { added++; sw++; hits.add(o.q); maybeDeploy(); } } } catch (e) {} } }));
    // Next page, or next task (search results stop at 10,000; the "desc" pass covers the other end of big sets).
    const more = page.ids.length === 500 && st.off + 500 < 10000 && !(task[2] === "desc" && page.total <= 10000);
    if (more) st.off += 500; else { st.t++; st.off = 0; if (task[2] === "asc" && page.total <= 10000 && st.t < tasks.length && tasks[st.t][2] === "desc") st.t++; }
    if (seen % 5000 < 500) { log(`Sweep: ${seen} buildings checked, ${added} new walls.`); await saveSweep(); }
  }
  await saveSweep();
  log(`Building sweep: ${seen} buildings checked this run, ${added} new walls (task ${st.t} of ${tasks.length}).`);
}
await writeSurvey();

async function writeSurvey() {
// Duplicates: same scan from two archives, and the same building from two archives (see dedupe.mjs).
{ const archWalls = [];
  for (const f of await fs.readdir(OUT + "/a")) if (!f.startsWith("s-")) { try { const d = JSON.parse(await fs.readFile(OUT + "/a/" + f, "utf8")); const by = new Map();
    for (const x of d.sheets || []) { if (!by.has(x.g)) by.set(x.g, []); by.get(x.g).push(x); } for (const [g, sheets] of by) archWalls.push({ k: f.replace(/\.json$/, ""), g, sheets }); } catch (e) {} }
  const { dedupe } = await import("./dedupe.mjs");
  // Repeats are found by the pixel fingerprint only (the 4th field). A safety stop: if one pass would take out more
  // than 300 images, something is wrong with the fingerprints, so nothing is removed and it is logged instead.
  const trial = new Map([...groups].map(([k, g]) => [k, { ...g, walls: g.walls.map(w => ({ ...w, sheets: w.sheets.slice() })) }]));
  let rep = dedupe({ groups: trial, archWalls, hidden: HIDDEN, sigOf: s => String(TAGS.get(s) || "").split("|")[3] || "" });
  if (rep.sheets > 300) { log(`Duplicates: ${rep.sheets} repeats found in one pass, too many to trust; nothing removed.`);
    rep = dedupe({ groups, archWalls, hidden: HIDDEN, sigOf: () => "" }); }
  else for (const [k, g] of trial) groups.set(k, g);
  // Walls that fell under 5 drawings once repeats were taken out move to the small sets instead of disappearing.
  for (const { grp, w } of rep.demoted || []) { const sg = smallFor(grp); if (!sg.walls.some(x => x.g === w.g)) sg.walls.push(w); }
  if ((rep.demoted || []).length) log(`Duplicates: ${rep.demoted.length} walls moved to small sets.`);
  await fs.writeFile(`${OUT}/dedupe.json`, JSON.stringify(rep));
  if (rep.sheets || rep.walls || rep.merged.length) log(`Duplicates: ${rep.sheets} repeated images removed, ${rep.merged.length} walls merged, ${rep.walls} walls too small after that.`); }
// Write collections (as architect-style docs) and the paged collection list.
// Admin edits: merge walls ("collection|wall" -> "collection|wall"), rename walls, add or remove tags.
for (const [from, to] of Object.entries(CFG.merges || {})) { const [fk, fg] = from.split("|"), [tk, tg] = String(to).split("|"), F = groups.get(fk), T2 = groups.get(tk);
  if (!F || !T2 || from === to) continue; const fw = F.walls.find(w => w.g === fg), tw = T2.walls.find(w => w.g === tg); if (!fw || !tw) continue;
  const seen = new Set(tw.sheets.map(x => x.src)); for (const x of fw.sheets) if (!seen.has(x.src) && tw.sheets.length < 30) { tw.sheets.push(x); seen.add(x.src); }
  F.walls = F.walls.filter(w => w !== fw); }
// Walls that turn out to be the same building (same Wikidata item) become one wall: the sheets move to the first one found,
// main collections before small and photo sets.
{ const first = new Map(), rk = k => k.startsWith("s-photo-") ? 2 : k.startsWith("s-small-") ? 1 : 0; let merged = 0;
  for (const g of [...groups.values()].sort((a, b) => rk(a.k) - rk(b.k))) for (const w of [...g.walls]) { const a = ART.get(g.k + "|" + w.g), q = a && a.q; if (!q) continue;
    const f = first.get(q); if (!f) { first.set(q, w); continue; } if (f === w) continue;
    const seen = new Set(f.sheets.map(x => x.src)); for (const x of w.sheets) if (!seen.has(x.src) && f.sheets.length < 30) { f.sheets.push(x); seen.add(x.src); }
    g.walls = g.walls.filter(x => x !== w); merged++; }
  if (merged) log(`Names: ${merged} walls of the same building merged.`); }
// Display names: an admin rename first, then the building's English name from Wikidata, else the archive's title.
const RN = Object.assign({}, CFG.renames || {});
for (const g of groups.values()) for (const w of g.walls) { const key = g.k + "|" + w.g, a = ART.get(key);
  if (!RN[key] && a && a.n && a.n.toLowerCase() !== String(w.g).toLowerCase() && !/^Q\d+$/.test(a.n)) RN[key] = a.n; }
// Approved finds: drawings the finder turned up and admin approved join their wall (up to 30 sheets).
{ let added = 0; for (const [key, v] of Object.entries(CFG.finds || {})) { if (v === "no") continue; const f = FINDS.get(key); if (!f || !f.sheets) continue;
    const [k, ...rest] = key.split("|"), g = groups.get(k), w = g && g.walls.find(x => x.g === rest.join("|")); if (!w) continue;
    const ok = Array.isArray(v) ? new Set(v) : null, seen = new Set(w.sheets.map(x => x.src));
    for (const x of f.sheets) if ((!ok || ok.has(x.src)) && !seen.has(x.src) && w.sheets.length < 30) { w.sheets.unshift(x); seen.add(x.src); added++; } }
  if (added) log(`Finder: ${added} approved drawings added to their walls.`); }
// One building under different names in different archives (e.g. "Rotes Rathaus" and "Berlin Town Hall"): a wall with no
// Wikidata match joins the wall whose building lists its exact name among its labels and aliases. Short or generic names never match.
{ const norm = x => String(x).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  const GENERIC = /^(the )?(house|church|chapel|villa|school|hall|tower|bridge|station|castle|palace|museum|library|town hall|city hall|rathaus|kirche|kerk|kyrka|eglise|iglesia|chiesa|farm|barn|mill|monument|building|residence|haus|huis|hus)( \d+)?$/;
  const byName = new Map(), rk = k => k.startsWith("s-photo-") ? 2 : k.startsWith("s-small-") ? 1 : 0;
  for (const g of [...groups.values()].sort((a, b) => rk(a.k) - rk(b.k))) for (const w of g.walls) { const a = ART.get(g.k + "|" + w.g); if (!a || !a.q) continue;
    for (const n of [w.g, a.n, ...(a.al || [])]) { const m = norm(String(n || "").split(/,\s/)[0]); if (m.length >= 8 && m.includes(" ") && !GENERIC.test(m) && !byName.has(m)) byName.set(m, w); } }
  let joined = 0;
  for (const g of groups.values()) for (const w of [...g.walls]) { const a = ART.get(g.k + "|" + w.g); if (a && a.q) continue;
    const t = byName.get(norm(String(w.g).split(/,\s/)[0])); if (!t || t === w) continue;
    const seen = new Set(t.sheets.map(x => x.src)); for (const x of w.sheets) if (!seen.has(x.src) && t.sheets.length < 30) { t.sheets.push(x); seen.add(x.src); }
    g.walls = g.walls.filter(x => x !== w); joined++; if (joined >= 2000) break; }
  if (joined) log(`Names: ${joined} walls joined the same building under another name.`); }
// Scale and sheet size read from captions: "1:100", "M 1:50", "Maßstab 1:200", 1/8" = 1'-0", and "45 x 60 cm".
// A sheet with a known size hangs at that size; a known scale is shown with a scale bar when the sheet is opened.
{ const NICE = new Set([1, 2, 5, 10, 20, 25, 33, 50, 75, 100, 125, 150, 192, 200, 250, 300, 400, 500, 600, 750, 1000, 1250, 1500, 2000, 2500, 5000, 10000, 25000]);
  const KW = /(m\.?|massstab|maßstab|scale|skala|schaal|echelle|échelle|scala|escala|mst\.?)\s*$/i; let sc = 0, sz = 0;
  for (const g of groups.values()) for (const w of g.walls) for (const x of w.sheets) { const t = `${x.s || ""} ${x.name || ""} ${x.t || ""}`;
    if (!x.sc) { let m, r = 0; const re = /1\s*:\s*(\d{1,5}(?:[.,]\d{3})?)\b/g;
      while ((m = re.exec(t))) { const n = +m[1].replace(/[.,]/g, ""); if (NICE.has(n) || KW.test(t.slice(0, m.index))) { r = n; break; } }
      if (!r) { const i = t.match(/(\d+(?:\/\d+)?|\d+ \d+\/\d+)\s*(?:"|''|in\.?|inch(?:es)?)\s*=\s*1\s*(?:'|ft\.?|foot|feet)/i);
        if (i) { const v = i[1].split(" ").reduce((s2, p2) => s2 + (p2.includes("/") ? +p2.split("/")[0] / +p2.split("/")[1] : +p2), 0); if (v > 0) r = Math.round(12 / v); } }
      if (r > 0 && r <= 25000) { x.sc = r; sc++; } }
    const d = t.match(/(\d{1,3}(?:[.,]\d)?)\s*[x×]\s*(\d{1,3}(?:[.,]\d)?)\s*(cm|mm|in)\b/i);
    if (d && !x.pz) { const f = d[3].toLowerCase() === "cm" ? 1 / 2.54 : d[3].toLowerCase() === "mm" ? 1 / 25.4 : 1, a = +d[1].replace(",", ".") * f, b = +d[2].replace(",", ".") * f;
      // Captions give height x width; keep the image's orientation either way.
      if (a > 3 && b > 3 && a < 200 && b < 200) { const land = (x.w || 1) >= (x.h || 1), L = Math.max(a, b), S2 = Math.min(a, b); x.w = +(land ? L : S2).toFixed(1); x.h = +(land ? S2 : L).toFixed(1); x.pz = 1; sz++; } } }
  if (sc || sz) log(`Scale: ${sc} sheets with a scale, ${sz} with a real sheet size.`); }
const all = [...groups.values()].filter(g => g.walls.length);
// Walls like this: for every wall, six others sharing its rarest tags (type, style, material, structure, period, place,
// what the drawings show), favouring walls with more drawings and other collections. Stored on the wall as [collection, wall, cover, drawings].
// Recomputed at most once an hour (the survey is rewritten after every phase).
if (Date.now() - LIKE_AT > 60 * 60e3) { LIKE_AT = Date.now(); LIKE.clear(); WT.clear(); const tL = Date.now(), list = [], df = new Map(), isD = x => /^(Drawing|Model)/.test(x.s);
  for (const g of all) for (const w of g.walls) { const c = w.sheets.find(isD) || w.sheets[0]; if (!c) continue; const t = wallTags(g, w, c) || [];
    WT.set(g.k + "|" + w.g, t); if (t.length < 3) continue; const it = { g, w, c, t, n: w.sheets.filter(isD).length }; list.push(it); for (const x of new Set(t)) df.set(x, (df.get(x) || 0) + 1); }
  const N = list.length, idf = x => Math.log(N / (df.get(x) || 1)), post = new Map(), MAXP = Math.max(200, Math.min(1500, N / 20));
  list.forEach((it, i) => { for (const x of new Set(it.t)) if ((df.get(x) || 0) <= MAXP) { if (!post.has(x)) post.set(x, []); post.get(x).push(i); } });
  for (let i = 0; i < N && Date.now() - tL < 6 * 60e3; i++) { const it = list[i], score = new Map();
    const mine = [...new Set(it.t)].filter(x => post.has(x)).sort((a, b) => df.get(a) - df.get(b)).slice(0, 10);
    for (const x of mine) { const wgt = idf(x); for (const j of post.get(x)) if (j !== i) score.set(j, (score.get(j) || 0) + wgt); }
    const top = [...score].map(([j, v]) => { const o = list[j]; return [j, v * (1 + Math.log1p(o.n) / 3) * (o.g.k === it.g.k ? 0.8 : 1)]; }).filter(x => x[1] > 6).sort((a, b) => b[1] - a[1]);
    const out = [], seenName = new Set([String(it.w.g).toLowerCase()]);
    for (const [j] of top) { const o = list[j], nm = String(RN[o.g.k + "|" + o.w.g] || o.w.g); if (seenName.has(nm.toLowerCase())) continue; seenName.add(nm.toLowerCase());
      out.push([o.g.k, nm, o.c.src, o.n]); if (out.length >= 6) break; }
    if (out.length) LIKE.set(it.g.k + "|" + it.w.g, out); }
  log(`Like this: ${LIKE.size} of ${N} walls have similar walls.`);
}
// Precedent studies: six walls of one building type from one century, from different collections where possible.
// Candidates go to data/studies.json; only studies approved in admin appear on the site. Approvals and rejections
// teach it which types and centuries to put forward first.
{ const TYPESET = new Set(["cathedral", "church", "monastery", "mosque", "synagogue", "temple", "palace", "castle", "fortress", "villa", "house", "housing", "school", "university", "library", "museum", "theatre", "station", "airport", "bridge", "tower", "skyscraper", "hospital", "factory", "warehouse", "market", "town hall", "courthouse", "bank", "hotel", "office", "stadium", "pavilion", "garden", "cemetery", "monument", "lighthouse", "farm"]);
  const ST = CFG.studies || {}, like = new Map(), bump = (k, v) => like.set(k, (like.get(k) || 0) + v);
  for (const [id, v] of Object.entries(ST)) { const [ty, ce] = id.split("~"); const d = v === "ok" ? 1 : v === "no" ? -1 : 0; bump("t:" + ty, d); bump("c:" + ce, d); }
  const by = new Map(), isD = x => /^(Drawing|Model)/.test(x.s);
  for (const g of all) for (const w of g.walls) { const t = WT.get(g.k + "|" + w.g) || [], n = w.sheets.filter(isD).length; if (n < 3) continue;
    const ty = t.find(x => TYPESET.has(x)), ce = t.find(x => /^\d{1,2}(st|nd|rd|th) century$/.test(x)); if (!ty || !ce) continue;
    const id = ty + "~" + ce; if (!by.has(id)) by.set(id, []); by.get(id).push({ g, w, n, c: w.sheets.find(isD) }); }
  const cands = [];
  for (const [id, ws] of by) { if (ws.length < 6 || ST[id] === "no") continue; ws.sort((a, b) => b.n - a.n); const pick = [], ks = new Set();
    for (const x of ws) if (!ks.has(x.g.k) && pick.length < 6) { pick.push(x); ks.add(x.g.k); } for (const x of ws) if (pick.length < 6 && !pick.includes(x)) pick.push(x);
    const [ty, ce] = id.split("~"), sum = pick.reduce((t, x) => t + Math.min(x.n, 20), 0);
    cands.push({ id, title: `${(t => t.charAt(0).toUpperCase() + t.slice(1))(/(ch|sh|ss|x)$/.test(ty) ? ty + "es" : /[^aeiou]y$/.test(ty) ? ty.slice(0, -1) + "ies" : /^(housing)$/.test(ty) ? ty : ty + "s")}, ${ce}`, n: ws.length, st: ST[id] || "", score: Math.round(sum * (1 + 0.4 * (like.get("t:" + ty) || 0) + 0.25 * (like.get("c:" + ce) || 0)) * 10) / 10,
      w: pick.map(x => [x.g.k, RN[x.g.k + "|" + x.w.g] || x.w.g, x.c.src, x.n]) }); }
  cands.sort((a, b) => (b.st === "ok") - (a.st === "ok") || b.score - a.score);
  await fs.writeFile(`${OUT}/studies.json`, JSON.stringify({ at: Date.now(), studies: cands.filter(c => c.st === "ok"), pending: cands.filter(c => !c.st).slice(0, 80) }));
  log(`Studies: ${cands.filter(c => c.st === "ok").length} approved, ${cands.filter(c => !c.st).length} waiting for review.`); }

const bundles = new Map();
for (const g of all) {
  // Stored once, as walls; the site turns them into sheets when a collection is opened.
  const doc = { title: g.title, year: "", blurb: g.blurb, b: g.b, walls: g.walls.map(w => { const l = LIKE.get(g.k + "|" + w.g), o = RN[g.k + "|" + w.g] ? { ...w, g: RN[g.k + "|" + w.g] } : { ...w }; if (l) o.l = l; return o; }), dn: g.walls.reduce((t, w) => t + w.sheets.filter(x => /^(Drawing|Model)/.test(x.s)).length, 0) };
  const b = packOf(g.k); if (!bundles.has(b)) bundles.set(b, {}); bundles.get(b)[g.k] = doc;
}
await fs.mkdir(`${OUT}/as`, { recursive: true });
for (const f of await fs.readdir(OUT + "/a")) if (f.startsWith("s-")) await fs.unlink(`${OUT}/a/${f}`).catch(() => {});
for (const [b, docs] of bundles) await fs.writeFile(`${OUT}/as/${b}.json`, JSON.stringify(docs));
const entries = all.map(g => ({ k: g.k, n: g.title, y: "", d: g.blurb, b: g.b || Date.now(), dn: g.walls.reduce((t, w) => t + w.sheets.length, 0),
  w: g.walls.map(w => { const c = w.sheets.find(x => /^(Drawing|Model)/.test(x.s)) || w.sheets[0]; const nd = w.sheets.filter(x => /^(Drawing|Model)/.test(x.s)).length; return { g: RN[g.k + "|" + w.g] || w.g, ...(RN[g.k + "|" + w.g] ? { o: w.g } : {}), n: nd, p: w.sheets.length - nd, t: (RN[g.k + "|" + w.g] ? [...(wallTags(g, w, c.src) || []), String(w.g).toLowerCase().slice(0, 80)] : wallTags(g, w, c.src)), c: { src: c.src, full: c.full, w: c.w, h: c.h, s: c.s, credit: c.credit } }; }) }));
surveyEntries = entries;
// Main collections first (the site reads pages in order), small sets after.
const rank = k => k.startsWith("s-photo-") ? 2 : k.startsWith("s-small-") ? 1 : 0;
entries.sort((a, b) => (rank(a.k) - rank(b.k)) || b.w.length - a.w.length);
const PAGE = 12; let pages = 0;
for (let i = 0; i < entries.length; i += PAGE) await fs.writeFile(`${S_DIR}/${pages++}.json`, JSON.stringify({ arch: entries.slice(i, i + PAGE), hero: {} }));
// The map: every wall whose building has coordinates, with its year, kind, collection and data page (so a pin can open it).
{ const ks = [], ki = new Map(), pts = [], byKey = new Map(all.map(g => [g.k, g]));
  entries.forEach((e, i) => { const g = byKey.get(e.k); if (!g) return; const page = Math.floor(i / PAGE), kind = e.k.startsWith("s-photo-") ? 2 : e.k.startsWith("s-small-") ? 1 : 0;
    g.walls.forEach((w, j) => { const a = ART.get(g.k + "|" + w.g); let c = a && a.c, approx = 0;
      // No coordinates of its own: its town's, nudged a little (by its name) so walls in one town don't sit on one spot.
      if (!c) { const t = GEO.get(placeOf(w)); if (!t) return; let h = 2166136261; const s2 = g.k + w.g; for (let q = 0; q < s2.length; q++) { h ^= s2.charCodeAt(q); h = Math.imul(h, 16777619); }
        const ang = ((h >>> 0) % 3600) / 3600 * 2 * Math.PI, rad = 0.004 + (((h >>> 12) % 1000) / 1000) * 0.018; c = [+(t[0] + rad * Math.sin(ang)).toFixed(4), +(t[1] + rad * Math.cos(ang) / Math.max(.2, Math.cos(t[0] * Math.PI / 180))).toFixed(4)]; approx = 1; }
      if (!ki.has(e.k)) { ki.set(e.k, ks.length); ks.push(e.k); }
      const yr = (a && a.y) || +((String(w.sheets.map(x => x.s).join(" ")).match(/\b(1[2-9]\d\d)\b/) || [])[1] || 0);
      const cv = w.sheets.find(x => /^(Drawing|Model)/.test(x.s || "")) || w.sheets[0];
      pts.push([c[0], c[1], yr, kind, ki.get(e.k), page, e.w[j] ? e.w[j].g : w.g, approx, cv ? cv.src : ""]); }); });
  await fs.writeFile(`${OUT}/map.json`, JSON.stringify({ at: Date.now(), k: ks, w: pts })); if (pts.length) log(`Map: ${pts.length} walls with a pin (${pts.filter(x => x[7]).length} placed by town).`); }
// Sitemaps for search engines: one URL per wall (/w/<collection>/<wall>), 40,000 per file, plus robots.txt.
{ const sl = x => String(x).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "x";
  const xe = x => x.replace(/&/g, "&amp;").replace(/</g, "&lt;"), urls = [];
  // Walls with the most drawings first; photo-only walls last.
  const ws = []; for (const e of entries) for (const w of e.w) ws.push([w.n || 0, `${SITE}/w/${encodeURIComponent(e.k)}/${sl(w.g)}`]);
  ws.sort((a, b) => b[0] - a[0]); for (const [, u] of ws) urls.push(u);
  await fs.mkdir("site/sitemaps", { recursive: true }); for (const f of await fs.readdir("site/sitemaps")) await fs.unlink("site/sitemaps/" + f).catch(() => {});
  const day = new Date().toISOString().slice(0, 10), files = [];
  for (let i = 0; i < urls.length; i += 40000) { const n = files.length; files.push(`${SITE}/sitemaps/${n}.xml`);
    await fs.writeFile(`site/sitemaps/${n}.xml`, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.slice(i, i + 40000).map(u => `<url><loc>${xe(u)}</loc></url>`).join("\n")}\n</urlset>\n`); }
  await fs.writeFile("site/sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n<sitemap><loc>${SITE}/</loc></sitemap>\n${files.map(f => `<sitemap><loc>${f}</loc><lastmod>${day}</lastmod></sitemap>`).join("\n")}\n</sitemapindex>\n`.replace(`<sitemap><loc>${SITE}/</loc></sitemap>\n`, ""));
  await fs.writeFile("site/robots.txt", `User-agent: *\nAllow: /\nDisallow: /admin/\nSitemap: ${SITE}/sitemap.xml\n`);
  log(`Sitemap: ${urls.length} wall pages in ${files.length} files.`); }
meta.pages = pages; meta.groups = all.map(g => g.k); meta.walls = all.reduce((t, g) => t + g.walls.length, 0);
meta.small = all.filter(g => g.k.startsWith("s-small-")).reduce((t, g) => t + g.walls.length, 0);
meta.photo = all.filter(g => g.k.startsWith("s-photo-")).reduce((t, g) => t + g.walls.length, 0);
meta.pack = PACK;
await fs.writeFile(`${S_DIR}/meta.json`, JSON.stringify(meta));
const hist = Object.entries(HIST).map(([k, h]) => `${k} ${h.slice(1).join("/")}`).join("; ");
const ten = entries.reduce((t, e) => t + e.w.filter(w => (w.t || []).length >= 10).length, 0);
return log(`Tags: ${ten} of ${meta.walls} walls have 10+ tags. ` + `Survey: ${sw} new walls this run; ${meta.walls} survey walls (${meta.walls - meta.small - meta.photo} with 5+ drawings, ${meta.small} small sets, ${meta.photo} photo sets) in ${all.length} collections.` + (Object.keys(PHIST).length ? ` New photo sets: ${Object.entries(PHIST).map(([k, n]) => k + " " + n).join(", ")}.` : "") + (hist ? ` Walls by drawings 1/2/3/4/5+ this run: ${hist}.` : ""));
}

// The CLIP tagger, loaded once per run.
let tagP = null;
const getTagger = () => tagP || (tagP = (async () => { const T = await import("@huggingface/transformers"), { makeTagger } = await import("./tagger.mjs"); return { T, tagger: await makeTagger(T) }; })());

// Instagram highlights: student posts found under architecture hashtags, reviewed in a GitHub issue, shown as embeds.
if (on("instagram")) try { const { igRun } = await import("./instagram.mjs"); let tg = {}; if (process.env.IG_ACCESS_TOKEN) { try { tg = await getTagger(); } catch (e) {} }
  await igRun({ OUT, pull, log, UA, T: tg.T, tagger: tg.tagger, igHidden: CFG.igHidden, igApproved: CFG.igApproved, igBlocked: CFG.igBlocked }); } catch (e) { log("Instagram step failed: " + e.message); }

// 4. Image tags: look at the images themselves (CLIP), covers of every wall first, then up to 4 sheets a wall.
if (TAG_MS > 0) {
  const tEnd = Math.min(Date.now() + TAG_MS, t0 + MAX_MS - 20 * 60e3);
  const covers = [], rest = [], hintOf = new Map();
  const addWallSrc = (k, g, sheets) => { const l = sheets.filter(x => x && x.src).slice(0, 4); if (!l.length) return;
    for (const x of l) hintOf.set(x.src, (x.s || "") + " · " + g);
    wallSrc.set(k + "|" + g, l.map(x => x.src)); covers.push(l[0].src); rest.push(...l.slice(1).map(x => x.src)); };
  for (const grp of groups.values()) for (const w of grp.walls) addWallSrc(grp.k, w.g, w.sheets.filter(x => /^(Drawing|Model|Photo)/.test(x.s)));
  for (const f of await fs.readdir(OUT + "/a")) if (!f.startsWith("s-")) { try { const d = JSON.parse(await fs.readFile(OUT + "/a/" + f, "utf8")); const k = f.replace(/\.json$/, ""), by = new Map();
    for (const x of d.sheets || []) { if (!by.has(x.g)) by.set(x.g, []); by.get(x.g).push(x); }
    for (const [g, l] of by) addWallSrc(k, g, l.filter(x => /^(Drawing|Model)/.test(x.s)).concat(l.filter(x => !/^(Drawing|Model)/.test(x.s)))); } catch (e) {} }
  const { TAGV } = await import("./tagger.mjs");
  const current = v => String(v || "").split("|")[2] === TAGV;
  // Never-tagged images first (covers before other sheets), then images tagged by the older tagger.
  const queue = [...new Set(covers.concat(rest))].filter(s => !current(TAGS.get(s)) && (FAIL.get(s) || 0) < 2)
    .map((s, i) => [s, (TAGS.has(s) ? 1e9 : 0) + i]).sort((a, b) => a[1] - b[1]).map(x => x[0]);
  log(`Tagging: ${queue.length} images waiting (${[...TAGS.values()].filter(current).length} tagged with the current tagger).`);
  // A small copy of each image is enough for the tagger (it looks at 224 px): quicker, and lighter on the archives.
  const small = src => { try { const u = new URL(src), h = u.hostname;
      if (/(^|\.)wikimedia\.org$/.test(h)) { u.search = "";
        if (/\/thumb\//.test(u.pathname)) { u.pathname = u.pathname.replace(/\/([^/]*?)\d+px-([^/]+)$/, (m, a, b) => "/" + a + "330px-" + b); return u.href; }
        const m = u.pathname.match(/^\/wikipedia\/commons\/([0-9a-f])\/([0-9a-f]{2})\/([^/]+)$/);
        if (m) { const f = m[3], ext = f.split(".").pop().toLowerCase();
          const nm = /^tiff?$/.test(ext) ? `lossy-page1-330px-${f}.jpg` : ext === "pdf" ? `page1-330px-${f}.jpg` : ext === "svg" ? `330px-${f}.png` : `330px-${f}`;
          u.pathname = `/wikipedia/commons/thumb/${m[1]}/${m[2]}/${f}/${nm}`; return u.href; } }
      if (h === "mm.dimu.org") { u.searchParams.set("dimension", "400x400"); return u.href; }
      // IIIF image servers (German Digital Library and many museums): ask for at most 400 px.
      if (/\/full\/[^/]+\/\d+\/(default|native|color|gray)\.(jpg|png|webp)$/.test(u.pathname)) { u.pathname = u.pathname.replace(/\/full\/[^/]+\/(\d+)\//, "/full/!400,400/$1/"); return u.href; }
      if (/(ggpht|googleusercontent)\.com$/.test(h)) return src.replace(/=[a-z]\d[^/]*$/i, "") + "=s400";
      // Archives that came through Europeana (TU Berlin and others) often refuse direct requests: use Europeana's thumbnail.
      if (/(tu-berlin\.de|albertina\.at|landesarchiv-bw\.de)$/.test(h)) return "https://api.europeana.eu/thumbnail/v3/400/" + createHash("md5").update(src).digest("hex");
    } catch (e) {} return src; };
  // Polite fetching: a few at a time per site, and a pause for that site when it says "too many requests".
  const busy = new Map(), pause = new Map(), sleep = ms => new Promise(r => setTimeout(r, ms));
  const LIM = h => /wikimedia\.org$/.test(h) ? 3 : /europeana\.eu$/.test(h) ? 8 : 4;
  async function getImg(src) {
    const u = small(src); let h = ""; try { h = new URL(u).hostname; } catch (e) {}
    for (let a = 0; a < 3; a++) {
      while ((busy.get(h) || 0) >= LIM(h) || (pause.get(h) || 0) > Date.now()) await sleep(250);
      busy.set(h, (busy.get(h) || 0) + 1);
      try {
        const r = await fetch(u, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(30e3) });
        if (r.status === 429 || r.status === 503) { pause.set(h, Date.now() + 30e3 * (a + 1)); if (a === 2) throw new Error("HTTP " + r.status); continue; }
        if (!r.ok) { if (u !== src && r.status >= 400 && r.status < 500) { const o = await fetch(src, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(30e3) }).catch(() => null);
            const ct2 = o && o.ok ? (o.headers.get("content-type") || "").split(";")[0] : ""; if (/^image\/(jpeg|png|webp|gif)$/.test(ct2)) return await o.blob(); }
          throw new Error("HTTP " + r.status); }
        const ct = (r.headers.get("content-type") || "").split(";")[0];
        if (/tiff|svg/.test(ct) || !(/^image\//.test(ct) || /octet-stream|binary/.test(ct))) throw new Error("not a readable image (" + (ct || "no type") + ")");
        return await r.blob();
      } catch (e) { if (a === 2 || /^(HTTP|not a readable)/.test(e.message)) throw e; await sleep(3000 * (a + 1)); }
      finally { busy.set(h, busy.get(h) - 1); }
    }
    throw new Error("gave up");
  }
  try {
    const { T, tagger } = await getTagger(); let n = 0, bad = 0; const why = new Map();
    const tT = Date.now(); await Promise.all([...Array(12).keys()].map(async () => {
      while (queue.length && Date.now() < tEnd) {
        const src = queue.shift();
        try { const im = await T.RawImage.fromBlob(await getImg(src)); const a = await tagger.analyze(im, hintOf.get(src));
          TAGS.set(src, a.tags.join(",") + "|" + a.sig + "|" + TAGV + "|" + (a.dh || "")); FAIL.delete(src); n++;
          if (n % 500 === 0) { log(`${n} images tagged…`); maybeDeploy(); }
        } catch (e) { FAIL.set(src, (FAIL.get(src) || 0) + 1); bad++; const k = e.message.slice(0, 60); why.set(k, (why.get(k) || 0) + 1);
          if (bad % 500 === 0) log(`${bad} images could not be tagged so far`); }
      }
    }));
    log(`Tagged ${n} images this run, ${Math.round(n / Math.max(1, (Date.now() - tT) / 6e4))} a minute; ${queue.length} still waiting (${bad} could not be read: ${[...why].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, c]) => k + " " + c).join(", ")}).`);
  } catch (e) { log("Tagging skipped: " + e.message); }
  await writeSurvey();
}

// 4b. Article tags: find each wall's Wikipedia article (in its archive's language, then English) and take tags from it
// and from Wikidata. Main walls first, then small sets, then photo sets. A wall with no article is tried again after 30 days.
if (ART_MS > 0 && on("articles")) {
  const tA = Date.now(), rank = k => k.startsWith("s-photo-") ? 2 : k.startsWith("s-small-") ? 1 : 0, todo = [];
  for (const g of [...groups.values()].sort((a, b) => rank(a.k) - rank(b.k))) for (const w of g.walls) { const key = g.k + "|" + w.g, a = ART.get(key);
    if (!a || (!a.u && (!a.wd || Date.now() - (a.at || 0) > 30 * 864e5))) todo.push([g, w, key]); }
  // Never looked up first, then walls whose Wikipedia search failed before Wikidata's own search was tried.
  todo.sort((x, y) => !!ART.get(x[2]) - !!ART.get(y[2]));
  // Walls looked up before names, building types and plan images were kept: refresh those from Wikidata alone (cheap).
  const refresh = [...ART.entries()].filter(([, a]) => a.q && a.v !== 2).map(([k]) => k);
  if (refresh.length) { let n = 0; await Promise.all([0, 1, 2, 3].map(async () => { while (refresh.length && Date.now() - tA < ART_MS / 2) { const key = refresh.shift(), a = ART.get(key);
      try { const w = await wikidataTags(get, a.q); Object.assign(a, xtra(w), { v: 2 }); n++; } catch (e) {} } }));
    log(`Articles: ${n} walls refreshed with Wikidata names, types and plan images; ${refresh.length} left.`); }
  log(`Articles: ${todo.length} walls to look up.`);
  let found = 0, none = 0;
  let viaWd = 0;
  await Promise.all([0, 1, 2, 3, 4, 5, 6, 7].map(async () => { while (todo.length && Date.now() - tA < ART_MS) { const [g, w, key] = todo.shift();
    try { const q = { name: String(w.g).split(/,\s*/)[0].slice(0, 80), place: w.place || String(w.g).split(/,\s*/).slice(1).join(", "), lang: langOf(g.k) }, old = ART.get(key);
      let r = old && old.at && !old.u && !old.wd ? null : await articleTags(get, q);
      if (!r) { r = await wikidataSearch(get, q); if (r) viaWd++; }
      if (r) { ART.set(key, { t: r.tags, u: r.url, q: r.qid, n: r.name || "", ...(r.ll ? { c: r.ll } : {}), ...(r.y ? { y: r.y } : {}), ...xtra(r), v: 2, wd: 1, at: Date.now() }); found++; } else { ART.set(key, { t: [], wd: 1, at: Date.now() }); none++; }
      if ((found + none) % 500 === 0) { log(`Articles: ${found} found, ${none} without an article so far…`); maybeDeploy(); }
    } catch (e) {} } }));
  log(`Articles: ${found} walls tagged from an article or Wikidata (${viaWd} through Wikidata search), ${none} with none; ${todo.length} left for later runs.`);
  await writeSurvey();
}

// 4b2. Places: for walls with no coordinates of their own, find their town on Wikidata so they still get a pin.
// The first part of the place is searched; the rest (county, state, country) has to agree with the result.
const GEO_MS = (+(process.env.GEO_MIN ?? 12)) * 60e3;
if (GEO_MS > 0 && on("articles")) {
  const tG = Date.now(), want = new Map();
  for (const g of groups.values()) for (const w of g.walls) { const a = ART.get(g.k + "|" + w.g); if (a && a.c) continue; const p = placeOf(w); if (p && !GEO.has(p)) want.set(p, (want.get(p) || 0) + 1); }
  const todo = [...want].sort((a, b) => b[1] - a[1]).map(x => x[0]); let hit = 0, miss = 0;
  const nm = x => String(x).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const SETTLE = /\b(city|town|village|municipality|commune|county|borough|capital|hamlet|township|unincorporated|census-designated|locality|district|parish|suburb|neighbourhood|neighborhood|quarter|kommun|gemeinde|stadt|place in|human settlement|seat of)\b/;
  await Promise.all([0, 1, 2, 3].map(async () => { while (todo.length && Date.now() - tG < GEO_MS) { const p = todo.shift();
    try { const parts = p.split(/,\s*/).map(x => x.trim()).filter(Boolean), head = parts[0].replace(/\b(vicinity|near|vic\.?)\b/gi, "").trim(), rest = parts.slice(1).map(nm);
      let got = 0;
      if (head.length > 1) { const r = await get("https://www.wikidata.org/w/api.php?" + new URLSearchParams({ action: "wbsearchentities", search: head, language: "en", uselang: "en", type: "item", limit: "7", format: "json", origin: "*" }));
        const hits = ((r && r.search) || []).filter(h => SETTLE.test(nm(h.description || "")) && (!rest.length || rest.some(x => x.length > 2 && nm(h.description || "").includes(x.replace(/ county$/, "")))));
        if (hits.length) { const e = await get("https://www.wikidata.org/w/api.php?" + new URLSearchParams({ action: "wbgetentities", ids: hits[0].id, props: "claims", format: "json", origin: "*" }));
          const c = (((((e || {}).entities || {})[hits[0].id] || {}).claims || {}).P625 || [])[0]; const v = c && c.mainsnak && c.mainsnak.datavalue && c.mainsnak.datavalue.value;
          if (v && isFinite(v.latitude) && isFinite(v.longitude)) { GEO.set(p, [+v.latitude.toFixed(4), +v.longitude.toFixed(4)]); got = 1; } } }
      if (got) hit++; else { GEO.set(p, 0); miss++; }
    } catch (e) {} } }));
  log(`Places: ${hit} towns located, ${miss} not found; ${todo.length} places left.`);
}

// 4c. Missing drawings: walls with photos but few drawings, whose building has a Commons category or a plan image on
// Wikidata. Drawings found there wait in data/finds.json until they're approved in admin (Precedents → Finds).
const FIND_MS = (+(process.env.FIND_MIN ?? 15)) * 60e3;
if (FIND_MS > 0 && on("finder")) {
  const tF = Date.now(), nd = w => w.sheets.filter(x => /^(Drawing|Model)/.test(x.s)).length, todo = [];
  for (const g of groups.values()) for (const w of g.walls) { const key = g.k + "|" + w.g, a = ART.get(key), f = FINDS.get(key);
    if (a && (a.cat || (a.pl && a.pl.length)) && nd(w) < 5 && (!f || Date.now() - (f.at || 0) > 30 * 864e5) && (CFG.finds || {})[key] !== "no") todo.push([g, w, key, a]); }
  todo.sort((x, y) => y[1].sheets.length - x[1].sheets.length);
  let hit = 0, looked = 0;
  await Promise.all([0, 1, 2].map(async () => { while (todo.length && Date.now() - tF < FIND_MS) { const [g, w, key, a] = todo.shift(); looked++;
    try { const have = new Set(w.sheets.map(x => x.src)), out = [];
      for (const x of await E.drawingsFor(a.pl || [], w.g)) if (!have.has(x.src)) { out.push(x); have.add(x.src); }
      if (a.cat) { const r = await E.sweepWall({ cat: a.cat, label: w.g, country: w.place || "" }); for (const x of (r && r.sheets) || []) if (/^(Drawing|Model)/.test(x.s) && !have.has(x.src)) { out.push(x); have.add(x.src); } }
      FINDS.set(key, { at: Date.now(), name: w.g, sheets: out.slice(0, 20) }); if (out.length) hit++;
    } catch (e) {} } }));
  log(`Finder: ${looked} walls checked, ${hit} with drawings waiting for approval; ${todo.length} left.`);
  await writeSurvey();
}

// 5. Architect walls, for the rest of the run: never built first, then the oldest.
const order = (on("architects") ? idx.arch : []).slice().sort((x, y) => due(x.k) - due(y.k)).slice(0, BATCH);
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
await writeTags();
