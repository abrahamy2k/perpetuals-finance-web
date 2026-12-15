# Perpetuals Finance on the web

Perpetuals Finance is an iOS app for trading perpetual futures, built natively in SwiftUI with Apple's Liquid Glass. A native app has no public link, so this repository recreates it in the browser for anyone who wants to try it without an iPhone, and so it can be embedded in the case study on abrahamux.com.

It is a web recreation, not the app. On iPhone the material is the system's own Liquid Glass; here it is rebuilt with WebGL, SVG filters and CSS, measured, and stepped down where a browser cannot draw it. Where the web cannot match the native material, this README says so.

All prices, balances and results are demo data.

## Status

| Part | State |
| --- | --- |
| Stack: Next.js 16, React 19, TypeScript strict, Tailwind 4, ESLint, Vitest | In place |
| Design tokens from the Figma variables, self hosted Archivo with both axes | In place |
| Trading core, ported from the Swift core and tested against shared vectors | In place |
| Liquid Glass material study at `/lab/glass` | In place |
| Embedding in Webflow: `frame-ancestors`, height messages, embed mode | In place |
| Product screens | Waiting for the design review to pass. Nothing here pre-empts screen design |

## Run, test, deploy

Requires Node 22 (see `.nvmrc`).

```bash
npm ci
npm run dev          # http://localhost:3000
npm run lint         # ESLint, zero warnings allowed
npm run typecheck    # tsc --noEmit, strict
npm test             # Vitest: shared vectors, core, glass, tokens, embed policy
npm run build        # production build
npm run check        # all of the above in order
```

Deploy: import the repository in Vercel with the default Next.js settings. No environment variables are needed. CI on GitHub Actions runs lint, typecheck, tests, build and `npm audit --audit-level=high` on every push.

Measurement and accessibility scripts run against a started app and a local Chromium:

```bash
npm run build && npm start
CHROMIUM_PATH=/path/to/chrome BASE_URL=http://localhost:3000 npm run measure:lab
CHROMIUM_PATH=/path/to/chrome BASE_URL=http://localhost:3000 node scripts/audit-a11y.mjs
```

`measure:lab` writes screenshots and `measurements.json` to `docs/lab/`.

## Shared trading core

`src/core/` is a line by line port of the Swift `TradingCore`: size, quantity, liquidation price, PnL, return on margin, take profit and stop loss prices, buffer left, distance to liquidation, fees, funding, number formatting, the keypad amount input, ticket validation, the order flow state machine and the seeded demo price walk. Money uses decimal arithmetic (decimal.js at 38 significant digits, halves away from zero), never binary floating point.

Risk is read two ways, distance to liquidation and buffer left, and the measure and its thresholds are injected (`RiskPolicy`), because the product decision is still open.

Both cores are driven by the same file of test vectors, `src/core/vectors/test-vectors.json`. Its expected values are computed independently of either core from the formulas and worked examples in the product spec. `npm run vectors:sync` refreshes the copy from the shared file next to the native project, and a test fails if the two differ.

## The Liquid Glass ladder

Each rung is a complete material. A surface that cannot use a rung drops to the next one, and the lab says why.

| Rung | Technique | What it draws | Where it runs |
| --- | --- | --- | --- |
| Lens | WebGL2 shader over a texture of the backdrop | Refraction at the rim from a signed distance field, slight colour split, frost from mipmaps, specular rim lit from the top left, float shadow, adaptive legibility veil, liquid merge between shapes | Any browser with WebGL2 |
| Displacement | SVG `feDisplacementMap` inside `backdrop-filter` | Rim refraction of live content, frost, drawn specular rim, veil | Chromium only |
| Frost | CSS `backdrop-filter: blur() saturate()` | Frost, drawn specular rim, veil. No refraction | Baseline since September 2024 |
| Solid | Opaque `bg/sheet` | No transparency | Everywhere |

Reduce Transparency always gives Solid. It follows `prefers-reduced-transparency` where the browser reports it (Chromium 118 and later; Firefox behind a preference; not Safari) and a switch in the lab everywhere else. Reduce Motion follows `prefers-reduced-motion` and the lab switch: the rows stop scrolling and the merge snaps.

