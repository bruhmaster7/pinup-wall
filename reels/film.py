# Films pinup.wall on a phone-sized screen and joins it with title and end cards, as two 1080x1920 reels.
import asyncio, base64, subprocess, os, sys, math, http.server, threading, functools
from playwright.async_api import async_playwright
SITE = "https://pinup-wall.pages.dev/"
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, "out"); os.makedirs(OUT, exist_ok=True)
threading.Thread(target=lambda: http.server.ThreadingHTTPServer(("127.0.0.1", 8799), functools.partial(http.server.SimpleHTTPRequestHandler, directory=HERE)).serve_forever(), daemon=True).start()
ease = lambda t: (4*t*t*t if t < .5 else 1-((-2*t+2)**3)/2) if 0 <= t <= 1 else (0 if t < 0 else 1)
TAP = """(([x,y,a])=>{let d=document.getElementById('__tap');if(!d){d=document.createElement('div');d.id='__tap';d.style.cssText='position:fixed;z-index:99999;width:56px;height:56px;margin:-28px 0 0 -28px;border-radius:50%;border:4px solid #E0261B;background:rgba(224,38,27,.18);pointer-events:none';document.body.appendChild(d)}
 d.style.left=x+'px';d.style.top=y+'px';d.style.opacity=a;d.style.transform='scale('+(0.6+0.6*(1-a))+')'})"""
class Enc:
    def __init__(s, name):
        s.tmp = os.path.join(OUT, name + ".tmp.mp4"); s.dst = os.path.join(OUT, name + ".mp4")
        s.p = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", "30", "-c:v", "mjpeg", "-i", "-", "-vf", "scale=1080:1920,format=yuv420p",
                                "-c:v", "libx264", "-crf", "18", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-movflags", "+faststart", s.tmp], stdin=subprocess.PIPE)
    def put(s, b): s.p.stdin.write(b)
    def close(s):
        s.p.stdin.close()
        if s.p.wait() == 0: os.replace(s.tmp, s.dst); print("wrote", s.dst)
async def card(cp, enc, k, dur):
    for f in range(int(dur*30)):
        d = await cp.evaluate(f"R.frame('{k}',{f/30})"); enc.put(base64.b64decode(d.split(",")[1]))
async def shot(pg, enc): enc.put(await pg.screenshot(type="jpeg", quality=92))
async def warm(pg, depth):
    # scroll down slowly once so lazy images and endless-scroll pages load, then back to the top
    for y in range(0, depth, 500): await pg.evaluate(f"window.scrollTo(0,{y})"); await pg.wait_for_timeout(350)
    await pg.wait_for_timeout(2500); await pg.evaluate("window.scrollTo(0,0)"); await pg.wait_for_timeout(1200)
async def scroll(pg, enc, y0, y1, dur):
    n = int(dur*30)
    for f in range(n):
        await pg.evaluate(f"window.scrollTo(0,{y0+(y1-y0)*ease(f/(n-1))})"); await shot(pg, enc)
async def hold(pg, enc, dur):
    for f in range(int(dur*30)): await shot(pg, enc)
async def tap(pg, enc, sel):
    el = await pg.query_selector(sel)
    if not el: return False
    b = await el.bounding_box(); x, y = b["x"]+b["width"]/2, b["y"]+min(b["height"]/2, 160)
    for f in range(12): await pg.evaluate(TAP, [x, y, 1-f/12*0.3]); await shot(pg, enc)
    await el.click(); await pg.evaluate(TAP, [x, y, 0]); return True
