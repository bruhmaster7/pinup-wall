# Films the newest pinup.wall (this branch's site/index.html over the live data) on a phone screen and composites it
# into animated 1080x1920 reels: phone in frame, moving headlines, callouts, taps, punch-in zooms and wipes.
import asyncio, base64, subprocess, os, re, http.server, threading, functools
from playwright.async_api import async_playwright
SITE = "https://pinup-wall.pages.dev/"
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, "out"); os.makedirs(OUT, exist_ok=True)
INDEX = os.path.join(HERE, "..", "site", "index.html")
threading.Thread(target=lambda: http.server.ThreadingHTTPServer(("127.0.0.1", 8799), functools.partial(http.server.SimpleHTTPRequestHandler, directory=HERE)).serve_forever(), daemon=True).start()
cl = lambda x: max(0.0, min(1.0, x))
def eio(t):
    t = cl(t); return 4*t*t*t if t < .5 else 1-((-2*t+2)**3)/2
class Enc:
    def __init__(s, name):
        s.tmp = os.path.join(OUT, name + ".tmp.mp4"); s.dst = os.path.join(OUT, name + ".mp4"); s.n = 0
        s.p = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", "30", "-c:v", "mjpeg", "-i", "-", "-vf", "scale=1080:1920,format=yuv420p",
                                "-c:v", "libx264", "-crf", "18", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-movflags", "+faststart", s.tmp], stdin=subprocess.PIPE)
    def put(s, b): s.p.stdin.write(b); s.n += 1
    def close(s):
        s.p.stdin.close()
        if s.p.wait() == 0: os.replace(s.tmp, s.dst); print("wrote", s.dst, s.n / 30, "s")
class Reel:
    def __init__(s, cp, pg, name): s.cp, s.pg, s.enc, s.g = cp, pg, Enc(name), 0
    async def card(s, k, dur):
        for f in range(int(dur*30)):
            d = await s.cp.evaluate(f"R.frame('{k}',{f/30})"); s.enc.put(base64.b64decode(d.split(",")[1])); s.g += 1
    async def seg(s, dur, head, sub=None, act=None, zoom=None, call=None, tap=None, phone_in=False, wipe_in=True, wipe_out=False, dark=False):
        n = max(2, int(dur*30))
        for f in range(n):
            u = f/(n-1); t = f/30
            if act: await act(f, n)
            b64 = base64.b64encode(await s.pg.screenshot(type="jpeg", quality=85)).decode()
            o = {"g": s.g/30, "t": t, "head": head, "sub": sub, "dark": dark, "in": eio(t/.7) if phone_in else 1,
                 "zoom": zoom(u) if callable(zoom) else (zoom or {"s": 1, "fx": .5, "fy": .5})}
            if call and t >= call.get("at", 0): o["call"] = {**call, "t": t - call.get("at", 0)}
            if tap and t >= tap.get("at", 0): o["tap"] = {"x": tap["x"], "y": tap["y"], "a": cl(1 - (t - tap.get("at", 0))/.6)}
            if wipe_in and f < 9: o["wipeIn"] = 1 - f/9
            if wipe_out and f >= n-9: o["wipeOut"] = (f-(n-9))/9
            d = await s.cp.evaluate("([b,o])=>C.comp(b,o)", [b64, o]); s.enc.put(base64.b64decode(d.split(",")[1])); s.g += 1
    def close(s): s.enc.close()
async def wait(pg, ms): await pg.wait_for_timeout(ms)
async def go(pg, v, ms=3000):
    await pg.evaluate("v=>{const b=document.querySelector(`[data-xsrc=\"${v}\"]`);if(b)b.click()}", v); await wait(pg, ms)
async def warm(pg, depth):
    for y in range(0, depth, 450): await pg.evaluate(f"window.scrollTo(0,{y})"); await wait(pg, 320)
    await wait(pg, 2000); await pg.evaluate("window.scrollTo(0,0)"); await wait(pg, 1000)
async def frac(pg, sel):
    return await pg.evaluate("""s=>{const e=document.querySelector(s);if(!e)return null;const r=e.getBoundingClientRect();if(r.width===0)return null;return {x:(r.left+r.width/2)/innerWidth,y:(r.top+Math.min(r.height/2,140))/innerHeight}}""", sel)
