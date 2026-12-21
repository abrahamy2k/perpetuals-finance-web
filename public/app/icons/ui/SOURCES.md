# UI icons (dock, Home actions, Wallet, balance eye)

These are Abraham's own icons, taken from his original Home in Figma (file JvOn1cMMcK0boYYS7o1qOx, frame "Coin Detail" 448:1280, page Designs). They are icons from **Tabler Icons** (https://tabler.io/icons), MIT licence, copyright (c) 2020 to present Paweł Kuna. The licence is reproduced in `LICENSE`.

**Format.** Outline, 2 pt stroke on a 24 × 24 grid, round caps and joins, `stroke="currentColor"`, no fill.
- The dock originals were 32 pt frames with a 2.67 pt stroke; they were scaled to 24 with a 2 pt stroke.
- The eye original was 20 pt with a 1.57 pt stroke; it was scaled to the 24 grid with a 2 pt stroke.
- The paths are otherwise unchanged.

| File | Tabler name | Use | Abraham's node | Library component |
|---|---|---|---|---|
| home.svg | home | Dock · Home | 448:1508 | Icon / tabler / home (1711:3017) |
| markets.svg | chart-bar | Dock · Markets | 448:1511 | Icon / tabler / chart-bar (1711:3024) |
| archive/positions.svg | history | Retired from the dock on 21 Dec 2026 (replaced by stack-2.svg) | 448:1513 | Icon / tabler / history (1711:3031) |
| stack-2.svg | stack-2 | Dock · Positions (Abraham's pick, 21 Dec 2026) | not in his file: verbatim from `@tabler/icons` 3.60.0, `icons/outline/stack-2.svg`, tarball SHA-1 `08b184e39c188a2bea18a3417de5e862f279a8f7`, file SHA-256 `729d3e264f4e2e9670cd86f4531141baa78eb94e975198228a8167c8a1eb0572` | Icon / tabler / stack-2 (1743:10260) |
| wallet.svg | wallet | Dock · Wallet | 448:1515 | Icon / tabler / wallet (1711:3038) |
| plus.svg | plus | Dock + (New trade), Home and Wallet "Add funds" | 448:1523 | Icon / tabler / plus (1711:3045) |
| send.svg | send | Home and Wallet "Send" | 448:1319 | Icon / tabler / send (1711:3052) |
| trade.svg | arrows-exchange-2 | Home "Trade" (Abraham's Swap arrows, his pick) | 448:1325 | Icon / tabler / arrows-exchange-2 (1711:3059) |
| eye.svg | eye | Hide balance | 448:1307 | Icon / tabler / eye (1711:3066) |

## Added for Send and Trade (Tabler 3.60.0, outline, unchanged paths)
Not in Abraham's Figma Tabler set; the Send frames use SF style glyphs, which cannot ship on the web, so the Tabler equivalents stand in. Swappable like the rest.

| File | Tabler name | Use | Figma glyph it stands for |
|---|---|---|---|
| x.svg | x | Close a sheet | xmark |
| check.svg | check | Sent | checkmark |
| wifi-off.svg | wifi-off | Not sent | wifi.slash |
| info-circle.svg | info-circle | Rejected, inline notes, Banner Kind=Outcome (verbatim, file SHA-256 `bf4377dff0aaaddf1676a4bb7292f90f1102f19daaca7021331ba6a191317c1c`, copied from the shared set) | info.circle |
| alert-triangle.svg | alert-triangle | Banner Kind=Event, liquidated, in risk/danger (verbatim, file SHA-256 `92a951d8e90c1b1d986449e74a8b2e1c52982dc3dbe09b141ac11990420408f4`, copied from the shared set) | exclamationmark.triangle.fill |
| circle-check.svg | circle-check | Confirmation banner, Banner Kind=Event (take profit, stop loss) (verbatim, file SHA-256 `321fb0a26939c8bb1674e8a62c90d0538db23cbb9c46d4c1cce25e0ea313d5bd`) | checkmark.circle |
| clock.svg | clock | Unknown result | clock |
| backspace.svg | backspace | Keypad delete | delete.left |
| chevron-left.svg | chevron-left | Back (ticket) | chevron.left |
| chevron-down.svg | chevron-down | Leverage row | chevron.down |
| arrows-up-down.svg | arrows-up-down | Size row, switch margin and size | arrow.up.arrow.down |
| search.svg | search | Market picker search | magnifyingglass |

## Use
- **iOS:** add each SVG to the asset catalog as a template image ("Preserve Vector Data" on), then `Image("home")`. Colour comes from `.foregroundStyle`. Each button still needs its `.accessibilityLabel`: "Home", "Markets", "Positions", "Wallet", "New trade", "Add funds", "Send", "Trade", "Hide balance".
- **Web:** inline the SVG; it takes the text colour through `currentColor`.

The show balance state (eye off) has no icon in Abraham's file; it still uses SF `eye.slash`.
