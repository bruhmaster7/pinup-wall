// pinup.wall image tagger: looks at each image with CLIP (an open image-text model) and labels it with
// drawing type, style, material and building elements, so search can find "greek", "brick", "stair section".
// Works in Node (GitHub Actions) and in the browser; pass in the transformers.js module.
export const VOCAB = [
  // Drawing type: one per image.
  { g: "type", id: "plan", p: ["an architectural floor plan drawing", "a floor plan of a building"], w: "plan floor plan grundriss plattegrond" },
  { g: "type", id: "section", p: ["an architectural section drawing cut through a building", "a cross-section drawing of a building"], w: "section cross section schnitt doorsnede" },
  { g: "type", id: "elevation", p: ["an architectural elevation drawing of a facade", "a flat front elevation drawing of a building"], w: "elevation facade drawing ansicht aufriss gevel" },
  { g: "type", id: "perspective", p: ["a perspective drawing of a building", "an architectural rendering"], w: "perspective rendering view" },
  { g: "type", id: "axonometric", p: ["an axonometric drawing of a building", "an isometric architectural drawing"], w: "axonometric isometric axo" },
  { g: "type", id: "siteplan", p: ["a site plan or map", "a town plan map"], w: "site plan map masterplan lageplan urban" },
  { g: "type", id: "detail", p: ["a construction detail drawing", "a technical detail drawing of joints and ornament"], w: "detail construction detail" },
  { g: "type", id: "sketch", p: ["a loose pencil sketch", "a hand sketch of architecture"], w: "sketch skizze" },
  { g: "type", id: "model", p: ["a photo of a physical architectural model", "an architectural scale model"], w: "model maquette modell" },
  { g: "type", id: "exterior", p: ["a photograph of a building exterior", "a photo of a building from the street"], w: "photo exterior building" },
  { g: "type", id: "interior", p: ["a photograph of a room interior", "a photo inside a building"], w: "photo interior room inside" },
  // Style: only when clear.
  { g: "style", id: "none", p: ["a building", "an architectural drawing"], w: "" },
  { g: "style", id: "greek", p: ["ancient Greek temple architecture with columns and a pediment", "a Doric Greek temple"], w: "greek ancient greek classical temple doric ionic" },
  { g: "style", id: "roman", p: ["ancient Roman architecture", "Roman ruins with arches"], w: "roman ancient rome classical" },
  { g: "style", id: "gothic", p: ["Gothic cathedral architecture with pointed arches", "a Gothic church"], w: "gothic cathedral medieval" },
  { g: "style", id: "romanesque", p: ["Romanesque church architecture with round arches"], w: "romanesque medieval" },
  { g: "style", id: "renaissance", p: ["Italian Renaissance architecture", "a Renaissance palazzo"], w: "renaissance palazzo classical" },
  { g: "style", id: "baroque", p: ["Baroque architecture with ornate curves", "a Baroque palace or church"], w: "baroque ornate" },
  { g: "style", id: "neoclassical", p: ["Neoclassical architecture with a portico", "a Greek Revival building"], w: "neoclassical greek revival classical portico" },
  { g: "style", id: "islamic", p: ["Islamic architecture with a mosque, domes and arches", "a mosque"], w: "islamic mosque moorish" },
  { g: "style", id: "byzantine", p: ["Byzantine church architecture with domes"], w: "byzantine orthodox" },
  { g: "style", id: "chinese", p: ["traditional Chinese architecture with curved tiled roofs", "a Chinese temple"], w: "chinese pagoda" },
  { g: "style", id: "japanese", p: ["traditional Japanese wooden architecture", "a Japanese temple or house"], w: "japanese temple shrine" },
  { g: "style", id: "artnouveau", p: ["Art Nouveau architecture with flowing organic ornament", "Jugendstil building"], w: "art nouveau jugendstil" },
  { g: "style", id: "artdeco", p: ["Art Deco architecture", "an Art Deco building"], w: "art deco" },
  { g: "style", id: "victorian", p: ["Victorian architecture", "a Victorian house"], w: "victorian" },
  { g: "style", id: "modernist", p: ["modernist architecture with flat roofs and ribbon windows", "an International Style modern building"], w: "modernist modern international style bauhaus" },
  { g: "style", id: "brutalist", p: ["brutalist concrete architecture", "a brutalist building"], w: "brutalist brutalism concrete" },
  { g: "style", id: "vernacular", p: ["vernacular timber farmhouse or barn", "a rural wooden barn"], w: "vernacular barn farmhouse rural" },
  { g: "style", id: "industrial", p: ["an industrial building, mill or factory", "an iron bridge or engineering structure"], w: "industrial factory mill engineering" },
  // Material: mostly visible in photographs and rendered drawings.
  { g: "material", id: "none", p: ["a black and white line drawing", "an architectural line drawing on paper"], w: "" },
  { g: "material", id: "wood", p: ["wooden floors and timber walls", "a building made of wood", "exposed timber beams"], w: "wood wooden timber floors" },
  { g: "material", id: "brick", p: ["a red brick building", "brick walls"], w: "brick masonry" },
  { g: "material", id: "stone", p: ["a stone building", "carved stone masonry"], w: "stone masonry marble" },
  { g: "material", id: "concrete", p: ["a raw concrete building", "exposed concrete walls"], w: "concrete beton" },
  { g: "material", id: "glass", p: ["a glass facade", "a building with large glass walls"], w: "glass glazing curtain wall" },
  { g: "material", id: "steel", p: ["a steel or iron frame structure", "an iron truss"], w: "steel iron metal truss" },
  // Elements: up to two per image.
  { g: "element", id: "none", p: ["a building", "an architectural drawing"], w: "" },
  { g: "element", id: "stair", p: ["a staircase", "stairs"], w: "stair stairs staircase treppe" },
  { g: "element", id: "column", p: ["columns and a colonnade", "classical columns"], w: "column columns colonnade" },
  { g: "element", id: "arch", p: ["arches and arcades", "an arched opening"], w: "arch arches arcade" },
  { g: "element", id: "dome", p: ["a dome", "a domed roof"], w: "dome cupola kuppel" },
  { g: "element", id: "vault", p: ["a vaulted ceiling", "a ribbed vault"], w: "vault vaulted ceiling" },
  { g: "element", id: "roof", p: ["a pitched roof structure", "roof trusses"], w: "roof truss dach" },
  { g: "element", id: "facade", p: ["an ornate facade with many windows"], w: "facade windows" },
  { g: "element", id: "floor", p: ["a patterned floor", "wooden floorboards", "a tiled floor"], w: "floor floors flooring" },
  { g: "element", id: "courtyard", p: ["a courtyard", "a cloister"], w: "courtyard cloister atrium" },
  { g: "element", id: "tower", p: ["a tower", "a church tower or spire"], w: "tower spire" },
  { g: "element", id: "bridge", p: ["a bridge", "a bridge spanning a river"], w: "bridge" },
  { g: "element", id: "garden", p: ["a garden or landscape plan", "a park"], w: "garden landscape park" },
  { g: "element", id: "ornament", p: ["decorative ornament and carving", "ornamental detail"], w: "ornament decoration" },
];
// Search words per tag id, for the site.
export const WORDS = Object.fromEntries(VOCAB.filter(v => v.w).map(v => [v.id, v.w]));
// Thresholds per group (probability after softmax within the group, logit scale 100).
const RULE = { type: { min: 0.35, max: 1 }, style: { min: 0.45, max: 1 }, material: { min: 0.5, max: 1 }, element: { min: 0.38, max: 2 } };