async def pick(pg, sel, tid, lo=.18, hi=.86):
    return await pg.evaluate("""([s,id,lo,hi])=>{const h=innerHeight;const all=[...document.querySelectorAll(s)];const c=all.find(e=>{const r=e.getBoundingClientRect();return r.top>h*lo&&r.top<h*hi&&r.height>40})||all.find(e=>{const r=e.getBoundingClientRect();return r.top>0&&r.top<h*.9});if(c)c.scrollIntoView({block:'center'});if(c){c.id=id;return true}return false}""", [sel, tid, lo, hi])
def scroller(pg, y0, y1):
    async def a(f, n): await pg.evaluate(f"window.scrollTo(0,{y0+(y1-y0)*eio(f/(n-1))})")
    return a
async def fresh(pg):
    await pg.goto(SITE, wait_until="networkidle"); await wait(pg, 7000)
    await pg.add_style_tag(content="*{scroll-behavior:auto!important} ::-webkit-scrollbar{display:none}")
async def tap_then(r, sel, head, sub=None, dur=.7, zoom=None):
    p = await frac(r.pg, sel)
    if not p: return False
    await r.seg(dur, head, sub, tap={"x": p["x"], "y": p["y"], "at": .1}, wipe_in=False, zoom=zoom)
    await r.pg.evaluate("s=>document.querySelector(s).click()", sel); return True

async def reel_precedents(cp, pg):
    r = Reel(cp, pg, "pinupwall-reel-1-precedents"); await fresh(pg); await go(pg, "precedents"); await warm(pg, 9000)
    await r.card("hookA", 2.6)
    await r.seg(7.0, ["36,000+ walls."], "[ drawings from open archives ]", act=scroller(pg, 0, 7000), phone_in=True)
    await pg.evaluate("window.scrollTo(0,0)"); await wait(pg, 400)
    if await frac(pg, '[data-dt="section"]'):
        await tap_then(r, '[data-dt="section"]', ["Filter by *drawing."], "[ plans · sections · elevations · photos ]"); await wait(pg, 2500); await warm(pg, 2000)
        await r.seg(3.6, ["Filter by *drawing."], "[ plans · sections · elevations · photos ]", act=scroller(pg, 0, 1400), wipe_in=False,
                    call={"text": "Sections only", "x": .3, "y": .3, "at": .2, "up": False})
    await pg.evaluate("()=>{const b=document.querySelector('[data-dt=\"\"]');if(b)b.click()}"); await wait(pg, 2500); await pg.evaluate("window.scrollTo(0,0)"); await wait(pg, 800)
    if await pick(pg, "#app .card .open", "__p", 0, 1):
        await tap_then(r, "#__p", ["Filter by *drawing."], None); await wait(pg, 4500); await pg.evaluate("window.scrollTo(0,0)"); await wait(pg, 1500)
        w = await frac(pg, "#wall") or {"x": .5, "y": .6}
        await r.seg(5.2, ["Every sheet at", "*true size."], "[ with a scale figure ]", zoom=lambda u: {"s": 1+.5*eio(u/.8), "fx": .5, "fy": w["y"]},
                    call={"text": "5′9″ figure", "x": .86, "y": w["y"]+.04, "at": 2.6, "up": True})
        if await frac(pg, "#wall .sheet"):
            await tap_then(r, "#wall .sheet", ["Open any *sheet."], None, zoom={"s": 1.5, "fx": .5, "fy": w["y"]}); await wait(pg, 7000)
            await r.seg(3.0, ["Open any *sheet."], "[ zoom right in ]", wipe_in=False, dark=True)
            await r.seg(3.6, ["Cite it in *one tap."], "[ author · licence · source ]", wipe_in=False, dark=True, wipe_out=True,
                        zoom=lambda u: {"s": 1+.9*eio(u/.6), "fx": .5, "fy": .1}, call={"text": "How to cite", "x": .45, "y": .2, "at": 1.0, "up": False})
            await pg.keyboard.press("Escape")
    await r.card("end", 3.0); r.close()

