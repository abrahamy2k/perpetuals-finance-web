# Coin icons: sources

Market coin icons for the Swift and TypeScript apps. Every file is a verbatim copy of an SVG from one
openly licensed package; none were drawn, redrawn or recoloured.

## Package

| Field | Value |
|---|---|
| Package | `@web3icons/core` |
| Version | 4.0.62 |
| Tarball | https://registry.npmjs.org/@web3icons/core/-/core-4.0.62.tgz |
| Tarball SHA-1 (npm `dist.shasum`, checked) | `d3f7477475f6dbb952570811261b45a954905c65` |
| Tarball integrity (npm) | `sha512-GjIFXVr941dd6LquI5BK3Sdof3rD1jtdsfCq5e6f4fE54/Qq4wyU2ZieT8VTkpSPGqInoOG6vkqCxUo5KNhFow==` |
| Source repository | https://github.com/0xa3k5/web3icons |
| Release tag | `@web3icons/core@4.0.62`, commit `fa69d7cacf4c819f988523b3190c255c422acbb5` (30 Nov 2026) |
| Licence | MIT, "Copyright (c) 2024 0xa3k5" |
| Retrieved | 16 Dec 2026; again on 22 Dec 2026 for AVAX, LINK and LDO, same SHA-1 and integrity |

**Licence file.** The npm tarball of 4.0.62 ships no licence file; its `package.json` declares `"license": "MIT"`.
`LICENSE` in this folder is a byte for byte copy of `LICENCE` at the root of the repository at the release
tag commit above (SHA-256 `fcbc59252ec73f93cb16242e7a10157747058b70d561a2cec650d8dc60778263`), the file
that governs that release. MIT allows copying, modification and redistribution, including in a public
repository, provided the copyright notice and permission notice travel with the files: keep `LICENSE`
next to the icons wherever they are copied (web `public/coins/`, the iOS asset catalog folder).

**Checked and not used.** `cryptocurrency-icons` 0.18.1 (CC0 1.0, `LICENSE.md` in the tarball) covered
only 14 of the 22 markets listed on 16 Dec 2026 and lacked PENGU, JUP, OM, ARB, POLS, MINA, RARI and HIVE; one set keeps one
drawing style, so it was not mixed in.

## Variant and edits

- Variant: `branded` (transparent background, brand colours, `viewBox="0 0 24 24"` on every file). No
  viewBox normalisation was needed.
- Each file is the SVG string exported by the package's JavaScript module, written out unchanged (the
  package's optimised build of `raw-svgs/` at the same commit). The `class="web3icons"` attribute is
  kept. No trailing newline was added.
- Checked: no `<script>`, no `foreignObject`, no external `href` in any file.
- XRP is drawn in white only (`#fff`): it is made for dark surfaces, like the app. On a light surface
  it needs the package's `background` variant.

## Per file origin

Path is inside the tarball's `package/` folder. SHA-256 is of the SVG file in this folder.

