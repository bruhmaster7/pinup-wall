// Article tags: for one wall (a building), find its Wikipedia article and Wikidata item, and turn them into search tags.
// Only tags are kept (never article text). getJSON(url) must return parsed JSON or null; it should be polite (retries, few at once).
import { textTags } from "./tagger.mjs";

// Building types and uses, in the languages the archives use. Each maps to one English tag.
const TYPES = [
  ["cathedral", /\b(cathedrals?|kathedrale|dom\b|domkyrka|kathedraal|cathédrale|cattedrale|duomo|catedral)/i],
  ["church", /\b(church(es)?|kirche|kyrka|kerk|église|chiesa|iglesia|basilica|basilika|chapel|kapelle|kapell|kapel|chapelle|cappella|capilla)\b/i],
  ["monastery", /\b(monaster(y|ies)|abbey|kloster|klooster|abbaye|abbazia|convent|priory|cloister)\b/i],
  ["mosque", /\b(mosques?|moschee|moské|moskee|mosquée|moschea|mezquita)\b/i],
  ["synagogue", /\b(synagogues?|synagoge|synagoga)\b/i],
  ["temple", /\b(temples?|tempel|tempio|templo|shrine)\b/i],
  ["palace", /\b(palace|palast|palais|palazzo|palacio|paleis|slott|residenz)\b/i],
  ["castle", /\b(castles?|schloss|burg\b|château|castello|castillo|kasteel|borg)\b/i],
  ["fortress", /\b(fortress|fort\b|festung|citadel|zitadelle|citadelle|fortezza|bastion|fortification)/i],
  ["villa", /\b(villas?)\b/i],
  ["house", /\b(house|wohnhaus|landhaus|haus\b|hus\b|maison|casa\b|residence|mansion|homestead|cottage|farmhouse|bostad|villa\b)/i],
  ["housing", /\b(housing|apartments?|tenement|siedlung|wohnanlage|mietshaus|flerbostadshus|bostadsområde|logements|condominium|row houses?)\b/i],
  ["school", /\b(schools?|schule|gymnasium|skola|school\b|école|scuola|escuela|academy|akademie)\b/i],
  ["university", /\b(universit(y|ies)|universität|universitet|université|università|college|campus|hochschule)\b/i],
  ["library", /\b(librar(y|ies)|bibliothek|bibliotek|bibliotheek|bibliothèque|biblioteca)\b/i],
  ["museum", /\b(museums?|museet|musée|museo)\b/i],
  ["theatre", /\b(theat(re|er)s?|opera house|opernhaus|oper\b|opera\b|schauspielhaus|teater|théâtre|teatro|concert hall|konzerthaus|auditorium)\b/i],
  ["station", /\b(railway station|train station|bahnhof|hauptbahnhof|station\b|gare\b|stazione|estación|centralstation)\b/i],
  ["airport", /\b(airports?|flughafen|flygplats|aéroport|aeroporto|aeropuerto|terminal)\b/i],
  ["bridge", /\b(bridges?|brücke|bro\b|brug\b|pont\b|ponte\b|puente|viaduct|viadukt|aqueduct)\b/i],
  ["tower", /\b(towers?|turm|torn\b|toren|tour\b|torre|campanile|belfry|spire|minaret)\b/i],
  ["skyscraper", /\b(skyscrapers?|high-rise|hochhaus|skyskrapa|wolkenkrabber|gratte-ciel|grattacielo|rascacielos)\b/i],
  ["hospital", /\b(hospitals?|krankenhaus|klinik|sjukhus|ziekenhuis|hôpital|ospedale|hospital\b|sanatorium|infirmary)\b/i],
  ["factory", /\b(factor(y|ies)|fabrik|fabriek|usine|fabbrica|fábrica|mill\b|works\b|industrial|brewery|brauerei|power station|kraftwerk)\b/i],
  ["warehouse", /\b(warehouses?|lagerhaus|speicher|magasin|magazzino|almacén|storehouse|granary)\b/i],
  ["market", /\b(market hall|markthalle|saluhall|markthal|halles?\b|mercato|mercado|market\b|bazaar|arcade|passage)\b/i],
  ["town hall", /\b(town hall|city hall|rathaus|stadshus|rådhus|stadhuis|hôtel de ville|mairie|municipio|ayuntamiento|capitol|state house|parliament|reichstag|bundestag)\b/i],
  ["courthouse", /\b(courthouses?|court ?house|gericht|reichsgericht|tingshus|palais de justice|tribunale|courthouse)\b/i],
  ["bank", /\b(banks?\b|sparkasse|bankhaus|banque|banca|banco|stock exchange|börse|exchange)\b/i],
  ["hotel", /\b(hotels?|hôtel|albergo|inn\b|gasthof|gasthaus)\b/i],
  ["office", /\b(office building|bürohaus|verwaltungsgebäude|kontorshus|kantoor|headquarters|administration building|dienstgebäude)\b/i],
  ["stadium", /\b(stadiums?|stadion|arena|stade|stadio|estadio|velodrome|sports hall|sporthalle)\b/i],
  ["pavilion", /\b(pavilions?|pavillon|paviljong|paviljoen|padiglione|pabellón|exhibition)\b/i],
  ["garden", /\b(gardens?|garten|park\b|parks\b|trädgård|tuin|jardin|giardino|jardín|landscape)\b/i],
  ["cemetery", /\b(cemeter(y|ies)|friedhof|kyrkogård|begraafplaats|cimetière|cimitero|cementerio|mausoleum|tomb|grave|crematorium)\b/i],
  ["monument", /\b(monuments?|memorial|denkmal|minnesmärke|monument\b|monumento|obelisk|triumphal arch|triumphbogen|arc de triomphe)\b/i],
  ["lighthouse", /\b(lighthouses?|leuchtturm|fyr\b|vuurtoren|phare|faro)\b/i],
  ["farm", /\b(farms?|barns?|bauernhaus|bauernhof|gård\b|boerderij|ferme|fattoria|granja|stable|stall)\b/i],
  ["gate", /\b(city gate|gate\b|tor\b|stadttor|port\b|porte|porta|puerta)\b/i],
  ["fountain", /\b(fountains?|brunnen|fontän|fontein|fontaine|fontana|fuente)\b/i],
  ["bath", /\b(baths?|bathhouse|badehaus|thermae|swimming pool|hallenbad|badhus|bains|terme)\b/i],
  ["prison", /\b(prisons?|gefängnis|fängelse|gevangenis|prison|carcere|cárcel|penitentiary|jail)\b/i],
  ["barracks", /\b(barracks|kaserne|kasern|kazerne|caserne|caserma|cuartel|arsenal|armory|armoury)\b/i],
];
const STRUCT = [
  ["timber frame", /\b(timber[- ]frame|half-timber|fachwerk|korsvirke|vakwerk|colombages|wooden|wood frame)/i],
  ["masonry", /\b(masonry|mauerwerk|stone|brick|ziegel|backstein|tegel|baksteen|brique|mattoni|ladrillo|sandstone|granite|marble)\b/i],
  ["reinforced concrete", /\b(reinforced concrete|stahlbeton|armerad betong|béton armé|cemento armato|hormigón armado|concrete shell|prestressed)/i],
  ["steel frame", /\b(steel frame|steel structure|stahlskelett|stålstomme|staalskelet|structure métallique|cast iron|wrought iron|gusseisen|iron and glass)/i],
  ["glass", /\b(glass|glas\b|glazed|curtain wall|vorhangfassade|verre|vetro|vidrio|greenhouse|conservatory|gewächshaus)\b/i],
  ["vaulted", /\b(vault(ed|s)?|gewölbe|valv|gewelf|voûte|volta|bóveda|rib vault|barrel vault)\b/i],
  ["domed", /\b(dome[ds]?|kuppel|kupol|koepel|coupole|cupola|cúpula)\b/i],
  ["arched", /\b(arch(es|ed)?\b|arcade|bogen|båge|boog|arc\b|arco)\b/i],
];
const PERIOD = [
  ["medieval", /\b(medieval|middle ages|mittelalter|medeltid|middeleeuw|moyen âge|medievale|medieval)\b/i],
  ["modernism", /\b(modernis[mt]|moderne\b|funktionalism|functionalism|functionalisme|bauhaus|international style|neues bauen|razionalismo)/i],
  ["historicism", /\b(historicism|historismus|historicism|eclectic|eklektizismus|beaux-arts|gründerzeit)/i],
  ["postmodernism", /\b(post-?modern)/i],
  ["contemporary", /\b(contemporary|zeitgenössisch|samtida|hedendaags|high-tech|deconstructivis)/i],
];
// Tags that get their own search index file (a fixed vocabulary); places, architects and other names stay on the walls only.
export const indexable = t => CONTROLLED.has(t) || /^\d{1,2}(st|nd|rd|th) century$/.test(t);
const norm = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const words = s => norm(s).split(/[^a-z0-9]+/).filter(w => w.length > 3 && !/^(haus|house|kirche|church|der|die|das|und|the|and|von|van|des|del|della|entwurf|wettbewerb|neubau|umbau|projekt|project|building|gebaude|plan|ansicht|schnitt)$/.test(w));
const century = y => { y = +y; if (!y || y < 500 || y > 2100) return []; const c = Math.floor((y - 1) / 100) + 1, suf = c === 21 ? "st" : c === 22 ? "nd" : c === 23 ? "rd" : "th"; return [`${c}${suf} century`, `${Math.floor(y / 10) * 10}s`]; };

