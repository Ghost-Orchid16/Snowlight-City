# Snowlight-City

A snowy American city at night, seen like a tilt-shift miniature model, with 8 winter mini-games. It's made for friends and family for Christmas and New Year 2026→2027.

- **The full spec:** [`docs/SPEC.md`](docs/SPEC.md)
- **Progress and decisions:** [`docs/PROGRESS.md`](docs/PROGRESS.md)
- **Rules for development sessions:** [`CLAUDE.md`](CLAUDE.md)
- **Credits and licences:** [`docs/CREDITS.md`](docs/CREDITS.md)

## Run it (Windows, macOS or Linux)

This needs Node.js 20.19 or newer, or 22.12 or newer.

```bash
npm ci
npm run dev
```

Then open http://localhost:5173. Add `?dev` for the dev panel (FPS, draw calls, quality and a fake clock).

**Going round the city:** WASD, arrow keys or dragging to move, the wheel or + and - to zoom, Q and E to turn, Home to go back to the start. On a phone: drag and pinch.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Production build in `dist/`, then a check that no dev-only code shipped |
| `npm run typecheck` | TypeScript check |
| `npm run draft` | Build all models with the Python scripts in `blender/` (needs Python 3.11 or newer; not needed to play) |
| `npm run models` | Optimise those models into `public/models/` |
| `npm run verify-models` | Check that custom attributes, markers and the palette survive Blender → GLB → three.js |
| `npm run check:blender` | Check the Python scripts and run their tests (needs Python 3) |
| `npm run check:city` | Check the map: nothing stands in the way of anything else, and traffic and people get along |
| `npm run shoot` | Screenshots and console check (cloud only; uses the pre-installed Playwright) |

## 3D assets

All models are built by plain Python scripts in `blender/`. The finished ones are in `public/models/`, so nobody needs Python or Blender to run the game. See [`blender/README.md`](blender/README.md) for how it works.

Development happens on the branch `claude/compassionate-sagan-xpx6ti`. `main` is never pushed to directly.
