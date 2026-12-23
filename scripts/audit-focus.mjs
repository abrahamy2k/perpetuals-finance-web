// What has the keyboard's focus must be seen. In a headless browser every screen and sheet is walked with Tab, down and
// back up, at the size of a phone, on short windows and at 1440, and nothing that stays on the screen (the dock, the
// buttons and the keypad at the foot, the title at the top) may cover what has the focus.
//   CHROMIUM_PATH=/path/to/chrome BASE_URL=http://localhost:3000 node scripts/audit-focus.mjs
import { chromium } from "playwright-core";

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
const SIZES = [[390, 844], [390, 500], [844, 390], [1440, 900], [1440, 600]];
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
let faults = 0;
let stops = 0;

/** What has the focus, and what of it is seen: its box, less what is off the screen or behind something that stays there. */
const focused = () => {
  const element = document.activeElement;
  if (!element || element === document.body) return undefined;
  element.dataset.walked ??= String(Math.random());
  const box = element.getBoundingClientRect();
  const frame = document.querySelector("[data-frame]")?.getBoundingClientRect();
  const top = Math.max(0, frame?.top ?? 0);
  const bottom = Math.min(innerHeight, frame?.bottom ?? innerHeight);
  let from = Math.max(top, box.top);
  let to = Math.min(bottom, box.bottom);
  for (const cover of document.querySelectorAll('[data-field-slice="dock"], [data-field-slice="foot"], [data-title-band="shown"] p, .demo-banner')) {
    const dialog = cover.closest("dialog");
    if (cover.parentElement.contains(element) || dialog !== element.closest("dialog")) continue;
    const over = cover.getBoundingClientRect();
    if (over.height === 0 || over.right < box.left || over.left > box.right) continue;
    // The dock's edge begins as a fade: its first 12 px darken what is under them by a fifth at the most.
    const edge = over.top + (cover.dataset.fieldSlice === "dock" ? 12 : 0);
    if (over.bottom <= from || edge >= to) continue;
    if (over.top < (top + bottom) / 2 && over.bottom < to) from = over.bottom;
    else to = Math.max(from, edge);
  }
  // Taller than the room there is: enough of it is.
  const whole = Math.min(box.height, (bottom - top) / 3);
  return {
    id: element.dataset.walked,
    name: (element.getAttribute("aria-label") || element.innerText || element.tagName).replace(/\s+/g, " ").slice(0, 32),
    hidden: Math.round(whole - Math.max(0, to - from)),
    fixed: [...document.querySelectorAll('[data-field-slice="dock"], [data-field-slice="foot"]')].some(
      (slice) => slice.parentElement.contains(element) && getComputedStyle(slice.parentElement).position === "sticky",
    ),
    scroll: document.querySelector("[data-frame]")?.scrollTop ?? scrollY,
  };
};

for (const [width, height] of SIZES) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: "reduce" });
  const page = await context.newPage();
  const button = (name) => page.getByRole("button", { name, exact: typeof name === "string" }).last();
  const tab = async (name) => {
    await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name, exact: true }).click();
    await page.waitForTimeout(250);
  };
  const walk = async (where) => {
    let seen = 0;
    let bad = 0;
    await page.evaluate(() => document.activeElement?.blur?.());
    for (const key of ["Tab", "Shift+Tab"]) {
      const met = new Set();
      let before;
      for (let press = 0; press < 90; press += 1) {
        await page.keyboard.press(key);
        await page.waitForTimeout(25);
        const now = await page.evaluate(focused);
        if (!now) continue;
        if (met.has(now.id)) break;
        met.add(now.id);
        seen += 1;
        // From one button of the foot to the next, the page stays where it is.
        const jumped = now.fixed && before?.fixed && Math.abs(now.scroll - before.scroll) > 1;
        before = now;
        if (now.hidden > 1 || jumped) {
          bad += 1;
          console.log(`  ${width} x ${height} ${where}, ${key}: "${now.name}" ${jumped ? "moves the page" : `has ${now.hidden} px hidden`}`);
        }
      }
    }
    stops += seen;
    faults += bad;
    console.log(`${`${width} x ${height}`.padEnd(12)} ${where.padEnd(22)} ${String(seen).padStart(3)} stops, ${bad} hidden`);
    if (seen < 3) throw new Error(`${where}: nothing to walk`);
  };

  await page.goto(`${BASE_URL}/demo?feed=frozen`, { waitUntil: "networkidle" });
  await page.locator("#main").waitFor();
  await page.waitForTimeout(500);
  await walk("Home");
  for (const name of ["Markets", "Positions", "Wallet"]) {
    await tab(name);
    await walk(name);
  }
  await button("Send").click();
  await page.waitForTimeout(300);
  await walk("Send");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  await button("Add funds").click();
  await page.waitForTimeout(300);
  await walk("Add funds");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);

  await tab("Positions");
  await button(/^SOL-USD/).click();
  await page.waitForTimeout(300);
  await walk("Position detail");
  for (const [name, title] of [["Add margin", "Add margin"], ["Close", "Close position"], [/^(Set|Edit)$/, "Auto close"]]) {
    await button(name).click();
    await page.waitForTimeout(300);
    await walk(title);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
  }
  await button("Back").click();
  await page.waitForTimeout(300);

  await tab("Markets");
  await button(/^SOL/).click();
  await page.waitForTimeout(300);
  await walk("Market detail");
  await button("Long").click();
  await page.waitForTimeout(300);
  await walk("Ticket");
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.keyboard.type("70");
  await button(/^Leverage/).click();
  await page.waitForTimeout(300);
  await walk("Leverage");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  await button("Review").click();
  await page.waitForTimeout(300);
  await walk("Review");
  await button(/^Open long/).click();
  await page.getByRole("heading", { name: /opened$/ }).waitFor();
  await page.waitForTimeout(600);
  await walk("The result");
  await context.close();
}

await browser.close();
console.log(faults === 0 ? `Nothing with the focus is hidden, in ${stops} stops.` : `Faults: ${faults} of ${stops} stops`);
process.exitCode = faults === 0 ? 0 : 1;