// Which Wikipedia to try first, from the collection key (archive and country).
const LANG = { tub: "de", labw: "de", albertina: "de", fotothek: "de", arkdes: "sv", rijks: "nl", habs: "en", haer: "en" };
const CLANG = { germany: "de", austria: "de", switzerland: "de", france: "fr", belgium: "fr", italy: "it", spain: "es", netherlands: "nl", sweden: "sv", norway: "no", denmark: "da", finland: "fi", poland: "pl", "czech-republic": "cs", portugal: "pt", brazil: "pt", mexico: "es", argentina: "es", chile: "es", japan: "ja", russia: "ru" };
export const langOf = k => { const b = String(k).replace(/^s-(small-|photo-)?/, ""), src = b.split("-")[0];
  if (LANG[src]) return LANG[src]; if (src === "drawings") { const c = b.replace(/^drawings-/, "").replace(/-\d+$/, ""); return CLANG[c] || "en"; } return "en"; };

// Tags that need no article: the archive, place words, years and drawing types from the sheets' captions.
export function baseTags(k, title, w) {
  const out = new Set(), b = String(k).replace(/^s-(small-|photo-)?/, ""), src = b.split("-")[0];
  const SRC = { tub: "tu berlin archive", labw: "baden-wurttemberg archive", albertina: "albertina", fotothek: "deutsche fotothek", arkdes: "arkdes", rijks: "rijksmuseum", habs: "habs", haer: "haer", drawings: "wikimedia commons" };
  if (SRC[src]) out.add(SRC[src]);
  if (src === "habs" || src === "haer") { out.add("united states"); out.add(src === "habs" ? "historic american buildings survey" : "historic american engineering record"); out.add("measured survey"); }
  if (src === "tub") out.add("architekturmuseum"); if (src === "arkdes") out.add("sweden"); if (src === "rijks") out.add("netherlands");
  if (src === "labw") out.add("germany"); if (src === "albertina") out.add("austria");
  const ctry = b.match(/^drawings-(.+?)(-\d+)?$/); if (ctry) out.add(ctry[1].replace(/-/g, " "));
  if (/^s-photo-/.test(k)) out.add("photo set"); else if (/^s-small-/.test(k)) out.add("small set"); else out.add("drawing set");
  const t = String(title || "").split("·").pop().trim(); if (t && t.length < 40 && !/^unknown|^unbekannt/i.test(t)) out.add(norm(t));
  for (const p of String(w.place || "").split(/,\s*/).slice(0, 3)) { const n = norm(p).trim(); if (n && n.length > 2 && n.length < 40 && !/county|^\d/.test(n)) out.add(n); }
  const years = []; for (const x of w.sheets || []) { const m = String(x.s || "").match(/\b(1[2-9]\d\d|20[0-2]\d)\b/); if (m) years.push(+m[1]); }
  if (years.length) { years.sort((a, b) => a - b); for (const c of century(years[0])) out.add(c); }
  for (const x of (w.sheets || []).slice(0, 20)) { const h = textTags(x.s); if (h.type) out.add(h.type); if (/^Photo/.test(x.s || "")) out.add("photograph"); }
  const h = textTags(w.g); for (const g of ["style", "material", "element"]) for (const id of h[g] || []) out.add(id);
  for (const [tag, re] of TYPES) if (re.test(w.g)) { out.add(tag); break; }
  // German, Dutch and Swedish compounds name the type at the end of the word: Abteikirche, Hauptbahnhof, Stadsbibliotek.
  for (const wd of norm(w.g).split(/[^a-z]+/)) for (const [re, tag] of COMPOUND) if (wd.length >= 4 && re.test(wd)) out.add(tag);
  // Every sheet's caption, not just the wall's name: what the drawings show and what they show it in.
  const seen = new Map(); for (const x of (w.sheets || []).slice(0, 30)) { const h2 = textTags(`${x.s || ""} ${x.name || ""}`); for (const g of ["style", "material", "element"]) for (const id of h2[g] || []) seen.set(id, (seen.get(id) || 0) + 1); }
  for (const [id] of [...seen].sort((a, b) => b[1] - a[1]).slice(0, 6)) out.add(id);
  // Who drew or designed it: the most frequent author in the credits (not the archive, not "unknown").
  const au = new Map(); for (const x of w.sheets || []) { const a = String((x.credit || {}).author || "").replace(/\s*\(.*?\)\s*/g, " ").replace(/\s+/g, " ").trim();
    if (a && a.length > 3 && a.length < 48 && !/^(unknown|unbekannt|n\.?\s?n\.?|anonym|okänd|onbekend|not provided|historic american|library of congress|u\.s\.|national park|archite[ck]tur|museum|archiv|stadt|amt|bureau|office)/i.test(a) && !/\d{3}|https?:|\b(and|und|&)\b.*\b(and|und|&)\b/i.test(a)) au.set(a, (au.get(a) || 0) + 1); }
  for (const [a] of [...au].sort((x, y) => y[1] - x[1]).slice(0, 2)) out.add(norm(a));
  // Size of the set and how it was drawn
  const nd = (w.sheets || []).filter(x => /^(Drawing|Model)/.test(x.s || "")).length;
  if (nd >= 20) out.add("large set"); if (nd === 1) out.add("single sheet");
  return [...normTags(out)];
}
const COMPOUND = [[/kirche$|kerk$|kyrka$/, "church"], [/kapelle$|kapel$|kapell$/, "chapel"], [/rathaus$|stadhuis$|radhus$/, "town hall"], [/bahnhof$|station$|stationen$/, "station"], [/schule$|school$|skola$|gymnasium$/, "school"],
  [/schloss$|slott$|palais$/, "palace"], [/burg$/, "castle"], [/brucke$|brug$|bron$/, "bridge"], [/turm$|toren$|tornet$/, "tower"], [/kloster$|klooster$|abtei$/, "monastery"], [/bibliothek$|bibliotheek$|bibliotek$/, "library"],
  [/museum$|museet$/, "museum"], [/theater$|teatern$|schauspielhaus$/, "theatre"], [/krankenhaus$|spital$|sjukhus$|ziekenhuis$/, "hospital"], [/fabrik$|fabriek$/, "factory"], [/speicher$|lagerhaus$|pakhuis$/, "warehouse"],
  [/markthalle$|saluhall$/, "market"], [/gericht$|gerechtsgebouw$|tingshus$/, "courthouse"], [/gefangnis$|gevangenis$|fangelse$/, "prison"], [/villa$/, "villa"],
  [/wohnhaus$|landhaus$|bauernhaus$|herrenhaus$|woonhuis$|gard$|gården$/, "house"], [/denkmal$|monument$/, "monument"], [/friedhof$|kyrkogard$/, "cemetery"], [/dom$|kathedrale$|domkyrka$/, "cathedral"]];
