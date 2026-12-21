# VIT Chennai — campus model

An interactive 3D model of the VIT Chennai campus, built from OpenStreetMap footprints.

- **Live:** https://vitmap.flcrom.dev
- Every building is a real OSM footprint, projected to local metres (equirectangular about 12.8430 N, 80.1557 E). Nothing is spaced, sized or placed by hand.
- Heights come from OSM's `height` tag or OSM's floor count × 3.2 m. Buildings with neither are drawn at one storey and marked as such in the interface, never guessed.
- Shadow direction is the real solar position for 12.8429 N, 80.1554 E in IST, recomputed as the day moves.

## What the data does and does not cover

32 building footprints (26 named), 126 road segments, 3 water bodies, 9 sports grounds, 5 gates.

Not on the map, because not in OpenStreetMap: **Alpha Block** and **Academic Block 5** (both named on VIT's own infrastructure pages), and 6 footprints that are unnamed in OSM. OSM's campus polygon is a rough outline that does not follow the real boundary, so it is not drawn.

## Build

Static site, no build step. `index.html`, `styles.css`, `src/app.js`, `data/campus.json`, vendored three.js r170.

```
python3 -m http.server 8000     # then open http://localhost:8000
```

`tools/build-data.py` regenerates `data/campus.json` from `tools/osm.xml`:

```
python3 tools/build-data.py tools/osm.xml data/campus.json
```

## Data

© OpenStreetMap contributors, ODbL 1.0. Extracted 2026-12-21 via the OSM API 0.6 map call for bbox 80.1500,12.8380,80.1625,12.8480.

three.js r170, MIT. Inter and IBM Plex Mono, SIL OFL.
