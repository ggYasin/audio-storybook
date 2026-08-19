import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const patchPath = path.join(projectRoot, "patches", "page-flip@2.0.7.patch");
const entryPath = require.resolve("page-flip");

const [patch, installed] = await Promise.all([
  readFile(patchPath, "utf8"),
  readFile(entryPath, "utf8"),
]);

if (
  installed.includes("requestRender()") &&
  installed.includes("cancelAnimationFrame") &&
  installed.includes("clearEvents()")
) {
  process.stdout.write("page-flip lifecycle patch already installed\n");
  process.exit(0);
}

// The upstream browser bundle is a single deterministic minified line. The checked-in patch also
// carries readable TypeScript hunks for review, while this installer extracts its exact built line
// without depending on a system `patch` binary in the Alpine production image.
const builtLines = patch
  .split(/\r?\n/)
  .filter(
    (line) =>
      line.startsWith("+!function(t,e){") &&
      line.includes("requestRender()") &&
      line.includes("cancelAnimationFrame") &&
      line.includes("clearEvents()"),
  );

if (builtLines.length !== 1) {
  throw new Error("Checked-in page-flip patch does not contain one validated browser bundle");
}
if (
  !installed.includes("requestAnimationFrame(t)};requestAnimationFrame(t)") ||
  installed.includes("cancelAnimationFrame")
) {
  throw new Error("Installed page-flip bundle is not the expected unpatched 2.0.7 build");
}

await writeFile(entryPath, `${builtLines[0].slice(1)}\n`, "utf8");
process.stdout.write("installed idle-safe page-flip 2.0.7 lifecycle patch\n");