Browser support, as retrieved on 15 Dec 2026:

- `backdrop-filter`: Chrome 76, Firefox 103, Safari 18 unprefixed and 9 with `-webkit-` (MDN browser compat data).
- SVG filters through `backdrop-filter: url()`: rendered by Chromium only. WebKit bug 245510 and Mozilla bug 1972363 track the gap; both engines accept the declaration and draw nothing, so feature queries cannot detect it and the lab checks the engine instead.
- WebGL2: not rechecked for this release; treated as available wherever the context can be created, and the lab falls back when it cannot.

Not verified here: Safari and Firefox were not run in this environment, only Chromium. Their rungs follow from the sources above.

### Measured

Headless Chromium 1243 on Linux, software WebGL (llvmpipe), device pixel ratio 1, six seconds per run. Software rendering means these numbers describe relative cost, not a phone.

| Renderer | Bar and button, 1440 | Bar and button, 390 | Sheet edge, 1440 | Main thread work per frame |
| --- | --- | --- | --- | --- |
| Lens | 16.7 ms median, 33.3 ms p95 | 16.7 ms, 16.8 ms | 50.1 ms, 66.7 ms | 1.2 to 2.1 ms |
| Displacement | 16.7 ms, 16.8 ms | 16.7 ms, 16.7 ms | 16.7 ms, 16.7 ms | 0.2 to 0.3 ms |
| Frost | 16.7 ms, 16.7 ms | 16.7 ms, 16.7 ms | 16.7 ms, 16.8 ms | 0.3 ms |
| Solid | 16.7 ms, 16.7 ms | 16.7 ms, 16.7 ms | 16.7 ms, 16.7 ms | 0.3 ms |

Full results and screenshots: `docs/lab/`. The large sheet is the expensive case for the lens on a CPU rasteriser; DOM rungs are composited outside the main thread, so their cost does not show in these timings. On a real device, open `/lab/glass` and read the live readout.

## Embedding

The app may be framed by `abrahamux.com`, `www.abrahamux.com`, `*.webflow.io` and `*.canvas.webflow.com` (`Content-Security-Policy: frame-ancestors`). Add `?embed=1` to hide the site header and footer, and `&controls=0` to hide the lab controls. `glass=regular|clear|solid` and `motion=reduce` set the material and Reduce Motion from the case page.

Inside an allowed frame the demo talks to its parent with versioned messages, and only to that origin:

| Direction | Message |
| --- | --- |
| Demo to page | `{ source: "perpetuals-web", version: 1, type: "pf:ready", renderer, path }` when the material starts or changes rung |
| Demo to page | `{ ..., type: "pf:height", height, path }` when the document height changes |
| Demo to page | `{ ..., type: "pf:error", message, path }` when the lens fails and the demo falls back |
| Page to demo | `{ type: "pf:pause" }`, `{ type: "pf:resume" }`, `{ type: "pf:glass", value: "regular" \| "clear" \| "solid" }` |

The page must check `event.origin`; the demo ignores messages from any origin but its allowed parent. Lab state can also be set by query string: `renderer`, `specimen`, `variant`, `ambient`, `stress`, `merge`, `rt`, `rm`.

## What the web cannot match

- The native material samples everything behind it, live, in the compositor. The lens rung only refracts what it can draw into a texture, which is why the lab draws its backdrop into a canvas. Refracting arbitrary page content needs the SVG rung (Chromium only) or rasterising the DOM.
- Native glass reacts to touch, morphs between controls and adapts its tint with system knowledge of the content. Here the merge is a shader effect and the adaptive veil is measured from the backdrop.
- System settings: there is no web equivalent of Increase Contrast for the material, and Safari does not report Reduce Transparency, so the lab offers a switch.

## Demo data

Prices come from a seeded random walk over ten markets and move every second. They are not real prices, and nothing on this site places orders or holds funds.

## Licences

- Archivo by the Archivo Project Authors, SIL Open Font License 1.1 (`src/fonts/OFL.txt`). The bundled file is a Latin subset of the variable font with both axes kept.
- decimal.js, MIT. Development tools: axe-core (MPL 2.0) and playwright-core (Apache 2.0) for the audit scripts.
