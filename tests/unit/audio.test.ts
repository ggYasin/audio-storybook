import assert from "node:assert/strict";
import test from "node:test";
import { analyzePcm, enhancePcm, enhancedTrimToWav } from "../../src/lib/audio";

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

/**
 * A stand-in for AudioBuffer: the real one only exists in a browser, but `enhancedTrimToWav` only
 * ever reads these four members.
 */
const fakeBuffer = (channels: Float32Array[], sampleRate = 44100) =>
  ({
    sampleRate,
    length: channels[0].length,
    duration: channels[0].length / sampleRate,
    numberOfChannels: channels.length,
    getChannelData: (index: number) => channels[index],
  }) as unknown as AudioBuffer;

const wavHeader = async (blob: Blob) => {
  const view = new DataView(await blob.arrayBuffer());
  return {
    channels: view.getUint16(22, true),
    sampleRate: view.getUint32(24, true),
    bitsPerSample: view.getUint16(34, true),
    dataBytes: view.getUint32(40, true),
    totalBytes: blob.size,
  };
};

test("encodes a stereo source as mono, halving what has to be uploaded", async () => {
  const frames = 4410;
  const left = new Float32Array(frames).fill(0.4);
  const right = new Float32Array(frames).fill(0.2);

  const stereo = await wavHeader(
    enhancedTrimToWav(fakeBuffer([left, right]), 0, frames / 44100, {
      autoNormalize: false,
      noiseReduction: false,
      manualGainDb: 0,
    }).blob,
  );

  assert.equal(stereo.channels, 1, "a single voice needs one channel");
  assert.equal(stereo.bitsPerSample, 16);
  // One channel of 16-bit frames, plus the 44-byte header.
  assert.equal(stereo.dataBytes, frames * 2);
  assert.equal(stereo.totalBytes, frames * 2 + 44);
});

test("a mono source is left at its existing size", async () => {
  const frames = 4410;
  const mono = new Float32Array(frames).fill(0.3);
  const header = await wavHeader(
    enhancedTrimToWav(fakeBuffer([mono]), 0, frames / 44100, {
      autoNormalize: false,
      noiseReduction: false,
      manualGainDb: 0,
    }).blob,
  );
  assert.equal(header.channels, 1);
  assert.equal(header.dataBytes, frames * 2);
});
