# Perpetuals Finance on the web

Perpetuals Finance is an iOS app for trading perpetual futures, built natively in SwiftUI with Apple's Liquid Glass. A native app has no public link, so this repository recreates it in the browser for anyone who wants to try it without an iPhone, and so it can be embedded in the case study on abrahamux.com.

It is a web recreation, not the app. On iPhone the material is the system's own Liquid Glass; here it is rebuilt with WebGL, SVG filters and CSS, measured, and stepped down where a browser cannot draw it. Where the web cannot match the native material, this README says so.

**Opening the demo at `/demo` connects your browser to Hyperliquid's public prices.** No screen asks first, so this README says it. Prices are live; money, orders and positions are simulated. This project has no link with Hyperliquid.

## Status

| Part | State |
| --- | --- |
| Stack: Next.js 16, React 19, TypeScript strict, Tailwind 4, ESLint, Vitest | In place |
| Design tokens from the Figma variables, self hosted Archivo with both axes | In place |
| Trading core to the product spec (version 2), tested against the vectors shared with the Swift core | In place |
| Liquid Glass material study at `/lab/glass` | In place |
| Embedding in Webflow: `frame-ancestors`, height messages, embed mode | In place |
| Product screens at `/demo`: Home, Markets, market detail, trade ticket with leverage, review and Auto close, Positions with orders and history, position detail with Close and Add margin, Wallet with Add funds and Send, with the loading, empty, delayed, failed and unanswered cases of each | In place |
| Risk alerts outside the app (push notifications) | Not built |

## Run, test, deploy

Requires Node 22 (see `.nvmrc`).

```bash
npm ci
npm run dev          # http://localhost:3000
npm run lint         # ESLint, zero warnings allowed
npm run typecheck    # tsc --noEmit, strict
npm test             # Vitest: 1490 tests on the shared vectors, core, screens, glass, tokens, embed policy, headers and the case ruler
npm run build        # production build
npm run check        # all of the above in order
```

Deploy: import the repository in Vercel with the default Next.js settings. No environment variables are needed. CI on GitHub Actions runs lint, typecheck, tests, build and `npm audit --audit-level=high` on every push.

Measurement and accessibility scripts run against a started app and a local Chromium:

```bash
npm run build && npm start
CHROMIUM_PATH=/path/to/chrome BASE_URL=http://localhost:3000 npm run measure:lab
CHROMIUM_PATH=/path/to/chrome BASE_URL=http://localhost:3000 npm run audit:a11y
CHROMIUM_PATH=/path/to/chrome BASE_URL=http://localhost:3000 npm run audit:field
CHROMIUM_PATH=/path/to/chrome BASE_URL=http://localhost:3000 npm run audit:focus
```

`measure:lab` writes screenshots and `measurements.json` to `docs/lab/`. `audit:field` scrolls Home, swipes the rewards and changes tab, and fails if the field behind the app moves. `audit:focus` walks every screen and sheet with Tab, and fails if the dock, or what stands at the foot, covers what has the focus.

## Where things are

| Folder | What it holds |
| --- | --- |
| `src/core/` | The trading core: account, orders, risk, formatting and the shared vectors. No React |
| `src/components/demo/` | The product screens and sheets at `/demo` |
| `src/components/lab/` | The Liquid Glass and leverage studies at `/lab` |
| `src/glass/` | The four ways to draw the glass, and which one a browser gets |
| `src/embed/` | Who may frame the demo, and the messages it sends them |
| `src/tokens/` | The design tokens, checked against the CSS |
| `public/case/` | The styles, script, font, images and films of the case page on abrahamux.com, which loads them from here. Built files |

## Shared trading core

`src/core/` holds the logic the native app and this demo share: size, quantity, liquidation price from margin and size, PnL, return on margin, take profit and stop loss, distance to liquidation and buffer, fees at each fill, funding, closing part of a position, adding margin, number formatting, the keypad amount input, ticket validation, the order flow state machine and the seeded price walk. Money uses decimal arithmetic (decimal.js at 38 significant digits, halves away from zero), never binary floating point.

The risk state is one rule: the worse of the buffer reading and a distance floor, so a position always carries a warning within 5% of its liquidation price. No state is called safe: with no warning the reading shows the market's move over 24 hours instead, because a distance to liquidation promises nothing. Price driven changes go through a hysteresis band, so a mark wobbling on a threshold does not flicker the state or repeat an alert. Displayed figures round toward danger: the liquidation price toward the mark, distance and buffer down. Price decimals and the K, M, B or T unit are chosen from the value after the rounding used to display it, so 0.99999 reads $1.00, a long liquidation price of 0.99994 reads $1.00, 999.995 reads $1.00K and 999,999 reads $1.00M, and the demo price walk stores each price at the decimals it is shown with. Every formatter takes the region's decimal and grouping marks.

Both cores are driven by one file of test vectors, `src/core/vectors/test-vectors.json` (708 cases, each with a stable id, including the opening account on live prices, a scripted visit on the demo account and every way a reward can and cannot pay). They are generated from the product spec with the same functions as the script that verifies every figure in it, so the spec, the vectors and the cores cannot drift apart without a check failing. The `source` block of the file names the spec, that script and the generator with their SHA-256; they are not published. A test fails if any vector has no test. `npm run vectors:sync` refreshes the copy from the shared file next to the native project, and a test fails if the two differ.

### Prices

