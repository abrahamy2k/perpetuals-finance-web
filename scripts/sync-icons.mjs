// Copies the shared coin icons, their licence and their sources into public/coins so the demo serves them.
// The shared folder sits next to the native project; pass its path when it lives elsewhere.
import { copyFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const root = fileURLToPath(new URL("..", import.meta.url));
const source = resolve(process.argv[2] ?? resolve(root, "../shared/icons"));
const target = resolve(root, "public/coins");

if (!existsSync(resolve(source, "LICENSE"))) {
  console.error(`Shared icons or their LICENSE not found at ${source}`);
  process.exit(1);
}
mkdirSync(target, { recursive: true });
const files = readdirSync(source).filter((name) => name.endsWith(".svg") || name === "LICENSE" || name === "SOURCES.md");
for (const name of files) copyFileSync(resolve(source, name), resolve(target, name));
console.log(`Copied ${files.length} files from ${source} to ${target}`);
