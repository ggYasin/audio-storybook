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
