// The field behind the app must not move. In a headless browser, at 390 with a finger and at 1440 with a wheel: Home
// scrolls, the rewards are swiped, the tab changes, and the field is compared each time, by its place and by its pixels.
// The slices laid over it must line up with it.
//   CHROMIUM_PATH=/path/to/chrome BASE_URL=http://localhost:3000 node scripts/audit-field.mjs
import { chromium } from "playwright-core";

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const ruler = await browser.newPage();
let faults = 0;

for (const width of [390, 1440]) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: width < 1100, reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto(`${BASE_URL}/demo?feed=frozen`, { waitUntil: "networkidle" });
  await page.locator("#main").waitFor();
  await page.waitForTimeout(600);
  const touch = await context.newCDPSession(page);
  const image = "img[src*='bg-home-top']";

  const place = () =>
    page.evaluate((selector) => {
      const box = (element) => Object.values(element.getBoundingClientRect().toJSON()).slice(0, 4).map((value) => Math.round(value * 10) / 10);
      const all = [...document.querySelectorAll(selector)];
      const slices = all.filter((element) => element.closest("[data-field-slice]"));
      const field = all.find((element) => !slices.includes(element));
      return { field: box(field), slices: slices.map(box) };
    }, image);
  /** The app without its content: the field alone, as it is painted. */
  const painted = async () => {
    const style = await page.addStyleTag({ content: "#main, nav, header, footer, [data-title-band], .demo-panel { visibility: hidden !important; }" });
    const picture = await page.screenshot();
    await style.evaluate((element) => element.remove());
    return picture.toString("base64");
  };
  /** The most a channel of a pixel differs by, of 255. One step is the rounding of the compositor. */
  const difference = (one, other) =>
    ruler.evaluate(
      async (pictures) => {
        const [a, b] = await Promise.all(
          pictures.map(async (picture) => {
            const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${picture}`)).blob());
            const canvas = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d");
            canvas.drawImage(bitmap, 0, 0);
            return canvas.getImageData(0, 0, bitmap.width, bitmap.height).data;
          }),
        );
        return a.reduce((most, value, index) => Math.max(most, Math.abs(value - b[index])), 0);
      },
      [one, other],
    );

  const first = { ...(await place()), picture: await painted() };
  const check = async (step) => {
    await page.waitForTimeout(300);
    const now = await place();
    const moved = now.field.join() !== first.field.join();
    const change = await difference(first.picture, await painted());
    const repainted = change > 2;
    const apart = now.slices.filter((slice) => slice.some((value, index) => Math.abs(value - now.field[index]) > 1)).length;
    faults += Number(moved) + Number(repainted) + apart;
    console.log(`${String(width).padEnd(5)} ${step.padEnd(28)} place: ${moved ? `MOVED to ${now.field}` : "same"}, pixels: ${repainted ? `CHANGED by ${change}` : "same"}, slices apart: ${apart} of ${now.slices.length}`);
  };
  const drag = async (from, to) => {
    const steps = 12;
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [from] });
    for (let step = 1; step <= steps; step += 1) {
      const point = { x: from.x + ((to.x - from.x) * step) / steps, y: from.y + ((to.y - from.y) * step) / steps };
      await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point] });
      if (step === steps / 2) await check("  with the finger down");
    }
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(600);
  };

  await check("at rest");
  const rail = await page.getByRole("group", { name: "Rewards" }).boundingBox();
  const middle = { x: rail.x + rail.width / 2, y: rail.y + rail.height / 2 };
  const railAt = () => page.getByRole("group", { name: "Rewards" }).evaluate((element) => element.scrollLeft);
  if (width < 1100) await drag({ x: 330, y: middle.y }, { x: 60, y: middle.y });
  else {
    await page.mouse.move(middle.x, middle.y);
    await page.mouse.wheel(260, 0);
    await page.waitForTimeout(500);
  }
  if ((await railAt()) === 0) throw new Error("The rewards did not move: nothing was checked");
  await check("the rewards, sideways");
  if (width < 1100) await drag({ x: 200, y: 640 }, { x: 200, y: 140 });
  else {
    await page.mouse.wheel(0, 500);
    await page.waitForTimeout(500);
  }
  await check("Home, down");
  for (const tab of ["Markets", "Positions", "Wallet", "Home"]) {
    await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: tab, exact: true }).click();
    await check(`the ${tab} tab`);
  }
  await context.close();
}

await browser.close();
console.log(faults === 0 ? "The field stands still." : `Faults: ${faults}`);
process.exitCode = faults === 0 ? 0 : 1;