// One word for one idea: archive languages and near-synonyms folded into the English tag the search uses.
const SYN = { kirche: "church", kerk: "church", kyrka: "church", eglise: "church", église: "church", chiesa: "church", iglesia: "church", rathaus: "town hall", stadhuis: "town hall", radhus: "town hall", "city hall": "town hall",
  bahnhof: "station", "railway station": "station", "train station": "station", schule: "school", skola: "school", school: "school", schloss: "palace", slott: "palace", palais: "palace", palazzo: "palace", burg: "castle",
  wohnhaus: "house", "dwelling": "house", "residence": "house", villa: "villa", krankenhaus: "hospital", sjukhus: "hospital", museum: "museum", bibliothek: "library", theater: "theatre", "theater building": "theatre",
  brucke: "bridge", brücke: "bridge", bro: "bridge", turm: "tower", fabrik: "factory", lagerhaus: "warehouse", kloster: "monastery", abbey: "monastery", "abtei": "monastery", dom: "cathedral", "münster": "cathedral",
  photo: "photograph", foto: "photograph", photography: "photograph", grundriss: "plan", "floor plan": "plan", plattegrond: "plan", ritning: "drawing", ansicht: "elevation", fassade: "elevation", facade: "elevation", schnitt: "section", "cross section": "section", querschnitt: "section", "längsschnitt": "section",
  backstein: "brick", ziegel: "brick", "tegel": "brick", holz: "timber", wood: "timber", trä: "timber", stein: "stone", sten: "stone", beton: "concrete", "reinforced concrete": "concrete", stahl: "steel", iron: "iron", eisen: "iron", glas: "glass",
  gotik: "gothic", "gothic revival": "gothic revival", "neo-gothic": "gothic revival", neugotik: "gothic revival", barock: "baroque", renaissance: "renaissance", klassizismus: "neoclassical", "neoclassicism": "neoclassical", "jugendstil": "art nouveau", "modernism": "modernist", "modern architecture": "modernist", funktionalism: "modernist", "brutalism": "brutalist" };