async def reel_search_map(cp, pg):
    r = Reel(cp, pg, "pinupwall-reel-2-search-and-map"); await fresh(pg)
    await r.card("hookB", 2.4)
    q = "courtyard"
    async def typer(f, n):
        k = min(len(q), int(f/(n-8)*len(q)+.999)) if f < n-8 else len(q)
        await pg.evaluate("v=>{document.getElementById('q').value=v}", q[:k])
    await r.seg(2.4, ["Search *everything."], "[ 30+ tags on every wall ]", act=typer, phone_in=True)
    await pg.evaluate("()=>{const i=document.getElementById('q');i.dispatchEvent(new Event('input',{bubbles:true}))}"); await wait(pg, 4000); await warm(pg, 3500)
    await r.seg(4.2, ["Search *everything."], "[ from articles + image recognition ]", act=scroller(pg, 0, 2400), wipe_in=False)
    await pg.evaluate("window.scrollTo(0,0)"); await wait(pg, 500)
    if await pg.evaluate("()=>{const b=[...document.querySelectorAll('#app button')].find(x=>x.textContent.trim()==='concrete');if(b){b.id='__tag';return true}return false}"):
        await tap_then(r, "#__tag", ["Tap a *tag."], "[ daylight · reuse · concrete · timber… ]", dur=.9); await wait(pg, 3500); await warm(pg, 3000)
        await r.seg(3.8, ["Tap a *tag."], "[ daylight · reuse · concrete · timber… ]", act=scroller(pg, 0, 2200), wipe_in=False)
    await pg.evaluate("()=>{const i=document.getElementById('q');i.value='';i.dispatchEvent(new Event('input',{bubbles:true}))}"); await wait(pg, 1200)
    await go(pg, "precedents", 2000); await go(pg, "map", 9000)
    pins = await pg.evaluate("()=>document.querySelectorAll('.leaflet-marker-icon,.marker-cluster').length")
    print("map pins:", pins)
    if pins > 3 and await frac(pg, ".leaflet-container"):
        b = await (await pg.query_selector("#pwmap")).bounding_box(); cx, cy = b["x"]+b["width"]*.5, b["y"]+b["height"]*.42
        await pg.evaluate("()=>{const m=document.getElementById('pwmap');window.scrollTo(0,m.getBoundingClientRect().top+scrollY-140)}"); await wait(pg, 800)
        async def zoomer(f, n):
            if f in (15, 45, 75): await pg.mouse.move(cx, cy-120); await pg.mouse.wheel(0, -300)
        await r.seg(4.6, ["Precedents on a *map."], "[ every building with a location ]", act=zoomer)
        await pg.evaluate("window.scrollTo(0,0)"); await wait(pg, 600)
        async def years(f, n):
            v = 1000 + int(eio(f/(n-1))*36)*25
            await pg.evaluate("v=>{const s=document.getElementById('mapYr');if(s){s.value=v;s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}))}}", v)
        await r.seg(3.6, ["Filter by *year."], "[ slide from 1000 to today ]", act=years, wipe_in=False, call={"text": "Built from…", "x": .5, "y": .3, "at": .3})
    await r.card("stat", 2.6); await r.card("end", 3.0); r.close()

