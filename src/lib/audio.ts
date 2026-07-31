"use client";

/**
 * Self-contained audio utilities (no external libs / CDN). Uses the Web Audio API to decode
 * recorded/imported audio, extract waveform peaks for the trim UI, and cut + re-encode a trimmed
 * segment to a real WAV Blob that can be uploaded as the reading's audio.
 */

let sharedCtx: AudioContext | null = null;

function getCtx(): AudioContext {
  if (!sharedCtx) {
    const Ctor =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    sharedCtx = new Ctor();
  }
  return sharedCtx;
}

export async function decodeAudio(data: ArrayBuffer): Promise<AudioBuffer> {
  const ctx = getCtx();
  // decodeAudioData detaches the buffer; pass a copy so the caller's ArrayBuffer stays usable.
  return ctx.decodeAudioData(data.slice(0));
}

export type AudioEnhancementOptions = {
  autoNormalize: boolean;
  noiseReduction: boolean;
  manualGainDb: number;
};

export type AudioAnalysis = {
  peakDb: number;
  rmsDb: number;
  noiseFloorDb: number;
  suggestedGainDb: number;
};

const db = (value: number) => 20 * Math.log10(Math.max(value, 0.0000316));
const gainForDb = (value: number) => 10 ** (value / 20);
const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

/**
 * Lightweight speech-oriented level analysis. The quietest fifth of 20 ms blocks estimates the
 * background floor without requiring a heavyweight server transcoder or FFT dependency.
 */
export function analyzePcm(samples: Float32Array, sampleRate: number): AudioAnalysis {
  if (samples.length === 0) {
    return { peakDb: -90, rmsDb: -90, noiseFloorDb: -90, suggestedGainDb: 0 };
  }

  let peak = 0;
  let sumSquares = 0;
  const blockLength = Math.max(1, Math.round(sampleRate * 0.02));
  const blockRms: number[] = [];
  for (let start = 0; start < samples.length; start += blockLength) {
    let blockSquares = 0;
    const end = Math.min(samples.length, start + blockLength);
    for (let index = start; index < end; index++) {
      const value = samples[index] ?? 0;
      const absolute = Math.abs(value);
      peak = Math.max(peak, absolute);
      sumSquares += value * value;
      blockSquares += value * value;
    }
    blockRms.push(Math.sqrt(blockSquares / Math.max(1, end - start)));
  }

  blockRms.sort((a, b) => a - b);
  const noiseIndex = Math.min(blockRms.length - 1, Math.floor(blockRms.length * 0.2));
  const noiseFloor = blockRms[noiseIndex] ?? 0;
  const rms = Math.sqrt(sumSquares / samples.length);
  const targetRmsDb = -18;
  const rmsGain = targetRmsDb - db(rms);
  const peakGain = -1 - db(peak);
  const suggestedGainDb = clamp(Math.min(rmsGain, peakGain), -9, 18);

  return {
    peakDb: Number(db(peak).toFixed(1)),
    rmsDb: Number(db(rms).toFixed(1)),
    noiseFloorDb: Number(db(noiseFloor).toFixed(1)),
    suggestedGainDb: Number(suggestedGainDb.toFixed(1)),
  };
}

/**
 * Enhance speech PCM in a deterministic, browser-safe pass:
 * - remove DC and low-frequency rumble with an 80 Hz one-pole high-pass;
 * - gently expand low-level regions estimated to contain only background noise;
 * - normalize quiet speech, apply the manual trim, then peak-limit the result.
 *
 * This modifies the samples that are encoded into the uploaded WAV; it is not playback volume.
 */
export function enhancePcm(
  samples: Float32Array,
  sampleRate: number,
  options: AudioEnhancementOptions,
  sharedAnalysis = analyzePcm(samples, sampleRate),
): { samples: Float32Array; appliedGainDb: number } {
  const output = new Float32Array(samples.length);
  if (samples.length === 0) return { samples: output, appliedGainDb: 0 };

  let mean = 0;
  for (const sample of samples) mean += sample;
  mean /= samples.length;

  const highPassRc = 1 / (2 * Math.PI * 80);
  const dt = 1 / sampleRate;
  const highPassAlpha = highPassRc / (highPassRc + dt);
  const noiseLinear = gainForDb(sharedAnalysis.noiseFloorDb);
  const gateStart = Math.max(0.0015, noiseLinear * 1.35);
  const gateEnd = Math.max(gateStart * 1.8, noiseLinear * 3.2);
  const hasDistinctNoiseFloor =
    sharedAnalysis.noiseFloorDb <= sharedAnalysis.rmsDb - 6;
  const envelopeAlpha = Math.exp(-1 / Math.max(1, sampleRate * 0.015));

  let previousInput = samples[0] - mean;
  let previousOutput = 0;
  let envelope = 0;
  for (let index = 0; index < samples.length; index++) {
    const centered = (samples[index] ?? 0) - mean;
    const filtered = options.noiseReduction
      ? highPassAlpha * (previousOutput + centered - previousInput)
      : centered;
    previousInput = centered;
    previousOutput = filtered;
    envelope = envelopeAlpha * envelope + (1 - envelopeAlpha) * Math.abs(filtered);

    let gate = 1;
    if (options.noiseReduction && hasDistinctNoiseFloor && envelope < gateEnd) {
      const position = clamp((envelope - gateStart) / Math.max(0.000001, gateEnd - gateStart), 0, 1);
      const smooth = position * position * (3 - 2 * position);
      gate = 0.18 + smooth * 0.82;
    }
    output[index] = filtered * gate;
  }

  const automaticGainDb = options.autoNormalize ? sharedAnalysis.suggestedGainDb : 0;
  const appliedGainDb = clamp(automaticGainDb + options.manualGainDb, -12, 24);
  const linearGain = gainForDb(appliedGainDb);
  for (let index = 0; index < output.length; index++) {
    const amplified = output[index] * linearGain;
    const absolute = Math.abs(amplified);
    // Gentle 4:1 compression above -1.7 dBFS avoids hard clipping after a manual boost.
    const limited =
      absolute <= 0.82
        ? amplified
        : Math.sign(amplified) * Math.min(0.98, 0.82 + (absolute - 0.82) / 4);
    output[index] = limited;
  }

  return { samples: output, appliedGainDb: Number(appliedGainDb.toFixed(1)) };
}

