// Copies the shared test vectors and the venue fixtures into the repository so the tests run on their own.
// The shared folder sits next to the native project; pass the vectors file's path when it lives elsewhere.
import { copyFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = fileURLToPath(new URL("..", import.meta.url));
const source = resolve(process.argv[2] ?? resolve(root, "../shared/test-vectors.json"));
const target = resolve(root, "src/core/vectors/test-vectors.json");

if (!existsSync(source)) {
  console.error(`Shared vectors not found at ${source}`);
  process.exit(1);
}
copyFileSync(source, target);
console.log(`Copied ${source} to ${target}`);

const fixtures = resolve(dirname(source), "fixtures/hyperliquid");
const fixturesTarget = resolve(root, "src/core/live/fixtures");
if (existsSync(fixtures)) {
  mkdirSync(fixturesTarget, { recursive: true });
  const files = readdirSync(fixtures).filter((name) => name.endsWith(".json"));
  for (const name of files) copyFileSync(resolve(fixtures, name), resolve(fixturesTarget, name));
  console.log(`Copied ${files.length} venue fixtures to ${fixturesTarget}`);
}
