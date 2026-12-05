// pinup.wall Instagram highlights.
// Finds student architecture posts through Instagram's official Hashtag Search API, keeps the ones that look like
// student drawings, models or boards, and lists them for review in a GitHub issue. Posts the owner ticks there are
// published as Instagram embeds (data/ig/posts.json): nothing is copied; each post stays on the student's account.
// Needs repository secrets IG_USER_ID and IG_ACCESS_TOKEN (the pinup.wall Business or Creator account); without them
// this step only carries over what is already published.
import fs from "node:fs/promises";

// Hashtags students use for studio work. Instagram allows 30 different hashtags per account every 7 days.
export const HASHTAGS = ["architecturestudent", "archistudent", "architecturestudents", "architecturemodel", "archimodel",
  "architecturalmodel", "architecturedrawing", "architecturaldrawing", "archisketch", "architecturesketch",
  "architectureportfolio", "studioculture", "archithesis", "archdaily_student"];
const G = "https://graph.facebook.com/v21.0";
const KEEP = /\b(studio|thesis|model|drawing|section|plan|elevation|render|axo|sketch|portfolio|review|crit|jury|pin-?up|semester|year|final|project|design|school|universit|college|faculty|student|m\.?arch|b\.?arch)/i;
const DROP = /\b(dm (me|us)|shop|sale|discount|giveaway|course|masterclass|hiring|for rent|real estate|promo|sponsored|ai[- ]generated|midjourney|stable diffusion|dall[- ]?e|template|buy now|order now|link in bio)\b/i;
const DRAWN = new Set(["plan", "section", "elevation", "perspective", "axonometric", "siteplan", "detail", "sketch", "model"]);
const ISSUE = "Instagram highlights to review";