/** Trim, enhance, and encode the exact PCM that will be persisted as the reading file. */
export function enhancedTrimToWav(
  buffer: AudioBuffer,
  startSec: number,
  endSec: number,
  options: AudioEnhancementOptions,
): { blob: Blob; analysis: AudioAnalysis; appliedGainDb: number } {
  const sampleRate = buffer.sampleRate;
  const startFrame = Math.max(0, Math.floor(startSec * sampleRate));
  const endFrame = Math.min(buffer.length, Math.floor(endSec * sampleRate));
  const frameCount = Math.max(0, endFrame - startFrame);
  const reference = buffer.getChannelData(0).subarray(startFrame, endFrame);
  const analysis = analyzePcm(reference, sampleRate);

  /*
   * One person reading aloud carries no stereo information worth keeping, so channels are averaged
   * into mono. That halves an already-uncompressed upload — the file has to travel over a phone
   * connection and fit under the request-size cap, and a stereo copy doubles it for nothing.
   */
  let mono: Float32Array;
  if (buffer.numberOfChannels === 1) {
    mono = buffer.getChannelData(0).subarray(startFrame, endFrame);
  } else {
    mono = new Float32Array(frameCount);
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
      const source = buffer.getChannelData(channel);
      for (let index = 0; index < frameCount; index++) {
        mono[index] += source[startFrame + index] ?? 0;
      }
    }
    for (let index = 0; index < frameCount; index++) {
      mono[index] /= buffer.numberOfChannels;
    }
  }

  const enhanced = enhancePcm(mono, sampleRate, options, analysis);

  return {
    blob: encodeWav([enhanced.samples], sampleRate, frameCount),
    analysis,
    appliedGainDb: enhanced.appliedGainDb,
  };
}

/** Downsample an AudioBuffer to `bucketCount` normalized peaks (0..1) for waveform rendering. */
export function extractPeaks(buffer: AudioBuffer, bucketCount = 160): number[] {
  const channel = buffer.getChannelData(0);
  const blockSize = Math.floor(channel.length / bucketCount) || 1;
  const peaks: number[] = [];
  let max = 0.0001;
  for (let i = 0; i < bucketCount; i++) {
    const start = i * blockSize;
    let peak = 0;
    for (let j = 0; j < blockSize; j++) {
      const v = Math.abs(channel[start + j] || 0);
      if (v > peak) peak = v;
    }
    peaks.push(peak);
    if (peak > max) max = peak;
  }
  return peaks.map((p) => p / max);
}

/** Cut [startSec, endSec) out of an AudioBuffer and encode it as a 16-bit PCM WAV Blob. */
export function trimToWav(buffer: AudioBuffer, startSec: number, endSec: number): Blob {
  const sampleRate = buffer.sampleRate;
  const channels = buffer.numberOfChannels;
  const startFrame = Math.max(0, Math.floor(startSec * sampleRate));
  const endFrame = Math.min(buffer.length, Math.floor(endSec * sampleRate));
  const frameCount = Math.max(0, endFrame - startFrame);

  const channelData: Float32Array[] = [];
  for (let c = 0; c < channels; c++) {
    channelData.push(buffer.getChannelData(c).subarray(startFrame, endFrame));
  }
  return encodeWav(channelData, sampleRate, frameCount);
}

function encodeWav(channelData: Float32Array[], sampleRate: number, frameCount: number): Blob {
  const channels = channelData.length;
  const bytesPerSample = 2;
  const blockAlign = channels * bytesPerSample;
  const dataSize = frameCount * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeString(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 8 * bytesPerSample, true);
  writeString(36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < frameCount; i++) {
    for (let c = 0; c < channels; c++) {
      let sample = channelData[c][i] || 0;
      sample = Math.max(-1, Math.min(1, sample));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([view], { type: "audio/wav" });
}

/** Pick a supported MediaRecorder mime type, preferring compact formats. */
export function pickRecorderMime(): string {
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"];
  for (const type of candidates) {
    if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(type)) return type;
  }
  return "";
}
