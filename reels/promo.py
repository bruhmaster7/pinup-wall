# Promo reels built to send people to the site: each one is a single real building with free drawings.
# Hook (the building's name) -> its wall on a phone -> a sheet up close -> "38,000+ buildings" -> call to action.
# Also writes captions.md: post text, hashtags and the direct link to each wall.
import asyncio, base64, json, os, re, urllib.request, urllib.parse
from playwright.async_api import async_playwright
import film2 as F
SITE = F.SITE; OUT = F.OUT
sl = lambda x: (re.sub(r"[^a-z0-9]+", "-", __import__("unicodedata").normalize("NFD", str(x).lower()).encode("ascii", "ignore").decode()).strip("-")[:48] or "x")
def hk(k):
    h = 2166136261
    for ch in k: h = ((h ^ ord(ch)) * 16777619) & 0xFFFFFFFF
    d, out = "0123456789abcdefghijklmnopqrstuvwxyz", ""
    while True:
        out = d[h % 36] + out; h //= 36
        if not h: return out
def get(path):
    with urllib.request.urlopen(urllib.request.Request(SITE + path, headers={"user-agent": "pinup.wall reels"}), timeout=60) as r: return json.loads(r.read())
def pick_walls(n=6):
    m = get("data/map.json"); cand = {}
    for p in m["w"]:
        if len(p) > 7 and p[7]: continue                     # building located by its own coordinates (a known building)
        cand.setdefault(p[5], []).append(p)
    out, seen_k = [], set()
    for page, pts in sorted(cand.items(), key=lambda x: -len(x[1]))[:60]:
        try: sp = get(f"data/survey/{page}.json")
        except Exception: continue
        walls = {(a["k"], w["g"]): (a, w) for a in sp.get("arch", []) for w in a.get("w", [])}
        for p in pts:
            k = m["k"][p[4]]; aw = walls.get((k, p[6]))
            if not aw: continue
            a, w = aw; src = ((w.get("c") or {}).get("src") or "")
            if (w.get("n") or 0) >= 6 and len(p[6]) <= 46 and "wikimedia" in src and k not in seen_k:
                out.append({"k": k, "page": page, "name": p[6], "n": w["n"], "year": p[2], "t": w.get("t") or []})
    out.sort(key=lambda x: -x["n"]); res = []
    for w in out:
        if w["k"] in seen_k: continue
        seen_k.add(w["k"]); res.append(w)
        if len(res) >= n: break
    return res
async def one(cp, pg, w, i):
    # the same deep link the search-engine pages use: /?k=<collection>#p-<hash of "pa:<collection>|<wall slug>">
    await pg.goto(f"{SITE}?k={urllib.parse.quote(w['k'])}#p-{hk('pa:' + w['k'] + '|' + sl(w['name']))}", wait_until="networkidle"); await F.wait(pg, 9000)
    await pg.add_style_tag(content="*{scroll-behavior:auto!important} ::-webkit-scrollbar{display:none}")
    await pg.evaluate("window.scrollTo(0,0)")
    for _ in range(20):
        if await pg.evaluate("()=>[...document.querySelectorAll('#wall img')].every(i=>i.complete)"): break
        await F.wait(pg, 500)
    if not await F.frac(pg, "#wall"):
        print("no wall for", w["name"], await pg.evaluate("()=>location.href"), await pg.evaluate("()=>(document.querySelector('#app h1')||{}).textContent"), await pg.evaluate("()=>document.getElementById('app').innerText.slice(0,200)"))
        return None
    name = re.split(r",\s*", w["name"])[0]; city = ", ".join(re.split(r",\s*", w["name"])[1:])
    r = F.Reel(cp, pg, f"promo-{i+1}-{sl(name)}")
    kick = "[ " + " · ".join(x for x in [city, str(w["year"]) if w["year"] else ""] if x) + " ]" if (city or w["year"]) else "[ open archives ]"
    for f in range(int(2.2*30)):
        d = await cp.evaluate("([t,o])=>R.frame('hookW',t,o)", [f/30, {"name": name, "kicker": kick}]); r.enc.put(base64.b64decode(d.split(",")[1])); r.g += 1
    await pg.evaluate("()=>{const w=document.getElementById('wall');w.scrollIntoView({block:'start'});scrollBy(0,-70)}"); await F.wait(pg, 1500)
    wy = await pg.evaluate("()=>{const r=document.getElementById('wall').getBoundingClientRect();return Math.min(.75,Math.max(.25,(r.top+Math.min(r.height,innerHeight-r.top)/2)/innerHeight))}")
    await r.seg(4.6, [f"{w['n']}{'+' if w['n'] >= 30 else ''} drawings.", "*Free."], "[ plans · sections · elevations ]", phone_in=True,
                zoom=lambda u: {"s": 1 + .7*F.eio(u/.5), "fx": .3 + .4*F.eio((u-.4)/.6), "fy": wy})
    if await F.frac(pg, "#wall .sheet"):
        await F.tap_then(r, "#wall .sheet", ["Zoom into", "*every sheet."], None, zoom={"s": 1.7, "fx": .3, "fy": wy}); await F.wait(pg, 6500)
        await r.seg(3.0, ["Zoom into", "*every sheet."], "[ credited · how to cite ]", wipe_in=False, dark=True, wipe_out=True, zoom=lambda u: {"s": 1 + .35*F.eio(u), "fx": .5, "fy": .45})
    await r.card("stat2", 2.0); await r.card("cta", 3.2); r.close()
    return f"{SITE}w/{urllib.parse.quote(w['k'])}/{sl(w['name'])}"
async def main():
    walls = pick_walls(6); print("picked:", [(w["name"], w["n"]) for w in walls])
    async with async_playwright() as p:
        b = await p.chromium.launch()
        cp = await b.new_page(viewport={"width": 1080, "height": 1920}); await cp.goto("http://127.0.0.1:8799/cards.html"); await cp.evaluate("R.load()")
        ctx = await b.new_context(viewport={"width": 432, "height": 768}, device_scale_factor=2.5, is_mobile=True, has_touch=True, service_workers="block",
                                  user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1")
        html = open(F.INDEX, "rb").read()
        await ctx.route(re.compile(r"^https://pinup-wall\.pages\.dev/(\?[^#]*)?(#.*)?$"), lambda route: route.fulfill(body=html, content_type="text/html; charset=utf-8"))
        pg = await ctx.new_page(); lines = ["# Promo reels: captions and links\n"]
        for i, w in enumerate(walls):
            try:
                link = await one(cp, pg, w, i)
                if not link: continue
                name = re.split(r",\s*", w["name"])[0]; tags = [t for t in w["t"] if re.fullmatch(r"[a-z][a-z ]{2,20}", t)][:4]
                lines += [f"## {i+1}. {w['name']}\n", f"**Video:** promo-{i+1}-{sl(name)}.mp4  \n**Link (put in bio / story link sticker):** {link}\n",
                          f"**Caption:**\n\n{w['n']}{'+' if w['n'] >= 30 else ''} free drawings of {w['name']}. Plans, sections and elevations from open archives, every sheet credited.\n\n"
                          f"Need precedents for studio? Search 38,000+ buildings with drawings at pinup.wall (link in bio).\n\n"
                          f"#architecture #architecturestudent #archistudent #precedentstudy #architecturaldrawing #floorplan #section {' '.join('#'+t.replace(' ','') for t in tags)}\n"]
            except Exception as e: print("failed:", w["name"], repr(e))
        open(os.path.join(OUT, "captions.md"), "w").write("\n".join(lines)); await b.close()
asyncio.run(main())
