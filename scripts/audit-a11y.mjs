// Runs axe-core on every route at 390 and 1440, in a headless browser.
//   CHROMIUM_PATH=/path/to/chrome BASE_URL=http://localhost:3000 node scripts/audit-a11y.mjs
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";

const require = createRequire(import.meta.url);
const axeSource = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
const ROUTES = ["/", "/demo", "/lab/leverage", "/lab/leverage?market=BTC", "/lab/glass", "/lab/glass?renderer=solid&specimen=sheet", "/lab/glass?embed=1", "/missing-page"];

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
let total = 0;
for (const width of [390, 1440]) {
  for (const route of ROUTES) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.goto(`${BASE_URL}${route}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(800);
    await page.addScriptTag({ content: axeSource });
    const result = await page.evaluate(async () =>
      axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] } }),
    );
    total += result.violations.length;
    const summary = result.violations.map((v) => `${v.id} (${v.nodes.length})`).join(", ") || "none";
    console.log(`${String(width).padEnd(5)} ${route.padEnd(42)} violations: ${summary}`);
    await page.close();
  }
}
await browser.close();
console.log(`Total violations: ${total}`);
process.exitCode = total === 0 ? 0 : 1;
