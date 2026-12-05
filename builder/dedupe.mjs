// pinup.wall duplicate control, run each time the collections are written.
// 1. Same image from two archives: images whose fingerprints (from the CLIP tagger) match within 4 bits out of 64
//    are treated as one scan. The first copy wins: architect walls first, then collections in the order built.
// 2. Same building from two archives: walls with the same normalised name in different collections are merged into
//    the first one (up to 20 sheets), each sheet keeping its own credit. Generic names ("town hall") are never merged.
// Walls left with fewer than 5 drawings are dropped. A report goes to data/dedupe.json.

const GENERIC = /^(town ?hall|city ?hall|rathaus|raadhuis|stadshus|parish church|pfarrkirche|church|kirche|kyrka|kerk|chapel|kapelle|school|schule|skola|school building|railway station|bahnhof|station|bridge|brucke|bro|house|haus|hus|villa|palace|schloss|slott|museum|library|bibliothek|bibliotek|hospital|krankenhaus|sjukhus|theatre|theater|teater|market|markt|tower|turm|mill|muhle|barn|farmhouse|cemetery|friedhof|kyrkogard|monument|denkmal|fountain|brunnen|gate|tor|unknown|unbekannt|okand)$/;
export const normName = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
  .replace(/ß/g, "ss").replace(/\(.*?\)/g, " ").replace(/[^a-z0-9]+/g, " ").replace(/^(the|der|die|das|de|het|la|le|il) /, "").trim();
const okToMerge = n => n.length >= 10 && (n.includes(" ") || n.length >= 12) && !GENERIC.test(n);

const pop = x => { let c = 0; while (x) { x &= x - 1n; c++; } return c; };
class SigIndex {
  constructor() { this.bands = [new Map(), new Map(), new Map(), new Map()]; }
  find(sig) { if (!sig || sig.length !== 16) return null; const v = BigInt("0x" + sig);
    for (let b = 0; b < 4; b++) { const l = this.bands[b].get(sig.slice(b * 4, b * 4 + 4)); if (l) for (const [s, owner] of l) if (pop(v ^ s) <= 3) return owner; }
    return null; }
  add(sig, owner) { if (!sig || sig.length !== 16) return; const v = BigInt("0x" + sig);
    for (let b = 0; b < 4; b++) { const k = sig.slice(b * 4, b * 4 + 4); const m = this.bands[b]; if (!m.has(k)) m.set(k, []); m.get(k).push([v, owner]); } }
}
const isDraw = x => /^(Drawing|Model)/.test(x.s);

// groups: Map of collection key -> {k, title, walls:[{g, place, sheets}]} (mutated in place).
// archWalls: [{k, g, sheets}] from the architect files (read only: they win every tie).
export function dedupe({ groups, archWalls, sigOf, hidden }) {
  const idx = new SigIndex(), names = new Map(), rep = { at: Date.now(), sheets: 0, walls: 0, merged: [], hidden: 0 };
  for (const w of archWalls) { for (const x of w.sheets) idx.add(sigOf(x.src), w.k + "|" + w.g); const n = normName(w.g); if (okToMerge(n) && !names.has(n)) names.set(n, { arch: true, k: w.k, g: w.g }); }
  for (const grp of groups.values()) {
    const keep = [];
    for (const w of grp.walls) {
      if (hidden && (hidden.has(grp.k) || hidden.has(grp.k + "|" + w.g))) { rep.hidden++; continue; }
      const own = grp.k + "|" + w.g;
      const before = w.sheets.length;
      w.sheets = w.sheets.filter(x => { const o = idx.find(sigOf(x.src)); if (o && o !== own) return false; idx.add(sigOf(x.src), own); return true; });
      rep.sheets += before - w.sheets.length;
      const n = normName(w.g), first = okToMerge(n) ? names.get(n) : null;
      if (first && !first.arch && first.wall !== w) {
        // Same building, already on an earlier collection's wall: move the new sheets there.
        const seen = new Set(first.wall.sheets.map(x => x.src));
        for (const x of w.sheets) if (first.wall.sheets.length < 20 && !seen.has(x.src)) { first.wall.sheets.push(x); seen.add(x.src); }
        rep.merged.push([grp.k + " · " + w.g, first.k + " · " + first.wall.g]); continue;
      }
      // Main walls need 5 drawings; "small" collections take 1 to 4. A main wall that falls under 5 is handed back to be moved.
      if (grp.k.startsWith("s-photo-")) { if (w.sheets.length < 3) { rep.walls++; continue; } if (okToMerge(n) && !names.has(n)) names.set(n, { k: grp.k, wall: w }); keep.push(w); continue; }
      const nd = w.sheets.filter(isDraw).length, min = grp.k.startsWith("s-small-") ? 1 : 5;
      if (nd < min) { if (nd >= 1) (rep.demoted = rep.demoted || []).push({ grp, w }); else rep.walls++; continue; }
      if (first && first.arch) rep.merged.push([grp.k + " · " + w.g, "also on " + first.k + " · " + first.g + " (kept both)"]);
      if (okToMerge(n) && !names.has(n)) names.set(n, { k: grp.k, wall: w });
      keep.push(w);
    }
    grp.walls = keep;
  }
  rep.merged = rep.merged.slice(-500);
  return rep;
}