export async function makeTagger(T, model = "Xenova/clip-vit-base-patch32") {
  const opt = { dtype: "q8" };
  const [tok, proc, tm, vm] = await Promise.all([
    T.AutoTokenizer.from_pretrained(model), T.AutoProcessor.from_pretrained(model),
    T.CLIPTextModelWithProjection.from_pretrained(model, opt), T.CLIPVisionModelWithProjection.from_pretrained(model, opt)]);
  const norm = a => { let s = 0; for (const x of a) s += x * x; s = Math.sqrt(s) || 1; return a.map(x => x / s); };
  // One averaged, normalised text embedding per tag.
  const prompts = VOCAB.flatMap((v, i) => v.p.map(p => [i, p]));
  const { text_embeds } = await tm(tok(prompts.map(x => x[1]), { padding: true, truncation: true }));
  const D = text_embeds.dims[1], te = VOCAB.map(() => new Float32Array(D));
  prompts.forEach(([i], r) => { const e = norm(Array.from(text_embeds.data.slice(r * D, r * D + D))); for (let d = 0; d < D; d++) te[i][d] += e[d]; });
  const lab = te.map(e => norm(Array.from(e)));
  const groups = [...new Set(VOCAB.map(v => v.g))].map(g => ({ g, idx: VOCAB.map((v, i) => v.g === g ? i : -1).filter(i => i >= 0) }));
  // A 64-bit fingerprint of the image (signs of fixed random projections of its CLIP embedding):
  // two copies of the same scan at different sizes give the same or nearly the same fingerprint.
  let seed = 20261201; const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 - 0.5; };
  let PROJ = null;
  const sigOf = v => { if (!PROJ) PROJ = Array.from({ length: 64 }, () => Array.from({ length: v.length }, rnd));
    let h = ""; for (let b = 0; b < 64; b += 4) { let n = 0; for (let k = 0; k < 4; k++) { const r = PROJ[b + k]; let s = 0; for (let d = 0; d < v.length; d++) s += r[d] * v[d]; n = n * 2 + (s > 0 ? 1 : 0); } h += n.toString(16); } return h; };
  // Tags and fingerprint for one image (a RawImage or URL).
  async function analyze(img) { const r = await tag(img, false, true); return r; }
  // Tags for one image (a RawImage or URL). Returns tag ids, best first within each group.
  async function tag(img, debug, withSig) {
    const im = typeof img === "string" ? await T.RawImage.read(img) : img;
    const { image_embeds } = await vm(await proc(im));
    const v = norm(Array.from(image_embeds.data));
    const out = [], dbg = {};
    for (const { g, idx } of groups) {
      const l = idx.map(i => 100 * lab[i].reduce((s, x, d) => s + x * v[d], 0)), m = Math.max(...l);
      const e = l.map(x => Math.exp(x - m)), z = e.reduce((a, b) => a + b, 0);
      if (debug) dbg[g] = idx.map((i, j) => [VOCAB[i].id, +(e[j] / z).toFixed(2)]).sort((a, b) => b[1] - a[1]).slice(0, 3);
      idx.map((i, j) => [VOCAB[i].id, e[j] / z]).filter(([id, p]) => id !== "none" && p >= RULE[g].min)
        .sort((a, b) => b[1] - a[1]).slice(0, RULE[g].max).forEach(([id]) => out.push(id));
    }
    if (withSig) return { tags: out, sig: sigOf(v) };
    return debug ? { out, dbg } : out;
  }
  return { tag, analyze };
}