export async function igRun({ OUT, pull, log, tagger, T, UA, igHidden, igApproved, igBlocked }) {
  await fs.mkdir(OUT + "/ig", { recursive: true });
  const prev = (await pull("data/ig/posts.json")) || { posts: [] };
  const st = (await pull("data/ig/state.json")) || { seen: {}, hid: {} };
  // Carry over every published page, then add the curated list (builder/ig_seed.json) and drop hidden posts.
  let posts = (prev.posts || []).slice();
  for (let i = 1; i < (prev.pages || 1); i++) { const pg = await pull(`data/ig/p${i}.json`); if (pg && pg.posts) posts.push(...pg.posts); }
  try { const seed = JSON.parse(await fs.readFile(new URL("./ig_seed.json", import.meta.url), "utf8")); const have = new Set(posts.map(p => p.permalink));
    for (const p of seed) if (!have.has(p.permalink)) { posts.push(p); have.add(p.permalink); } } catch (e) {}
  // Careful by default: posts from repost/business accounts, very frequent posters and posts with no account name
  // are held for review (data/ig/held.json) until approved on the admin page, account by account.
  const hidden = new Set(igHidden || []), ok = new Set(igApproved || []);
  // Accounts the admin turned away are left out entirely.
  const blocked = new Set(igBlocked || []);
  posts = posts.filter(p => p && p.permalink && !hidden.has(p.permalink) && !blocked.has(p.by || "__noname__"));
  const isOk = p => !p.hold || ok.has(p.by || "__noname__") || ok.has(p.permalink);
  const held = posts.filter(p => !isOk(p)); posts = posts.filter(isOk);
  { const by = new Map(); for (const p of held) { const k = p.by || "__noname__"; const o = by.get(k) || { by: k, reason: p.hold, count: 0, samples: [] }; o.count++; if (o.samples.length < 3) o.samples.push(p.permalink); by.set(k, o); }
    await fs.mkdir(OUT + "/ig", { recursive: true });
    await fs.writeFile(`${OUT}/ig/held.json`, JSON.stringify({ updated: Date.now(), total: held.length, accounts: [...by.values()].sort((a, b) => b.count - a.count) })); }
  const save = async () => {
    posts.sort((a, b) => String(b.ts || b.added || "").localeCompare(String(a.ts || a.added || "")));
    const PG = 600, pages = Math.max(1, Math.ceil(posts.length / PG));
    await fs.writeFile(`${OUT}/ig/posts.json`, JSON.stringify({ updated: Date.now(), total: posts.length, pages, posts: posts.slice(0, PG) }));
    for (let i = 1; i < pages; i++) await fs.writeFile(`${OUT}/ig/p${i}.json`, JSON.stringify({ posts: posts.slice(i * PG, (i + 1) * PG) }));
    await fs.writeFile(`${OUT}/ig/state.json`, JSON.stringify(st));
  };
  const IGU = process.env.IG_USER_ID, TOK = process.env.IG_ACCESS_TOKEN, GH = process.env.GITHUB_TOKEN, REPO = process.env.GITHUB_REPOSITORY;
  if (!IGU || !TOK || !GH || !REPO) { log("Instagram: " + posts.length + " posts (hashtag search not connected)."); return save(); }
  const ig = async (path, q) => { const r = await fetch(`${G}/${path}?` + new URLSearchParams({ ...q, access_token: TOK })); const j = await r.json(); if (j.error) throw new Error(j.error.message); return j; };
  const gh = async (path, o = {}) => { const r = await fetch("https://api.github.com/repos/" + REPO + path, { ...o, headers: { Authorization: "Bearer " + GH, Accept: "application/vnd.github+json", "User-Agent": UA, ...(o.body ? { "Content-Type": "application/json" } : {}) } }); return r.ok ? r.json() : null; };

  // 1. Read the review issue: ticked posts are published, unticked ones older than 14 days are dropped.
  const issues = (await gh(`/issues?state=open&per_page=50`)) || [];
  let issue = issues.find(i => i.title === ISSUE && !i.pull_request);
  const pending = new Map();
  if (issue) for (const line of String(issue.body || "").split("\n")) {
    const m = line.match(/^- \[( |x|X)\] (https:\/\/www\.instagram\.com\/[^\s]+) <!--(.*)-->/);
    if (!m) continue; let meta = {}; try { meta = JSON.parse(m[3]); } catch (e) {}
    if (m[1] !== " ") { if (!posts.some(p => p.permalink === m[2])) posts.unshift({ ...meta, permalink: m[2], added: Date.now() }); }
    else if (Date.now() - (meta.found || 0) < 14 * 864e5) pending.set(m[2], meta);
  }

  // 2. Find new candidates.
  let found = 0;
  for (const tag of HASHTAGS) {
    try {
      if (!st.hid[tag]) { const r = await ig("ig_hashtag_search", { user_id: IGU, q: tag }); st.hid[tag] = r.data && r.data[0] && r.data[0].id; }
      if (!st.hid[tag]) continue;
      const r = await ig(`${st.hid[tag]}/recent_media`, { user_id: IGU, limit: "50", fields: "id,caption,media_type,media_url,permalink,timestamp,children{media_type,media_url}" });
      for (const m of r.data || []) {
        if (st.seen[m.id]) continue; st.seen[m.id] = Date.now();
        if (!/IMAGE|CAROUSEL_ALBUM/.test(m.media_type) || !m.permalink) continue;
        const cap = String(m.caption || "");
        if (!KEEP.test(cap) || DROP.test(cap)) continue;
        // Look at the first image (in memory only) and keep drawings, models and boards, not building photos.
        const url = m.media_url || (((m.children || {}).data || []).find(c => c.media_type === "IMAGE") || {}).media_url;
        let tags = [];
        if (tagger && url) { try { const b = await (await fetch(url)).blob(); tags = await tagger.tag(await T.RawImage.fromBlob(b)); } catch (e) {} }
        if (tagger && !tags.some(t => DRAWN.has(t))) continue;
        pending.set(m.permalink, { id: m.id, tag, ts: m.timestamp, found: Date.now(), tags, caption: cap.replace(/\s+/g, " ").slice(0, 280) });
        found++;
      }
    } catch (e) { log(`Instagram #${tag}: ${e.message}`); }
  }
  // Forget "seen" ids after 60 days so the file stays small.
  for (const [k, t] of Object.entries(st.seen)) if (Date.now() - t > 60 * 864e5) delete st.seen[k];

  // 3. Rewrite the review issue (newest first, at most 60 waiting).
  const list = [...pending].sort((a, b) => (b[1].found || 0) - (a[1].found || 0)).slice(0, 60);
  const body = `Tick the posts to feature on pinup.wall (Explore → From Instagram). They are shown as Instagram embeds, credited to the student's account. Unticked posts disappear after 14 days.\n\n` +
    list.map(([u, m]) => `- [ ] ${u} <!--${JSON.stringify(m).replace(/-->/g, "")}-->\n  #${m.tag} · ${(m.tags || []).join(", ")} · ${String(m.caption || "").replace(/[\n<>]/g, " ").slice(0, 160)}`).join("\n");
  if (issue) await gh(`/issues/${issue.number}`, { method: "PATCH", body: JSON.stringify({ body }) });
  else if (list.length) await gh(`/issues`, { method: "POST", body: JSON.stringify({ title: ISSUE, body }) });
  log(`Instagram: ${found} new candidates, ${list.length} waiting for review, ${posts.length} featured.`);
  return save();
}