async def go(pg, v):
    await pg.evaluate(f"document.querySelector('[data-xsrc=\"{v}\"]') && document.querySelector('[data-xsrc=\"{v}\"]').click()"); await pg.wait_for_timeout(2500)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        cp = await b.new_page(viewport={"width": 1080, "height": 1920}); await cp.goto("http://127.0.0.1:8799/cards.html"); await cp.evaluate("R.load()")
        ctx = await b.new_context(viewport={"width": 432, "height": 768}, device_scale_factor=2.5, is_mobile=True, has_touch=True,
                                  user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1")
        pg = await ctx.new_page(); await pg.goto(SITE, wait_until="networkidle"); await pg.wait_for_timeout(6000)
        await pg.add_style_tag(content="*{scroll-behavior:auto!important} ::-webkit-scrollbar{display:none}")
        # ── Reel A: the long scroll through precedents, then open a wall
        enc = Enc("pinupwall-reel-precedents")
        await card(cp, enc, "hookA", 2.6)
        await go(pg, "precedents"); await warm(pg, 9000)
        await scroll(pg, enc, 0, 7600, 8.5)
        await pg.evaluate("window.scrollTo(0,7600)")
        sel = "#app .card .open"
        ok = await pg.evaluate("""(()=>{const h=innerHeight;const c=[...document.querySelectorAll('#app .card .open')].find(e=>{const r=e.getBoundingClientRect();return r.top>h*.2&&r.bottom<h*.85&&e.querySelector('img')&&e.querySelector('img').complete});if(c){c.id='__pick';return true}return false})()""")
        if ok and await tap(pg, enc, "#__pick"):
            await pg.wait_for_timeout(4000); await pg.evaluate("window.scrollTo(0,0)"); await pg.wait_for_timeout(1500)
            await hold(pg, enc, 0.6); await scroll(pg, enc, 0, 420, 2.4); await hold(pg, enc, 0.6)
        await card(cp, enc, "end", 2.8); enc.close()
        # ── Reel B: search, filters, the map
        await pg.goto(SITE, wait_until="networkidle"); await pg.wait_for_timeout(6000)
        enc = Enc("pinupwall-reel-search-and-map")
        await card(cp, enc, "hookB", 2.4)
        await pg.evaluate("window.scrollTo(0,0)"); q = "library"
        for i in range(len(q)+1):
            await pg.evaluate(f"(()=>{{const i=document.getElementById('q');i.value={q[:i]!r};}})()")
            for f in range(4): await shot(pg, enc)
        await pg.evaluate(f"(()=>{{const i=document.getElementById('q');i.dispatchEvent(new Event('input',{{bubbles:true}}))}})()"); await pg.wait_for_timeout(4000)
        await warm(pg, 4000); await hold(pg, enc, .5); await scroll(pg, enc, 0, 1100, 3.0)
        await pg.evaluate("window.scrollTo(0,1100)")
        ok = await pg.evaluate("""(()=>{const h=innerHeight;const c=[...document.querySelectorAll('#app .card .open')].find(e=>{const r=e.getBoundingClientRect();return r.top>h*.15&&r.bottom<h*.9&&e.querySelector('img')&&e.querySelector('img').complete});if(c){c.id='__pick2';return true}return false})()""")
        if ok and await tap(pg, enc, "#__pick2"):
            await pg.wait_for_timeout(4000); await pg.evaluate("window.scrollTo(0,0)"); await pg.wait_for_timeout(1500)
            await hold(pg, enc, 0.5); await scroll(pg, enc, 0, 420, 2.2); await hold(pg, enc, 0.5)
        if await pg.query_selector('[data-dt="plan"]'):
            await pg.evaluate("window.scrollTo(0,0)"); await pg.wait_for_timeout(300)
            if await tap(pg, enc, '[data-dt="plan"]'): await pg.wait_for_timeout(2500); await warm(pg, 2500); await hold(pg, enc, .4); await scroll(pg, enc, 0, 1500, 2.2)
        await card(cp, enc, "stat", 2.4)
        await pg.evaluate("(()=>{const i=document.getElementById('q');i.value='';i.dispatchEvent(new Event('input',{bubbles:true}))})()"); await pg.wait_for_timeout(800)
        await go(pg, "map"); await pg.wait_for_timeout(6000)
        if await pg.query_selector(".leaflet-container"):
            await hold(pg, enc, .6)
            bb = await (await pg.query_selector(".leaflet-container")).bounding_box(); cx, cy = bb["x"]+bb["width"]*.48, bb["y"]+bb["height"]*.42
            for f in range(105):
                if f in (10, 40, 70): await pg.mouse.move(cx, cy); await pg.mouse.wheel(0, -240)
                await shot(pg, enc)
        await card(cp, enc, "end", 2.8); enc.close()
        await b.close()
asyncio.run(main())
