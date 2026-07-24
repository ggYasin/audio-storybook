import assert from "node:assert/strict";
import test from "node:test";
import { formatDuration, formatPageCounter, toEnDigits, toFa } from "../../src/lib/persian";

test("converts ASCII digits to Persian presentation digits", () => {
  assert.equal(toFa("Page 123"), "Page ۱۲۳");
  assert.equal(toFa(405), "۴۰۵");
});

test("accepts Persian and Arabic digits when converting input to ASCII", () => {
  assert.equal(toEnDigits("۱۲۳٤٥"), "12345");
});

test("formats duration with Persian digits", () => {
  assert.equal(formatDuration(0), "۰:۰۰");
  assert.equal(formatDuration(275), "۴:۳۵");
  assert.equal(formatDuration(Number.NaN), "۰:۰۰");
});

test("formats page counters without changing stored numeric values", () => {
  const current = 3;
  const total = 12;
  assert.equal(formatPageCounter(current, total), "۳ / ۱۲");
  assert.equal(current, 3);
  assert.equal(total, 12);
});
