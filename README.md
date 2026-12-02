# pinup.wall

Architecture pin-ups, plus a precedent library of 1,600+ architects drawn from open archives.
Live at https://pinup-wall.pages.dev

## How precedents get onto the site

A builder runs on GitHub Actions once a day (about an hour, inside the free 2,000 minutes a month) (`.github/workflows/build.yml`):

1. It refreshes the list of architects from Wikidata (architects with 3+ buildings, most documented first).
2. It builds the next batch of architects, never-built first, then the oldest. For each building it
   finds up to 8 freely licensed drawings (plans, sections, elevations, axonometrics, measured drawings)
   on Wikimedia Commons and the Art Institute of Chicago, plus one photograph for context.
3. It publishes `site/data/index.json` and `site/data/a/<architect>.json` and redeploys the site.

Only links and credits are stored. Every image is shown from Wikimedia or the museum's own server,
with its author and licence. Visitors get the prebuilt walls instantly; anything not built yet is
built in their browser with the same engine (`builder/engine.js`).

## Setup

Add a repository secret named `CLOUDFLARE_API_TOKEN`: a Cloudflare API token with
**Account → Cloudflare Pages → Edit** permission. Then run the workflow once from the Actions tab.
