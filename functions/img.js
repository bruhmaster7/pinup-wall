// Image pass-through for the video maker: archive images are drawn into a canvas, which can only be recorded when the
// images come from this site. Only known archive hosts, only images, only from pinup.wall's own pages.
const HOSTS = ["wikimedia.org", "europeana.eu", "dimu.org", "digitaltmuseum.org", "digitaltmuseum.se", "digitaltmuseum.no", "ggpht.com", "googleusercontent.com", "tu-berlin.de",
  "albertina.at", "landesarchiv-bw.de", "rijksmuseum.nl", "slub-dresden.de", "deutschefotothek.de", "arkdes.se", "loc.gov", "kringla.nu", "raa.se", "finna.fi", "museum-digital.de", "nb.no", "kb.nl", "rce.nl", "europeana.eu"];
export async function onRequest({ request }) {
  const url = new URL(request.url), u = url.searchParams.get("u") || "";
  const site = request.headers.get("sec-fetch-site"); if (site && site !== "same-origin") return new Response("Forbidden", { status: 403 });
  let t; try { t = new URL(u); } catch (e) { return new Response("Bad request", { status: 400 }); }
  if (t.protocol !== "https:" || !HOSTS.some(h => t.hostname === h || t.hostname.endsWith("." + h))) return new Response("Host not allowed", { status: 403 });
  const r = await fetch(t.href, { headers: { "user-agent": "pinup.wall video maker (https://pinup-wall.pages.dev)" }, cf: { cacheTtl: 86400, cacheEverything: true } });
  const ct = r.headers.get("content-type") || "", len = +(r.headers.get("content-length") || 0);
  if (!r.ok || !ct.startsWith("image/") || len > 15e6) return new Response("Not an image", { status: 502 });
  return new Response(r.body, { headers: { "content-type": ct, "cache-control": "public, max-age=86400", "access-control-allow-origin": url.origin } });
}