const DROP = /^(architecture|building|structure|image|picture|file|drawing set|wikimedia commons|commons|page|item|object|other|unknown|none|various|misc)$/;
export function normTags(tags) { const out = new Set();
  for (let t of tags) { t = norm(String(t)).replace(/\s+/g, " ").trim(); if (!t || t.length < 2 || t.length > 48 || DROP.test(t)) continue; out.add(SYN[t] || t); }
  if (out.has("photograph") && out.has("photo set")) out.delete("photograph"); return out; }

// No Wikipedia article: try Wikidata's own search, which knows many listed buildings that have no article
// (most HABS sites are in it through the US National Register). Accepted only when the name matches closely and the
// item is a building or structure somewhere plausible.
export async function wikidataSearch(getJSON, { name, place, lang }) {
  const want = words(name); if (want.length < 2) return null; const city = norm(String(place || "").split(/,\s*/)[0] || "");
  for (const L of [...new Set([lang || "en", "en"])]) {
    const r = await getJSON("https://www.wikidata.org/w/api.php?" + new URLSearchParams({ action: "wbsearchentities", search: name, language: L, uselang: L, type: "item", limit: "5", format: "json", origin: "*" }));
    for (const h of (r && r.search) || []) { const got = words(h.label || ""), ov = want.filter(x => got.includes(x)).length / Math.max(want.length, got.length);
      const d = norm(h.description || ""); if (ov < 0.7) continue;
      if (/\b(painting|person|human|film|album|song|family name|given name|ship|book|novel|species|disambiguation|scholarly article|band|company|politician)\b/.test(d)) continue;
      if (city && city.length > 2 && d && !d.includes(city) && !/building|house|church|bridge|station|hall|school|tower|mill|farm|castle|palace|structure|monument|museum|theatre|theater|chapel|barn|lighthouse|hotel|bank|factory|library|courthouse|register/.test(d)) continue;
      const w = await wikidataTags(getJSON, h.id); if (!w.tags.length && !w.ll) continue;
      return { tags: w.tags, url: "https://www.wikidata.org/wiki/" + h.id, qid: h.id, name: w.name, ll: w.ll, y: w.y, al: w.al, ty: w.ty, pl: w.pl, cat: w.cat }; } }
  return null;
}

