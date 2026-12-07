// Search-engine page for one wall: /w/<collection key>/<wall slug>. Built on request from the published data bundles,
// so 40,000 walls cost one function instead of 40,000 files. Plain HTML with the wall's title, sheets, credits and a link into the app.
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
const sl = x => String(x).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "x";
const hk = k => { let h = 2166136261; for (let i = 0; i < k.length; i++) { h ^= k.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
const packOf = (k, n) => { let h = 2166136261; for (let i = 0; i < k.length; i++) { h ^= k.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) % n; };
const NAMES = { tub: "Architekturmuseum der TU Berlin", labw: "Landesarchiv Baden-Württemberg", albertina: "Albertina, Vienna", fotothek: "Deutsche Fotothek", arkdes: "ArkDes, Stockholm", rijks: "Rijksmuseum", habs: "Historic American Buildings Survey", haer: "Historic American Engineering Record", drawings: "Wikimedia Commons" };

export async function onRequest({ request, env, params }) {
  const url = new URL(request.url), parts = (params.path || []).map(decodeURIComponent);
  if (parts.length < 2) return Response.redirect(new URL("/", url), 302);
  const [k, slug] = parts, get = async p => { const r = await env.ASSETS.fetch(new URL(p, url)); return r.ok ? r.json() : null; };
  const meta = await get("/data/survey/meta.json"); if (!meta) return new Response("Not found", { status: 404 });
  const bundle = await get(`/data/as/${packOf(k, meta.pack || 1024)}.json`), doc = bundle && bundle[k];
  const w = doc && (doc.walls || []).find(x => sl(x.g) === slug);
  if (!w) return new Response(page("Not found · pinup.wall", `<h1>That wall isn't here</h1><p><a href="/">Back to pinup.wall</a></p>`, "", url), { status: 404, headers: { "content-type": "text/html; charset=utf-8" } });
  const src = k.replace(/^s-(small-|photo-)?/, "").split("-")[0], archive = NAMES[src] || "open archives";
  const sheets = (w.sheets || []).slice(0, 30), nd = sheets.filter(x => /^(Drawing|Model)/.test(x.s || "")).length, np = sheets.length - nd;
  const kind = nd && np ? `${nd} drawing${nd > 1 ? "s" : ""} and ${np} photograph${np > 1 ? "s" : ""}` : nd ? `${nd} drawing${nd > 1 ? "s" : ""}` : `${np} photograph${np > 1 ? "s" : ""}`;
  const cap = sheets.map(x => String(x.s || "") + " " + String(x.t || "")).join(" ").toLowerCase(), has = re => re.test(cap);
  const types = [has(/plan|grundriss|plattegrond|pianta|planta/) && "plans", has(/section|schnitt|doorsnede|sezione|coupe/) && "sections", has(/elevation|ansicht|fassade|facade|gevel|alzado/) && "elevations", has(/detail/) && "details"].filter(Boolean);
  const what = types.length ? types.join(", ").replace(/, ([^,]*)$/, " and $1") : nd ? "drawings" : "photographs";
  const title = `${w.g}: ${what}${nd ? ` (${nd} drawing${nd > 1 ? "s" : ""})` : ""} · pinup.wall`, desc = `${w.g}${w.place ? ", " + w.place : ""}: ${kind} from the ${archive}, free to use and credited, pinned as one wall on pinup.wall.`;
  const cover = sheets.find(x => /^(Drawing|Model)/.test(x.s || "")) || sheets[0], app = `/?k=${encodeURIComponent(k)}#p-${hk("pa:" + k + "|" + slug)}`;
  const ld = { "@context": "https://schema.org", "@type": "CollectionPage", name: w.g, description: desc, url: url.href,
    hasPart: sheets.slice(0, 12).map(x => ({ "@type": "ImageObject", contentUrl: x.full || x.src, caption: x.s || w.g, creditText: (x.credit || {}).author || archive, license: (x.credit || {}).url || undefined })) };
  const like = (w.l || []).slice(0, 6), likeHtml = like.length ? `<h2 style="margin-top:40px">Walls like this</h2><ul class="l">${like.map(([lk, lg, , ln]) => `<li><a href="/w/${encodeURIComponent(lk)}/${sl(lg)}">${esc(lg)}</a>${ln ? ` <small>${ln} drawing${ln > 1 ? "s" : ""}</small>` : ""}</li>`).join("")}</ul>` : "";
  const body = `<p class="k">pinup.wall · ${esc(doc.title || archive)}</p><h1>${esc(w.g)}</h1><p class="d">${esc(desc)}</p><p><a class="b" href="${esc(app)}">Open the wall on pinup.wall</a></p>
  <div class="g">${sheets.map(x => `<figure><img src="${esc(x.src)}" alt="${esc((x.s || w.g).slice(0, 140))}" loading="lazy"><figcaption>${esc(x.s || "")}${x.credit ? `<br><small>${esc(x.credit.author || "")}${x.credit.licence ? " · " + esc(x.credit.licence) : ""}${x.credit.source ? ` · <a href="${esc(x.credit.source)}" rel="nofollow noopener">source</a>` : ""}</small>` : ""}</figcaption></figure>`).join("")}</div>${likeHtml}<p style="margin-top:28px">Looking for another building? <a href="/?q=${encodeURIComponent(String(w.g).split(",")[0])}">Search pinup.wall</a> · <a href="/">Browse all precedents</a></p>`;
  return new Response(page(title, body, `<meta name="description" content="${esc(desc)}"><link rel="canonical" href="${esc(url.origin + url.pathname)}">
<meta property="og:title" content="${esc(w.g)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:type" content="website"><meta property="og:url" content="${esc(url.href)}">${cover ? `<meta property="og:image" content="${esc(cover.src)}">` : ""}<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>`, url), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
function page(title, body, head, url) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title>${head}
<style>body{margin:0;background:#0b0b0b;color:#eee;font:16px/1.6 system-ui,sans-serif}main{max-width:1100px;margin:0 auto;padding:32px 20px}a{color:#ff6b5e}.k{font:12px ui-monospace,monospace;color:#999;text-transform:uppercase;letter-spacing:.06em}h1{font-size:clamp(28px,5vw,44px);line-height:1.1;margin:8px 0}.d{color:#cfcfcf;max-width:720px}.b{display:inline-block;background:#E0261B;color:#fff;padding:10px 18px;border-radius:999px;text-decoration:none;margin:8px 0 24px}.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:18px}figure{margin:0;background:#161616;border-radius:12px;overflow:hidden}figure img{width:100%;display:block;background:#f4f2ea}figcaption{padding:10px 12px;font-size:13px;color:#cfcfcf}small{color:#999}.l{columns:2;padding-left:18px}.l li{margin:4px 0}h2{font-size:22px}</style></head>
<body><main>${body}<p style="margin-top:32px"><a href="/">pinup.wall</a> · architecture pin-ups and open-archive precedents</p></main></body></html>`;
}
