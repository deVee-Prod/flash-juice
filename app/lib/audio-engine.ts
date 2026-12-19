export interface JuiceSettings {
  speed: number; // 0.65 to 1.50
  reverb: number; // 0 to 0.75
  bass: number; // 0 to 100 (maps to 0..+6dB warm low shelf)
}

export interface JuicePreset {
  id: string;
  label: string;
  shortLabel: string;
  speed: number;
  reverb: number;
  bass: number;
}

export const JUICE_PRESETS: JuicePreset[] = [
  { id: 'sped-up', label: 'Sped Up', shortLabel: 'Sped Up', speed: 1.18, reverb: 0, bass: 15 },
  { id: 'nightcore', label: 'Nightcore', shortLabel: 'N-Core', speed: 1.26, reverb: 0.06, bass: 20 },
  { id: 'slowed', label: 'Slowed + Reverb', shortLabel: 'Slowed', speed: 0.84, reverb: 0.45, bass: 25 },
  { id: 'subtle', label: 'Subtle Juice', shortLabel: 'Subtle', speed: 1.08, reverb: 0, bass: 10 },
  { id: 'chopped', label: 'Chopped', shortLabel: 'Chopped', speed: 0.76, reverb: 0.3, bass: 35 },
];

export function speedToSemitones(speed: number): number {
  return 12 * Math.log2(Math.max(0.25, speed));
}

export function extractWaveformPeaks(buffer: AudioBuffer, bars = 96): number[] {
  const ch0 = buffer.getChannelData(0);
  const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : ch0;
  const blockSize = Math.max(1, Math.floor(ch0.length / bars));
  const peaks: number[] = [];
  let maxPeak = 0.001;

  for (let i = 0; i < bars; i++) {
    const start = i * blockSize;
    const end = Math.min(ch0.length, start + blockSize);
    const step = Math.max(1, Math.floor((end - start) / 120));
    let sumSq = 0;
    let count = 0;
    for (let j = start; j < end; j += step) {
      const s = (Math.abs(ch0[j]) + Math.abs(ch1[j])) * 0.5;
      sumSq += s * s;
      count++;
    }
    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    peaks.push(rms);
    if (rms > maxPeak) maxPeak = rms;
  }

  return peaks.map((p) => Math.max(0.08, Math.min(1, p / maxPeak)));
}

/**
 * Generates a smooth, studio-grade stereo convolution reverb impulse response procedurally.
 */
export function createReverbImpulse(
  ctx: BaseAudioContext,
  durationSec = 2.8,
  decay = 2.6
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * durationSec);
  const impulse = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const env = Math.pow(1 - t, decay) * Math.min(1, i / (sampleRate * 0.015));
      const white = Math.random() * 2 - 1;
      // Gentle one-pole lowpass so the tail stays lush & warm, never harsh
      lp = lp * 0.62 + white * 0.38;
      data[i] = lp * env;
    }
  }
  return impulse;
}

export async function renderJuicedWav(
  sourceBuffer: AudioBuffer,
  settings: JuiceSettings
): Promise<Blob> {
  const tailSec = settings.reverb > 0.01 ? 2.4 : 0.15;
  const outputDuration = sourceBuffer.duration / settings.speed + tailSec;
  const sampleRate = sourceBuffer.sampleRate;
  const frameCount = Math.ceil(outputDuration * sampleRate);

  const offline = new OfflineAudioContext(2, frameCount, sampleRate);

  const source = offline.createBufferSource();
  source.buffer = sourceBuffer;
  source.playbackRate.value = settings.speed;

  // Warm low-shelf bass enhancer
  const lowShelf = offline.createBiquadFilter();
  lowShelf.type = 'lowshelf';
  lowShelf.frequency.value = 115;
  lowShelf.gain.value = (settings.bass / 100) * 5.5;

  // Dry / Wet reverb bus
  const dryGain = offline.createGain();
  dryGain.gain.value = 1 - settings.reverb * 0.35;

  const wetGain = offline.createGain();
  wetGain.gain.value = settings.reverb * 0.9;

  const convolver = offline.createConvolver();
  convolver.buffer = createReverbImpulse(offline, 2.8, 2.6);

  const wetFilter = offline.createBiquadFilter();
  wetFilter.type = 'lowpass';
  wetFilter.frequency.value = 5200;

  // Brickwall safety limiter so loud songs never clip
  const limiter = offline.createDynamicsCompressor();
  limiter.threshold.value = -1.2;
  limiter.knee.value = 3;
  limiter.ratio.value = 18;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.08;

  source.connect(lowShelf);
  lowShelf.connect(dryGain);
  dryGain.connect(limiter);

  if (settings.reverb > 0.005) {
    lowShelf.connect(convolver);
    convolver.connect(wetFilter);
    wetFilter.connect(wetGain);
    wetGain.connect(limiter);
  }

  limiter.connect(offline.destination);
  source.start(0);

  const rendered = await offline.startRendering();
  return new Blob([encodeWav16Bit(rendered)], { type: 'audio/wav' });
}

function encodeWav16Bit(buffer: AudioBuffer): ArrayBuffer {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const length = buffer.length;
  const dataBytes = length * numChannels * 2;
  const arr = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(arr);

  let pos = 0;
  const u32 = (v: number) => {
    view.setUint32(pos, v, true);
    pos += 4;
  };
  const u16 = (v: number) => {
    view.setUint16(pos, v, true);
    pos += 2;
  };

  u32(0x46464952); // RIFF
  u32(36 + dataBytes);
  u32(0x45564157); // WAVE
  u32(0x20746d66); // fmt
  u32(16);
  u16(1); // PCM
  u16(numChannels);
  u32(buffer.sampleRate);
  u32(buffer.sampleRate * numChannels * 2);
  u16(numChannels * 2);
  u16(16);
  u32(0x61746164); // data
  u32(dataBytes);

  const chs: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) chs.push(buffer.getChannelData(c));

  for (let i = 0; i < length; i++) {
    for (let c = 0; c < numChannels; c++) {
      const s = Math.max(-1, Math.min(1, chs[c][i]));
      view.setInt16(pos, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      pos += 2;
    }
  }
  return arr;
}

export function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}