| Ticker | File | Origin in the package | SHA-256 |
|---|---|---|---|
| BTC | `btc.svg` | `dist/svgs/tokens/branded/BTC.svg.js` | `fca712e21fb0a7520c447cb8be2b9d3c9f93913af9535a08637ddb26582fa3fb` |
| ETH | `eth.svg` | `dist/svgs/tokens/branded/ETH.svg.js` | `0f717634cda210dc965a7bca57e593880612d8f48ab88daef69dc8416937162a` |
| XRP | `xrp.svg` | `dist/svgs/tokens/branded/XRP.svg.js` | `4d43019d9b04b0bec29896576701d0ec8d589e1e102ed4b4981e5ed1a6bc0f1f` |
| SOL | `sol.svg` | `dist/svgs/tokens/branded/SOL.svg.js` | `d318e87bda7a1504b42738719e27923eb320a23788db64b0f6444e960224f6e9` |
| LTC | `ltc.svg` | `dist/svgs/tokens/branded/LTC.svg.js` | `bfcaa40907f5d128a6c30ad8afd887dc12a6608b7ff33dd7a21710ea5d0d1285` |
| UNI | `uni.svg` | `dist/svgs/tokens/branded/UNI.svg.js` | `97aad306f276d3acbb3ab08d9f10b417291e6a388114f939f4c377cf4b90b850` |
| ADA | `ada.svg` | `dist/svgs/tokens/branded/ADA.svg.js` | `c7bf422111603d3f86e8419184a306a8bcd936d416f822a1ce4dda2a194f5c74` |
| TRX | `trx.svg` | `dist/svgs/tokens/branded/TRX.svg.js` | `bb1bf4de3c35af145f3bb71b99f80889c21fb66508a850121fab1a3a63c25a5d` |
| DOGE | `doge.svg` | `dist/svgs/tokens/branded/DOGE.svg.js` | `cf1c6fd78b3894e2d2caf5b2a65ba2baaa4e0c4ba80ee56654a1bdba1591cdff` |
| PENGU | none | missing | not in @web3icons/core 4.0.62 nor in cryptocurrency-icons 0.18.1; not drawn |
| JUP | `jup.svg` | `dist/svgs/tokens/branded/JUP.svg.js` | `de5ffd99e1dc240ed401e8a8bbdbfa37dcda640cda3230319d0de05fc28e341d` |
| DOT | `dot.svg` | `dist/svgs/tokens/branded/DOT.svg.js` | `d75ae829c28cd5012dcf9aa0849d7f3b3efe820994256517e7975adc0814030c` |
| BNB | `bnb.svg` | `dist/svgs/tokens/branded/BNB.svg.js` | `d4234666d23d88a2bf98acc83f9f83a3dfa7e9cf15e053f470282795f6eebbda` |
| LINK | `link.svg` | `dist/svgs/tokens/branded/LINK.svg.js` | `4ce53cf47d401f8f2ec108176ecc0f7b8965c105f73c7e990285579028733298` |
| ARB | `arb.svg` | `dist/svgs/networks/branded/arbitrum-one.svg.js` | `8480f7abfc5cbecf40d7239543c6659e884fb598fd34a689c613dd08347465d7` |
| SUSHI | `sushi.svg` | `dist/svgs/tokens/branded/SUSHI.svg.js` | `37a62371348bb3ed9746b45b96c29cfde24cee1cb7c12955af7141901d73b0b4` |
| AVAX | `avax.svg` | `dist/svgs/tokens/branded/AVAX.svg.js` | `934510d01241d60f387f444cf273c3a52ceee3ae75ed104bad9b9ba0a0009e46` |
| RENDER | `rndr.svg` | `dist/svgs/tokens/branded/RNDR.svg.js` | `60871b015ae22c8fe2e8d04e9f05edefb54ddbb37d81b16fe61dd023a971f70c` |
| LDO | `ldo.svg` | `dist/svgs/tokens/branded/LDO.svg.js` | `c57a81742cc3c89ea83cfc2383b1a92f8c54193127929824ca96219263eac22f` |
| SUI | `sui.svg` | `dist/svgs/tokens/branded/SUI.svg.js` | `b6096f9fbb54441a73aecca45cf65d4e70b8f7bd193593fbe9843fba9348c1df` |
| NEAR | `near.svg` | `dist/svgs/tokens/branded/NEAR.svg.js` | `fc4ef9351264e49cc14becdc183953cacf8c742a857688f754e119d9c850ea70` |
| TIA | `tia.svg` | `dist/svgs/tokens/branded/TIA.svg.js` | `32f9f0d589ee3c48e020ff186e8e39b1c217308a8d3bed91ed1c09c3a311cdb5` |
| USDC (collateral, not a market) | `usdc.svg` | `dist/svgs/tokens/branded/USDC.svg.js` | `61d9cb84fc251b20ccc820cf29b9926a400076d8327a03ac654ee476796b068b` |

