import assert from "node:assert/strict";
import test from "node:test";
import { attitudeFrom, shouldExitChildFullscreen } from "../../src/lib/useOrientation";

const tilt = (gamma: number, beta: number) => ({ gamma, beta });

test("reads a device held upright as portrait", () => {
  assert.equal(attitudeFrom(tilt(0, 80), "landscape"), "portrait");
  assert.equal(attitudeFrom(tilt(10, 70), "landscape"), "portrait");
});

test("reads a device turned on its side as landscape", () => {
  assert.equal(attitudeFrom(tilt(80, 0), "portrait"), "landscape");
  assert.equal(attitudeFrom(tilt(-75, 10), "portrait"), "landscape");
});

test("stays undecided while the device lies flat", () => {
  // Face-up on a table: neither axis is tilted enough to mean anything. Guessing here would pop
  // the rotate offer up on a table, which is exactly the nagging we want to avoid.
  assert.equal(attitudeFrom(tilt(0, 0), "portrait"), null);
  assert.equal(attitudeFrom(tilt(15, 20), "portrait"), null);
});

test("holds landscape through a partial tilt instead of flickering", () => {
  // Hysteresis: once in landscape, a mid-range tilt keeps it rather than dropping to portrait
  // the instant the angle dips below the entry threshold.
  assert.equal(attitudeFrom(tilt(45, 20), "landscape"), "landscape");
  assert.equal(attitudeFrom(tilt(45, 20), "portrait"), null);
});

test("treats missing sensor values as undecided", () => {
  assert.equal(attitudeFrom({ gamma: null, beta: null }, "portrait"), null);
});

test("only exits fullscreen entered by the child landscape gate", () => {
  const root = {};
  assert.equal(shouldExitChildFullscreen(true, root, root), true);
  assert.equal(shouldExitChildFullscreen(false, root, root), false);
  assert.equal(shouldExitChildFullscreen(true, {}, root), false);
});