// Find the article. Returns { tags, url } or null.
export async function articleTags(getJSON, { name, place, lang }) {
  const want = words(name); if (!want.length) return null;
  const city = String(place || "").split(/,\s*/)[0] || "";
  for (const L of [...new Set([lang || "en", "en"])]) {
    const api = `https://${L}.wikipedia.org/w/api.php?`;
    const s = await getJSON(api + new URLSearchParams({ action: "query", list: "search", format: "json", formatversion: "2", origin: "*", srlimit: "3", srprop: "", srsearch: `${name} ${city}`.trim() }));
    const hits = ((s && s.query && s.query.search) || []).map(x => x.title);
    // The article's title has to share most of the wall's name, so a search never lands on an unrelated page.
    const title = hits.find(t => { const tw = new Set(words(t)); return want.filter(x => tw.has(x)).length >= Math.max(1, Math.ceil(want.length * 0.6)); });
    if (!title) continue;
    const p = await getJSON(api + new URLSearchParams({ action: "query", prop: "extracts|pageprops", explaintext: "1", exsectionformat: "plain", ppprop: "wikibase_item", redirects: "1", titles: title, format: "json", formatversion: "2", origin: "*" }));
    const page = ((p && p.query && p.query.pages) || [])[0]; if (!page || page.missing) continue;
    const text = String(page.extract || "").slice(0, 20000), qid = page.pageprops && page.pageprops.wikibase_item;
    const tags = new Set();
    for (const [tag, re] of TYPES) if (re.test(title) || re.test(text.slice(0, 1500))) tags.add(tag);
    // Only the opening of the article: later sections mention neighbours, other buildings and restorations.
    const lead = text.slice(0, 3000);
    for (const [tag, re] of STRUCT) if (re.test(lead)) tags.add(tag);
    for (const [tag, re] of PERIOD) if (re.test(lead)) tags.add(tag);
    const h = textTags(lead); for (const g of ["style", "material", "element"]) for (const id of (h[g] || []).slice(0, 4)) tags.add(id);
    let en = "";
    let ll = null, yr = 0, ex = {};
    if (qid) { const w = await wikidataTags(getJSON, qid); for (const t of w.tags) tags.add(t); en = w.name; ll = w.ll; yr = w.y; ex = { al: w.al, ty: w.ty, pl: w.pl, cat: w.cat }; }
    if (tags.size < 2) continue;
    return { tags: [...tags].slice(0, 20), url: `https://${L}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`, qid: qid || "", name: en, ll, y: yr, ...ex };
  }
  return null;
}