`src/core/live/` holds a read only client for Hyperliquid's public market data: one request for the markets, repeated every minute, and one WebSocket with the price of each. No key, and nothing about the visitor is sent beyond the request itself, which shows Hyperliquid the visitor's address as any site sees it. The browser connects as soon as `/demo` is on screen. The other pages of this site contact nobody.

| Source | Who sees it |
| --- | --- |
| Live | Every visitor. Prices, 24 hour change, funding, open interest, volume, maximum leverage and margin tiers are the venue's |
| Saved, `?prices=snapshot` | One real answer of 22 December 2026 (`src/core/live/saved/`), moved by a script. For recordings, and for a visitor who chooses it when live prices do not answer |
| Fixed table, `?prices=table` | An invented table with rules of its own, for tests and review links. The vectors are written on it |

A visit uses one source from start to end.

- **Start.** A visit opens on the splash and goes on to Home by itself: the field comes in, the mark eases in over it, and when the mark has rested and the request and the socket have both answered, the splash leaves while Home's blocks come in one after another. After 2 seconds of waiting it says what it is waiting for. An error, an answer that cannot be read or 6 seconds without both is a failure: the visitor can try again, or open the demo with the saved prices. A reload goes back to live ones.
- **The three open positions** are examples placed around the price of that moment: SOL and ETH with a small gain, DOGE solved backwards from its liquidation price so it opens 4.3% away, in Caution. That holds up to a DOGE price of about $0.99. Nothing is kept: a reload starts again.
- **Delays.** A market with no price for 10 seconds keeps its last one and every write waits. When prices return, the candles of the gap decide whether a position was liquidated meanwhile, before the new price is shown.
- **Rules.** Liquidation follows the venue's isolated rule with its margin tiers, by market, and each fill costs 0.045%.
- **Charts.** Candles of 1 minute for the last hour and of 5 minutes for 24 hours, asked for when a chart opens. The live price moves the last one.
- **Drawing.** Prices are gathered and drawn at most twice a second. Lists change order at most once a minute. The account is valued at each draw, so a price that crosses a liquidation, stop or limit price and comes back inside that half second is not seen; a hidden tab draws less often.

Tests never touch the network: they run on the saved answer, on fixtures from the venue's public docs (`src/core/live/fixtures/`) and on a scripted socket.

### Coin icons

`public/coins/` holds the market icons, verbatim SVGs from `@web3icons/core` 4.0.62 under the MIT licence, with `LICENSE` and `SOURCES.md` (origin and checksum of every file) beside them. `src/core/coinIcons.ts` maps each ticker in the spec to its file; a ticker with no openly licensed icon (PENGU) maps to `null`, is never drawn, and its market shows a neutral monogram token (`coinMark`). `npm run icons:sync` refreshes the copy from the shared folder next to the native project, and a test fails if the two differ.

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

Full results and screenshots: `docs/lab/`, measured on 15 December 2026, before the rows moved to the saved prices of the venue. The large sheet is the expensive case for the lens on a CPU rasteriser; DOM rungs are composited outside the main thread, so their cost does not show in these timings. On a real device, open `/lab/glass` and read the live readout.

## Embedding

The app may be framed by `abrahamux.com`, `www.abrahamux.com`, `*.webflow.io`, and by Webflow's Designer and its preview (`webflow.com`, `*.design.webflow.com`, `*.canvas.webflow.com`) (`Content-Security-Policy: frame-ancestors`). The same header allows connections to this site and to `api.hyperliquid.xyz` only. Add `?embed=1` to hide the site header and footer, and `&controls=0` to hide the lab controls. `glass=regular|clear|solid` and `motion=reduce` set the material and Reduce Motion from the case page.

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

## What is simulated

Money, orders, fills, fees, funding and positions. Nothing on this site places an order or holds funds.

The markets are BTC, ETH, XRP, SOL, LTC, UNI, ADA, TRX, DOGE, PENGU, JUP, DOT, BNB, LINK, ARB, SUSHI, SUI, AVAX, NEAR, RENDER, LDO and TIA. One that the venue stops listing is hidden.

The reward cards on Home are demo money too. Each pays once, when the first position in its market opens: the core credits it after the open and its fee, the card reads Paid, and Wallet lists it as a row of its own.

## Licences

- Archivo by the Archivo Project Authors, SIL Open Font License 1.1 (`src/fonts/OFL.txt`). The bundled file is a Latin subset of the variable font with both axes kept. The case page has its own subset, `public/case/fonts/`, under the same licence.
- Manrope by The Manrope Project Authors, SIL Open Font License 1.1 (`public/case/fonts/OFL-Manrope.txt`). A Latin subset, used by the header of the case page only.
- The coin marks in `public/coins/`: `@web3icons/core`, MIT, with their licence and sources beside them. The retired marks that the sources list in `archive/` are not copied here.
- The interface icons in `public/app/icons/ui/`: [Tabler Icons](https://tabler.io/icons), MIT, with their licence and sources beside them.
- The images `bg-home-top`, `banner-eth`, `reward-xrp`, `reward-jup`, `reward-dot` and the six `splash` files in `public/app/`: not covered by the repository licence. They may not be reused.
- The images and films of the case page in `public/case/media/` and `public/case/img/`: not covered by the repository licence. They may not be reused.
- decimal.js, MIT. Development tools: axe-core (MPL 2.0) and playwright-core (Apache 2.0) for the audit scripts.
