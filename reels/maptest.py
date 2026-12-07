# Checks the newest map: loads this branch's site over the live data, opens the map, and saves screenshots.
import asyncio, os, re
from playwright.async_api import async_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, "out"); os.makedirs(OUT, exist_ok=True)
html = open(os.path.join(HERE, "..", "site", "index.html"), "rb").read()
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for name, vw in (("desk", {"width": 1400, "height": 900}), ("phone", {"width": 432, "height": 768})):
            ctx = await b.new_context(viewport=vw, service_workers="block", device_scale_factor=1)
            await ctx.route(re.compile(r"^https://pinup-wall\.pages\.dev/(\?[^#]*)?(#.*)?$"), lambda r: r.fulfill(body=html, content_type="text/html; charset=utf-8"))
            # one test pin at the map's starting centre, with a cover image, to check the hover thumbnail
            await ctx.route(re.compile(r"/data/map\.json"), lambda r: r.fulfill(body='{"at":1,"k":["s-tub-x"],"w":[[30,10,1869,0,0,0,"Test wall, Berlin",0,"https://upload.wikimedia.org/wikipedia/commons/7/7f/Bastille_plan.jpg"]]}', content_type="application/json"))
            pg = await ctx.new_page(); pg.on("console", lambda m: print("console:", m.text) if m.type == "error" else None)
            await pg.goto("https://pinup-wall.pages.dev/", wait_until="networkidle"); await pg.wait_for_timeout(6000)
            await pg.evaluate("()=>{const b=document.querySelector('[data-xsrc=\"precedents\"]');b&&b.click()}"); await pg.wait_for_timeout(2500)
            await pg.evaluate("()=>{const b=document.querySelector('[data-xsrc=\"map\"]');b&&b.click()}"); await pg.wait_for_timeout(12000)
            el = await pg.query_selector("#pwmap")
            print(name, "info:", await pg.evaluate("()=>(document.getElementById('mapInfo')||{}).textContent"))
            if el:
                await el.scroll_into_view_if_needed(); await pg.wait_for_timeout(800); bb = await el.bounding_box()
                await pg.mouse.move(bb["x"] + bb["width"]/2 - 30, bb["y"] + bb["height"]/2 - 30); await pg.mouse.move(bb["x"] + bb["width"]/2, bb["y"] + bb["height"]/2, steps=5); await pg.wait_for_timeout(3000)
                print(name, "tooltip:", await pg.evaluate("()=>{const t=document.querySelector('.pintip');return t?t.outerHTML.slice(0,200):null}"))
                await el.screenshot(path=f"{OUT}/map-{name}-1.jpg", type="jpeg", quality=80)
                bb = await el.bounding_box(); cx, cy = bb["x"] + bb["width"]/2, bb["y"] + bb["height"]/2
                await pg.mouse.move(cx, cy); await pg.mouse.wheel(0, 2000); await pg.wait_for_timeout(1500)
                await pg.mouse.down(); await pg.mouse.move(cx + 900, cy, steps=10); await pg.mouse.up(); await pg.wait_for_timeout(1500)
                await el.screenshot(path=f"{OUT}/map-{name}-2-dragged.jpg", type="jpeg", quality=80)
            await ctx.close()
        await b.close()
asyncio.run(main())