async def reel_video(cp, pg):
    r = Reel(cp, pg, "pinupwall-reel-3-make-a-video"); await fresh(pg); await go(pg, "precedents"); await warm(pg, 2500)
    await r.card("hookC", 2.6)
    if not await pick(pg, "#app .card .open", "__v"): r.close(); return
    await r.seg(1.6, ["Pick a *wall."], None, phone_in=True)
    await tap_then(r, "#__v", ["Pick a *wall."]); await wait(pg, 4500); await pg.evaluate("window.scrollTo(0,0)"); await wait(pg, 1200)
    await pg.evaluate("()=>{const b=document.querySelector('[data-act=\"video\"]');if(b)b.scrollIntoView({block:'center'})}"); await wait(pg, 600)
    if not await frac(pg, '[data-act="video"]'): r.close(); return
    await tap_then(r, '[data-act="video"]', ["Tap *Make video."], None, dur=1.2); await wait(pg, 7000)
    await pg.evaluate("()=>{const b=document.querySelector('[data-l=\"10\"]');if(b)b.click()}"); await wait(pg, 600)
    await pg.evaluate("()=>{const real=performance.now.bind(performance);window.__fake=null;performance.now=()=>window.__fake==null?real():window.__fake}")
    async def play(f, n):
        await pg.evaluate("f=>{window.__fake=1e6+f*1000/30}", f)
        if f == 0: await pg.evaluate("()=>{const b=document.getElementById('vPlay');if(b)b.click()}")
        await wait(pg, 40)
    await r.seg(10.2, ["It pins up *itself."], "[ title · pin-up · close-ups · credits ]", act=play, wipe_in=False, zoom={"s": 1.25, "fx": .5, "fy": .3})
    await pg.evaluate("()=>{const b=document.querySelector('[data-f=\"square\"]');if(b)b.click()}"); await wait(pg, 800)
    await r.seg(5.0, ["Any *format."], "[ reel · square · wide ]", act=play, wipe_in=False, zoom={"s": 1.25, "fx": .5, "fy": .3})
    await pg.evaluate("()=>{const f=document.querySelector('.vform');if(f)f.scrollIntoView({block:'start'})}"); await wait(pg, 500)
    await r.seg(3.2, ["Your *cut."], "[ title · tagline · length · sheets ]", wipe_in=False, wipe_out=True, call={"text": "Record video", "x": .5, "y": .8, "at": 1.0, "up": True})
    await r.card("end", 3.0); r.close()

async def reel_small(cp, pg):
    r = Reel(cp, pg, "pinupwall-reel-4-small-finds"); await fresh(pg); await go(pg, "precedents", 2500)
    await r.card("hookD", 2.6)
    await go(pg, "small", 5000); await warm(pg, 5000)
    await r.seg(5.0, ["Small *sets."], "[ 28,000 projects with 1–4 drawings ]", act=scroller(pg, 0, 4200), phone_in=True)
    await go(pg, "precedents", 2500); await go(pg, "photosets", 5000); await warm(pg, 4000)
    print("photo cards:", await pg.evaluate("()=>document.querySelectorAll('#app .card').length"), await pg.evaluate("()=>(document.querySelector('#app h1')||{}).textContent"))
    if not await pg.evaluate("()=>document.querySelectorAll('#app .card').length"):
        await go(pg, "precedents", 2500); await go(pg, "small", 4000); await pg.evaluate("window.scrollTo(0,900)"); await wait(pg, 1500)
    else: await r.seg(4.4, ["Photo *walls."], "[ tagged apart from the drawings ]", act=scroller(pg, 0, 3200))
    await pg.evaluate("window.scrollTo(0,600)"); await wait(pg, 600)
    if await pick(pg, "#app .card .open", "__s"):
        await tap_then(r, "#__s", ["Open a *set."]); await wait(pg, 4500); await pg.evaluate("window.scrollTo(0,0)"); await wait(pg, 1500)
        w = await frac(pg, "#wall") or {"x": .5, "y": .6}
        await r.seg(4.6, ["Pinned like a *crit."], "[ every image credited ]", wipe_in=False, wipe_out=True, zoom=lambda u: {"s": 1+.45*eio(u), "fx": .5, "fy": w["y"]})
    await r.card("end", 3.0); r.close()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        cp = await b.new_page(viewport={"width": 1080, "height": 1920}); await cp.goto("http://127.0.0.1:8799/cards.html"); await cp.evaluate("R.load()")
        ctx = await b.new_context(viewport={"width": 432, "height": 768}, device_scale_factor=2.5, is_mobile=True, has_touch=True, service_workers="block",
                                  user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1")
        html = open(INDEX, "rb").read()
        await ctx.route(re.compile(r"^https://pinup-wall\.pages\.dev/(\?[^#]*)?(#.*)?$"), lambda route: route.fulfill(body=html, content_type="text/html; charset=utf-8"))
        pg = await ctx.new_page()
        for fn in (reel_precedents, reel_search_map, reel_video, reel_small):
            try: await fn(cp, pg)
            except Exception as e: print("reel failed:", fn.__name__, repr(e))
        await b.close()
if __name__ == "__main__": asyncio.run(main())
