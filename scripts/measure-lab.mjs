// Measures the glass lab in a headless browser: frame times per renderer, screenshots
// at 390 and 1440, console errors, and the embed contract (frame-ancestors and the
// resize message). Start the app first (`npm run build && npm start`), then run:
//   CHROMIUM_PATH=/path/to/chrome BASE_URL=http://localhost:3000 npm run measure:lab
// Headless browsers usually draw WebGL in software, so frame times measured this way
// describe the method, not a phone. The report says which GPU string was seen.
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
const SECONDS = Number(process.env.SECONDS ?? 6);
const OUT = fileURLToPath(new URL("../docs/lab/", import.meta.url));
const RENDERERS = ["lens", "displacement", "frost", "solid"];
const FAKE_DEMO = "https://perpetuals-demo.test";

mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
});

const report = { measuredAt: new Date().toISOString(), baseUrl: BASE_URL, seconds: SECONDS, runs: [], embed: {}, errors: [] };

async function measure(renderer, specimen, viewport, extra = "", label = "") {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  const errors = [];
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.goto(`${BASE_URL}/lab/glass?renderer=${renderer}&specimen=${specimen}${extra}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(SECONDS * 1000);
  const readout = await page.locator('[data-testid="readout"]').evaluate((element) => ({ ...element.dataset }));
  const name = `${renderer}-${specimen}-${viewport.width}${label ? `-${label}` : ""}`;
  await page.locator("figure").first().screenshot({ path: `${OUT}${name}.png` });
  if (renderer === "lens" && specimen === "controls" && extra === "") {
    await page.screenshot({ path: `${OUT}page-${renderer}-${viewport.width}.png`, fullPage: true });
  }
  await page.close();
  return { renderer, specimen, viewport: viewport.width, variation: label || "default", readout, errors };
}

for (const renderer of RENDERERS) {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    report.runs.push(await measure(renderer, "controls", viewport));
  }
  report.runs.push(await measure(renderer, "sheet", { width: 1440, height: 900 }));
  report.runs.push(await measure(renderer, "controls", { width: 1440, height: 900 }, "&stress=1", "stress"));
  report.runs.push(await measure(renderer, "controls", { width: 1440, height: 900 }, "&merge=1&variant=clear", "merged-clear"));
}

// Embed contract: an allowed parent receives resize messages; another origin is refused by frame-ancestors.
async function embedCheck(parentOrigin) {
  const context = await browser.newContext();
  await context.route(`${FAKE_DEMO}/**`, async (route) => {
    const url = route.request().url().replace(FAKE_DEMO, BASE_URL);
    const response = await route.fetch({ url });
    await route.fulfill({ response });
  });
  // Nothing leaves the machine: every request to the fake parent origin is answered here.
  await context.route(`${parentOrigin}/**`, (route) =>
    route.request().url().endsWith("/embed-test") ? route.fallback() : route.fulfill({ status: 404, body: "" }),
  );
  await context.route(`${parentOrigin}/embed-test`, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><title>Embed test</title>
        <iframe id="demo" src="${FAKE_DEMO}/lab/glass?embed=1&controls=0" style="width:100%;height:300px;border:0" title="Glass study"></iframe>
        <script>
          window.messages = [];
          addEventListener("message", (event) => {
            if (event.origin !== "${FAKE_DEMO}") return;
            window.messages.push(event.data);
            if (event.data && event.data.type === "pf:height") document.getElementById("demo").style.height = event.data.height + "px";
          });
        </script>`,
    }),
  );
  const page = await context.newPage();
  await page.goto(`${parentOrigin}/embed-test`);
  await page.waitForTimeout(4000);
  // Parent to child: switch the material to solid, as the case page does for Reduce Transparency.
  await page.evaluate((target) => document.getElementById("demo").contentWindow.postMessage({ type: "pf:glass", value: "solid" }, target), FAKE_DEMO);
  await page.waitForTimeout(1000);
  const messages = await page.evaluate(() => window.messages);
  const frame = page.frames().find((item) => item.url().startsWith(FAKE_DEMO));
  let framed = false;
  try {
    framed = frame ? (await frame.locator("figure").count()) > 0 : false;
  } catch {
    framed = false;
  }
  const height = await page.locator("#demo").evaluate((element) => element.getBoundingClientRect().height);
  await context.close();
  return { parentOrigin, framed, messages, frameHeight: height };
}

report.embed.allowed = await embedCheck("https://abrahamux.com");
report.embed.refused = await embedCheck("https://unrelated.example");

const headers = await fetch(`${BASE_URL}/lab/glass`).then((response) => Object.fromEntries(response.headers));
report.embed.contentSecurityPolicy = headers["content-security-policy"];
report.embed.xFrameOptions = headers["x-frame-options"] ?? null;

await browser.close();
writeFileSync(`${OUT}measurements.json`, JSON.stringify(report, null, 2) + "\n");

for (const run of report.runs) {
  const r = run.readout;
  console.log(
    `${run.renderer.padEnd(13)} ${run.specimen.padEnd(9)} ${String(run.viewport).padEnd(5)} ${run.variation.padEnd(13)}` +
      `p50 ${r.p50} ms  p95 ${r.p95} ms  work ${r.work} ms  samples ${r.samples}  shown ${r.renderer}  errors ${run.errors.length}`,
  );
}
console.log("GPU:", report.runs[0]?.readout.gpu);
console.log("Embed allowed:", JSON.stringify(report.embed.allowed));
console.log("Embed refused:", JSON.stringify(report.embed.refused));
console.log("CSP:", report.embed.contentSecurityPolicy);
