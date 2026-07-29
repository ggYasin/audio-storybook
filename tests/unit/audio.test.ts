import assert from "node:assert/strict";
import test from "node:test";
import { analyzePcm, enhancePcm } from "../../src/lib/audio";

const rms = (samples: Float32Array) =>
  Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length);

test("audio analysis recommends a useful boost for a quiet recording", () => {
  const sampleRate = 8_000;
  const quiet = Float32Array.from(
    { length: sampleRate },
    (_, index) => Math.sin((index / sampleRate) * Math.PI * 2 * 220) * 0.02,
  );
  const analysis = analyzePcm(quiet, sampleRate);

  assert.ok(analysis.rmsDb < -30);
  assert.ok(analysis.suggestedGainDb > 10);
  assert.ok(analysis.suggestedGainDb <= 18);
});

test("automatic enhancement raises quiet PCM and keeps peaks below clipping", () => {
  const sampleRate = 8_000;
  const quiet = Float32Array.from(
    { length: sampleRate },
    (_, index) => Math.sin((index / sampleRate) * Math.PI * 2 * 330) * 0.025,
  );
  const enhanced = enhancePcm(quiet, sampleRate, {
    autoNormalize: true,
    noiseReduction: false,
    manualGainDb: 3,
  });

  assert.ok(rms(enhanced.samples) > rms(quiet) * 4);
  assert.ok(Math.max(...enhanced.samples.map(Math.abs)) <= 0.98);
  assert.ok(enhanced.appliedGainDb > 10);
});

test("manual gain remains available when automatic normalization is disabled", () => {
  const input = Float32Array.from([0.05, -0.05, 0.1, -0.1]);
  const enhanced = enhancePcm(input, 8_000, {
    autoNormalize: false,
    noiseReduction: false,
    manualGainDb: 6,
  });

  assert.equal(enhanced.appliedGainDb, 6);
  assert.ok(Math.abs(enhanced.samples[2]) > Math.abs(input[2]) * 1.8);
});

test("noise reduction does not mistake a steady quiet voice for background", () => {
  const sampleRate = 8_000;
  const steady = Float32Array.from(
    { length: sampleRate },
    (_, index) => Math.sin((index / sampleRate) * Math.PI * 2 * 220) * 0.01,
  );
  const enhanced = enhancePcm(steady, sampleRate, {
    autoNormalize: true,
    noiseReduction: true,
    manualGainDb: 6,
  });

  assert.ok(Math.max(...enhanced.samples.map(Math.abs)) > 0.08);
});
