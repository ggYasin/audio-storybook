import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createRequire } from "node:module";
import { enginePageForSpread, spreadForEnginePage } from "../../src/components/BookSpreadView";

const require = createRequire(import.meta.url);

test("RTL engine mapping opens at the final engine pair and moves backwards to advance", () => {
  assert.equal(enginePageForSpread(0, 4), 6);
  assert.equal(enginePageForSpread(1, 4), 4);
  assert.equal(enginePageForSpread(3, 4), 0);
  assert.equal(spreadForEnginePage(6, 4), 0);
  assert.equal(spreadForEnginePage(4, 4), 1);
  assert.equal(spreadForEnginePage(0, 4), 3);
  assert.equal(spreadForEnginePage(Number.NaN, 4), 3);
});

test("pinned page-flip build is lifecycle-patched and has no perpetual frame loop", () => {
  const entry = require.resolve("page-flip");
  const source = readFileSync(entry, "utf8");
  assert.equal((source.match(/requestAnimationFrame/g) ?? []).length, 1);
  assert.equal((source.match(/cancelAnimationFrame/g) ?? []).length, 1);
  assert.match(source, /requestRender\(\)/);
  assert.match(source, /clearEvents\(\)/);
  assert.match(source, /destroy\(\)\{this\.destroyed\|\|/);
});
