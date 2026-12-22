# STICKFORGE AI v2.6.3 — Test Results

- `npm test`: **53/53 passed** (22.2 seconds, concurrency 3).
- Strict core TypeScript: **PASS** (`npx --no-install tsc -p tsconfig.core-audit.json --pretty false`).
- Source syntax: **PASS** — 78 TS/TSX modules + 1 declaration file, zero syntax diagnostics.
- Local import graph: **PASS** — 136 scanned modules, 189 local imports, zero unresolved local paths.
- Neck-to-head renderer regression: **PASS** — test asserts that a tapered connector is drawn from the computed neck pivot to the head center.
- Canvas smoke render: **PASS** — 960×540 PNG generated with the current renderer; head/neck continuity visually checked.
- FPS Undo/Redo state conversion: **PASS** — 24→30→24 round-trip tested for music, dialogue, Foley and playhead frame addresses.
- ZIP integrity: verified after packaging with `unzip -t`.

## Not verified / blocked

- Full `npm run typecheck`: blocked by absent `node_modules` / missing `next`, `react`, `zod`, `lucide-react`, `@types/node` and related packages. Type diagnostics cascading from missing JSX/module declarations are not treated as a clean full-app typecheck.
- `npm run build`: blocked at `next: not found` after the Node 22 runtime guard passes.
- Chromium and Edge Playwright E2E: not run; browser dependencies are not installed.
- Real 27/30 FPS WebM/MP4 decoded cadence and end-to-end audio/video synchronization: not verified in browser.

Do not interpret the 53 deterministic regression scripts or strict core audit as a substitute for full app build and browser acceptance.