// Structured facts from Wikidata, as English labels: type, style, material, architect, place, country, heritage status, century.
export async function wikidataTags(getJSON, qid) {
  const wd = p => getJSON("https://www.wikidata.org/w/api.php?" + new URLSearchParams({ format: "json", origin: "*", ...p }));
  const e = ((await wd({ action: "wbgetentities", ids: qid, props: "claims|labels|aliases", languages: "en|de|fr|nl|sv|it|es|da|nb|fi|pl|cs" })) || {}).entities || {}, c = (e[qid] || {}).claims || {};
  const name = (((e[qid] || {}).labels || {}).en || {}).value || "";
  // Every name the building goes by (labels and aliases in the archives' languages), for matching walls across archives.
  const al = [...new Set([...Object.values((e[qid] || {}).labels || {}).map(x => x.value), ...Object.values((e[qid] || {}).aliases || {}).flat().map(x => x.value)].filter(x => x && x.length < 90))].slice(0, 24);
  const str = k => (c[k] || []).map(x => x.mainsnak && x.mainsnak.datavalue && x.mainsnak.datavalue.value).filter(v => typeof v === "string");
  const ids = k => (c[k] || []).map(x => x.mainsnak && x.mainsnak.datavalue && x.mainsnak.datavalue.value && x.mainsnak.datavalue.value.id).filter(Boolean);
  const want = [...ids("P31").slice(0, 3), ...ids("P149").slice(0, 3), ...ids("P186").slice(0, 3), ...ids("P84").slice(0, 3), ...ids("P131").slice(0, 1), ...ids("P17").slice(0, 1), ...ids("P1435").slice(0, 2)];
  const out = [];
  if (want.length) { const L = ((await wd({ action: "wbgetentities", ids: [...new Set(want)].join("|"), props: "labels", languages: "en" })) || {}).entities || {};
    for (const id of want) { const l = L[id] && L[id].labels && L[id].labels.en && L[id].labels.en.value; if (l && l.length < 60 && !/^Q\d+$/.test(l)) out.push(norm(l)); } }
  const t = ((c.P571 || c.P1619 || [])[0] || {}).mainsnak, y = t && t.datavalue && String(t.datavalue.value.time || "").match(/^[+]?0*(\d{3,4})-/);
  if (y) out.push(...century(y[1]));
  const co = ((c.P625 || [])[0] || {}).mainsnak, cv = co && co.datavalue && co.datavalue.value;
  return { tags: out, name: name.length < 100 ? name : "", ll: cv && isFinite(cv.latitude) ? [+cv.latitude.toFixed(4), +cv.longitude.toFixed(4)] : null, y: y ? +y[1] : 0,
    al, ty: ids("P31").slice(0, 3), pl: str("P3311").slice(0, 4), cat: (str("P373")[0] || "").slice(0, 200) };
}

const CONTROLLED = new Set([...TYPES, ...STRUCT, ...PERIOD].map(x => x[0]).concat(["photo set", "small set", "drawing set", "photograph", "measured survey"]));
