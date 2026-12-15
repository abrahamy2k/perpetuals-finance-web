// Copies the shared test vectors into the repository so the tests run on their own.
// The shared file sits next to the native project; pass its path when it lives elsewhere.
import { copyFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const root = fileURLToPath(new URL("..", import.meta.url));
const source = resolve(process.argv[2] ?? resolve(root, "../shared/test-vectors.json"));
const target = resolve(root, "src/core/vectors/test-vectors.json");

if (!existsSync(source)) {
  console.error(`Shared vectors not found at ${source}`);
  process.exit(1);
}
copyFileSync(source, target);
console.log(`Copied ${source} to ${target}`);