## Market changes, 20 Dec 2026

Abraham replaced five markets: POLS by DOT (already listed, now a top gainer), MINA by SKY, RARI by RENDER,
FUN by PUMP, and HIVE kept. RENDER uses the package's `RNDR` art, the Render token's earlier ticker.
`pols.svg`, `mina.svg`, `rari.svg` and `fun.svg` are no longer used; they are kept, unchanged, in `archive/` with the same licence.

## Market changes, 20 Dec 2026 (later the same day)

Abraham ruled that a market with no openly licensed coin mark is replaced by another real ticker, never shown
as a letter monogram. SKY and PUMP had no mark and are removed: SUI and NEAR join the top gainers, TIA the top
losers, and DOT returns to its earlier figure. No SKY or PUMP file was ever added, so nothing is archived for them.
`sui.svg`, `near.svg` and `tia.svg` were extracted from the same tarball (SHA-1 checked again, `d3f74774…`) with
the same method; re-extracting `RNDR.svg.js` that way reproduces the `rndr.svg` hash above.

## USDC mark, 21 Dec 2026

USDC is the only collateral, so Wallet and Add funds rows lead with its mark (brief 17 item 19). `usdc.svg` comes from the
same tarball by the same method; rendered on the dark surface it is Circle's USD Coin mark (white dollar sign in rings on blue).

## Market changes, 22 Dec 2026

The venue does not list RAY and HIVE and has delisted OM, so the PM replaced them: AVAX takes RAY's slot, LDO takes HIVE's
and LINK takes OM's. `avax.svg`, `link.svg` and `ldo.svg` come from the same tarball by the same method (SHA-1 and integrity
checked again; re-extracting BTC, DOGE, SUI, NEAR, RNDR, RAY, HIVE and OM that way reproduces their files byte for byte).
`ray.svg`, `hive.svg` and `om.svg` are no longer used; they are kept, unchanged, in `archive/` with the same licence:

| Ticker | File | Origin in the package | SHA-256 |
|---|---|---|---|
| RAY | `archive/ray.svg` | `dist/svgs/tokens/branded/RAY.svg.js` | `30750adca81764c355e1a87c86b78f8fffc0ce1c9772d33779df47290d9ebc77` |
| HIVE | `archive/hive.svg` | `dist/svgs/tokens/branded/HIVE.svg.js` | `23561f38c9b0adf5d1c86be44a94ce1ab3c11c62aeb1061ca5178ab497f7324a` |
| OM | `archive/om.svg` | `dist/svgs/tokens/branded/OM.svg.js` | `0006ba66daef350953f354127949d655a302aa0b8e935820790ccf6f2f943387` |

## Identity checks (rendered and compared by eye)

- **ARB: substituted.** The package's `tokens/branded/ARB` art is not Arbitrum: it shows an "AR BIT"
  wordmark, although its metadata names Arbitrum. `arb.svg` is the package's Arbitrum network mark
  (`networks/branded/arbitrum-one`), the same logo the ARB token uses. Same package, same licence.
- **JUP.** The metadata entry is "Jupiter Project" with old ERC 20 addresses, but the art is Jupiter's
  mark (the gradient rings of the Solana aggregator), which is the JUP-USD market. Kept; recheck if the
  package changes it.
- **PENGU: missing** from every acceptable set checked. Not drawn, not invented.
- **SUI, NEAR, TIA.** Rendered on the app's dark surface and compared by eye: Sui's water drop, NEAR's N mark
  and Celestia's orbit mark, each matching its project's own logo and market.
- **AVAX, LINK, LDO.** Rendered at 32 px on `bg/canvas` (#020F1A) and compared by eye: Avalanche's red A with its small
  triangle, Chainlink's blue hexagon and Lido's two part drop, each matching its project's own logo and market. LINK is the
  darkest of the three, 3.6:1 on the canvas (ADA is 3.9:1); it reads at 32 px.
- All other tickers match their market by name and mark.
