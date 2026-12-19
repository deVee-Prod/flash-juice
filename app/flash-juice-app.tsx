'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Play,
  Pause,
  Download,
  Loader2,
  Check,
  RefreshCw,
  RotateCcw,
  Volume2,
} from 'lucide-react';
import { UnicornFrame } from './components/UnicornFrame';
import {
  JUICE_PRESETS,
  createReverbImpulse,
  extractWaveformPeaks,
  formatTime,
  renderJuicedWav,
  speedToSemitones,
  type JuicePreset,
} from './lib/audio-engine';

export default function FlashJuiceApp() {
  const [fileName, setFileName] = useState('');
  const [audioBuffer, setAudioBuffer] = useState<AudioBuffer | null>(null);
  const [peaks, setPeaks] = useState<number[]>([]);
  const [isLoadingFile, setIsLoadingFile] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Audio FX params
  const [speed, setSpeed] = useState(1.18);
  const [reverb, setReverb] = useState(0); // 0..0.75
  const [bass, setBass] = useState(15); // 0..100
  const [activePreset, setActivePreset] = useState<string>('sped-up');
  const [isBypassed, setIsBypassed] = useState(false);

  // Playback state
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0); // 0..1 of source duration
  const [isExporting, setIsExporting] = useState(false);
  const [exported, setExported] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const lowShelfRef = useRef<BiquadFilterNode | null>(null);
  const dryGainRef = useRef<GainNode | null>(null);
  const wetGainRef = useRef<GainNode | null>(null);
  const impulseRef = useRef<AudioBuffer | null>(null);

  // Accurate playhead tracking across dynamic speed changes
  const playbackRef = useRef({
    playing: false,
    sourceOffsetSec: 0,
    lastCtxTime: 0,
    currentRate: 1.18,
  });
  const rafRef = useRef<number>(0);

  const ensureAudioContext = useCallback(() => {
    if (!ctxRef.current) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      ctxRef.current = new AC();
      impulseRef.current = createReverbImpulse(ctxRef.current, 2.8, 2.6);
    }
    return ctxRef.current;
  }, []);

  const stopNode = useCallback(() => {
    if (sourceRef.current) {
      try {
        sourceRef.current.onended = null;
        sourceRef.current.stop();
        sourceRef.current.disconnect();
      } catch {}
      sourceRef.current = null;
    }
    playbackRef.current.playing = false;
    setIsPlaying(false);
    cancelAnimationFrame(rafRef.current);
  }, []);

  // Update live nodes immediately when sliders or A/B bypass change
  const applyLiveParams = useCallback(
    (nextSpeed: number, nextReverb: number, nextBass: number, bypassed: boolean) => {
      const ctx = ctxRef.current;
      const effectiveSpeed = bypassed ? 1 : nextSpeed;
      const effectiveReverb = bypassed ? 0 : nextReverb;
      const effectiveBass = bypassed ? 0 : nextBass;

      if (ctx && playbackRef.current.playing) {
        const now = ctx.currentTime;
        const elapsed = now - playbackRef.current.lastCtxTime;
        playbackRef.current.sourceOffsetSec += elapsed * playbackRef.current.currentRate;
        playbackRef.current.lastCtxTime = now;
        playbackRef.current.currentRate = effectiveSpeed;
      }

      if (sourceRef.current && ctx) {
        sourceRef.current.playbackRate.setTargetAtTime(effectiveSpeed, ctx.currentTime, 0.015);
      }
      if (lowShelfRef.current && ctx) {
        lowShelfRef.current.gain.setTargetAtTime(
          (effectiveBass / 100) * 5.5,
          ctx.currentTime,
          0.02
        );
      }
      if (dryGainRef.current && ctx) {
        dryGainRef.current.gain.setTargetAtTime(
          1 - effectiveReverb * 0.35,
          ctx.currentTime,
          0.02
        );
      }
      if (wetGainRef.current && ctx) {
        wetGainRef.current.gain.setTargetAtTime(
          effectiveReverb * 0.9,
          ctx.currentTime,
          0.02
        );
      }
    },
    []
  );

  useEffect(() => {
    applyLiveParams(speed, reverb, bass, isBypassed);
  }, [speed, reverb, bass, isBypassed, applyLiveParams]);

  const startFromOffset = useCallback(
    async (buffer: AudioBuffer, offsetSec: number) => {
      const ctx = ensureAudioContext();
      if (ctx.state === 'suspended') await ctx.resume();

      stopNode();

      const clampedOffset = Math.max(0, Math.min(buffer.duration - 0.02, offsetSec));
      const effectiveSpeed = isBypassed ? 1 : speed;
      const effectiveReverb = isBypassed ? 0 : reverb;
      const effectiveBass = isBypassed ? 0 : bass;

      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.value = effectiveSpeed;

      const lowShelf = ctx.createBiquadFilter();
      lowShelf.type = 'lowshelf';
      lowShelf.frequency.value = 115;
      lowShelf.gain.value = (effectiveBass / 100) * 5.5;

      const dryGain = ctx.createGain();
      dryGain.gain.value = 1 - effectiveReverb * 0.35;

      const wetGain = ctx.createGain();
      wetGain.gain.value = effectiveReverb * 0.9;

      const convolver = ctx.createConvolver();
      convolver.buffer = impulseRef.current;

      const wetFilter = ctx.createBiquadFilter();
      wetFilter.type = 'lowpass';
      wetFilter.frequency.value = 5200;

      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -1.2;
      limiter.knee.value = 3;
      limiter.ratio.value = 18;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.08;

      src.connect(lowShelf);
      lowShelf.connect(dryGain);
      dryGain.connect(limiter);

      lowShelf.connect(convolver);
      convolver.connect(wetFilter);
      wetFilter.connect(wetGain);
      wetGain.connect(limiter);

      limiter.connect(ctx.destination);

      sourceRef.current = src;
      lowShelfRef.current = lowShelf;
      dryGainRef.current = dryGain;
      wetGainRef.current = wetGain;

      playbackRef.current = {
        playing: true,
        sourceOffsetSec: clampedOffset,
        lastCtxTime: ctx.currentTime,
        currentRate: effectiveSpeed,
      };

      src.onended = () => {
        if (sourceRef.current === src) {
          playbackRef.current.playing = false;
          playbackRef.current.sourceOffsetSec = 0;
          setIsPlaying(false);
          setProgress(0);
          cancelAnimationFrame(rafRef.current);
        }
      };

      src.start(0, clampedOffset);
      setIsPlaying(true);

      const tick = () => {
        if (!playbackRef.current.playing || !ctxRef.current) return;
        const now = ctxRef.current.currentTime;
        const pos =
          playbackRef.current.sourceOffsetSec +
          (now - playbackRef.current.lastCtxTime) * playbackRef.current.currentRate;
        const pct = Math.min(1, Math.max(0, pos / buffer.duration));
        setProgress(pct);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [ensureAudioContext, stopNode, speed, reverb, bass, isBypassed]
  );

  const togglePlay = useCallback(() => {
    if (!audioBuffer) return;
    if (isPlaying) {
      const ctx = ctxRef.current;
      if (ctx) {
        const pos =
          playbackRef.current.sourceOffsetSec +
          (ctx.currentTime - playbackRef.current.lastCtxTime) *
            playbackRef.current.currentRate;
        playbackRef.current.sourceOffsetSec = Math.min(audioBuffer.duration, pos);
      }
      stopNode();
    } else {
      const startAt =
        progress >= 0.99 ? 0 : playbackRef.current.sourceOffsetSec;
      void startFromOffset(audioBuffer, startAt);
    }
  }, [audioBuffer, isPlaying, progress, startFromOffset, stopNode]);

  // Spacebar play/pause
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.code === 'Space' &&
        audioBuffer &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'BUTTON'
      ) {
        e.preventDefault();
        togglePlay();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [audioBuffer, togglePlay]);

  useEffect(() => {
    return () => {
      stopNode();
      ctxRef.current?.close().catch(() => {});
    };
  }, [stopNode]);

  const handleFile = useCallback(
    async (file: File) => {
      setErrorMsg(null);
      setIsLoadingFile(true);
      stopNode();
      try {
        const ctx = ensureAudioContext();
        const arrayBuf = await file.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
        setAudioBuffer(decoded);
        setPeaks(extractWaveformPeaks(decoded, 96));
        setFileName(file.name);
        setProgress(0);
        playbackRef.current.sourceOffsetSec = 0;
        setIsBypassed(false);
      } catch (err) {
        console.error(err);
        setErrorMsg('Could not decode audio file. Try MP3, WAV, M4A, OGG, or FLAC.');
      } finally {
        setIsLoadingFile(false);
      }
    },
    [ensureAudioContext, stopNode]
  );

  const handleSeek = (ratio: number) => {
    if (!audioBuffer) return;
    const clamped = Math.max(0, Math.min(1, ratio));
    const sec = clamped * audioBuffer.duration;
    playbackRef.current.sourceOffsetSec = sec;
    setProgress(clamped);
    if (isPlaying) {
      void startFromOffset(audioBuffer, sec);
    }
  };

  const applyPreset = (p: JuicePreset) => {
    setActivePreset(p.id);
    setSpeed(p.speed);
    setReverb(p.reverb);
    setBass(p.bass);
    setIsBypassed(false);
  };

  const handleExport = async () => {
    if (!audioBuffer || isExporting) return;
    setIsExporting(true);
    try {
      const blob = await renderJuicedWav(audioBuffer, { speed, reverb, bass });
      const url = URL.createObjectURL(blob);
      const base = fileName.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '_') || 'track';
      const tag = activePreset !== 'custom' ? activePreset : `${speed.toFixed(2)}x`;
      const a = document.createElement('a');
      a.href = url;
      a.download = `${base}_${tag}_FlashJuice.wav`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      setExported(true);
      setTimeout(() => setExported(false), 2400);
    } catch (err) {
      console.error(err);
      setErrorMsg('Export failed. Try a shorter track or reload.');
    } finally {
      setIsExporting(false);
    }
  };

  const semitones = speedToSemitones(isBypassed ? 1 : speed);
  const effectiveSpeed = isBypassed ? 1 : speed;
  const effectiveDuration = audioBuffer ? audioBuffer.duration / effectiveSpeed : 0;
  const currentTimeDisplay = effectiveDuration * progress;
  const isActive = Boolean(audioBuffer);

  return (
    <div
      className="relative z-10 min-h-[100dvh] bg-[#000000] text-[#f4f4f6] flex flex-col"
      dir="ltr"
    >
      <input
        ref={fileInputRef}
        type="file"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleFile(f);
          e.target.value = '';
        }}
        accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac"
        className="hidden"
        aria-label="Upload audio track"
      />

      <section
        aria-label="Flash Juice Audio Speed & Reverb Studio"
        className="h-[100dvh] min-h-[600px] w-full flex flex-col pt-[72px] px-3 pb-3 sm:px-5 sm:pb-5"
      >
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingFile(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) {
              setIsDraggingFile(false);
            }
          }}
          onDrop={(e) => {
            e.preventDefault();
            setIsDraggingFile(false);
            const f = e.dataTransfer.files?.[0];
            if (f) void handleFile(f);
          }}
          className="relative flex-1 w-full rounded-[6px] bg-[#040407] overflow-hidden flex flex-col"
        >
          <UnicornFrame
            mode={isActive ? 'editor' : 'hero'}
            isDraggingFile={isDraggingFile}
          />

          {!isActive ? (
            /* ─────────────── UPLOAD STATE ─────────────── */
            <div className="relative z-10 flex-1 flex flex-col items-center justify-center text-center px-6 sm:px-10">
              <div className="px-2.5 py-1 rounded-[4px] bg-[#040407]/80 border border-white/[0.11] text-[10px] sm:text-[11px] text-white/60 tracking-wide mb-5">
                <span className="text-orange-400 mr-1.5">•</span>
                Sped Up · Nightcore · Slowed + Reverb
              </div>

              <h1 className="text-[32px] sm:text-[52px] md:text-[58px] font-medium tracking-[-0.035em] leading-[1.05] text-white max-w-[700px]">
                <span className="hidden sm:inline">
                  Sped Up &amp; Slowed Tracks
                  <br />
                  in One{' '}
                  <span className="font-editorial font-normal text-[58px] md:text-[66px] tracking-normal text-orange-50">
                    Drop
                  </span>
                </span>
                <span className="sm:hidden">
                  Sped Up &amp; Slowed
                  <br />
                  in One{' '}
                  <span className="font-editorial font-normal text-[38px] tracking-normal text-orange-50">
                    Drop
                  </span>
                </span>
              </h1>

              <p className="mt-3.5 text-[12px] sm:text-[14px] text-white/45 max-w-[450px] leading-relaxed">
                Tape-accurate speed, lush stereo reverb, instant A/B preview, and studio WAV export — 100% private in browser.
              </p>

              <button
                type="button"
                disabled={isLoadingFile}
                onClick={() => fileInputRef.current?.click()}
                className="mt-7 px-6 py-2.5 rounded-[5px] bg-[#f97316] hover:bg-[#fb923c] active:bg-[#ea580c] text-black text-[13px] font-semibold tracking-[-0.01em] transition-colors cursor-pointer disabled:opacity-60 flex items-center gap-2"
              >
                {isLoadingFile ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Decoding audio…
                  </>
                ) : (
                  'Upload audio'
                )}
              </button>

              <p className="mt-4 font-mono text-[10px] tracking-[0.14em] uppercase text-white/30">
                {isDraggingFile
                  ? 'Drop audio file to open studio'
                  : 'MP3 · WAV · M4A · FLAC · OGG — or drop anywhere'}
              </p>

              {errorMsg && (
                <div className="mt-4 px-3 py-1.5 rounded-[4px] bg-red-500/10 border border-red-500/30 text-[11px] text-red-300">
                  {errorMsg}
                </div>
              )}
            </div>
          ) : (
            /* ─────────────── ACTIVE STUDIO STATE ─────────────── */
            <div className="relative z-10 flex flex-col flex-1 justify-between px-5 py-6 md:px-12 md:py-9 min-h-0 gap-3">
              {/* Top Utility Bar */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="px-2 py-1 rounded-[4px] bg-[#0b0b0f]/90 border border-white/[0.1] font-mono text-[10px] text-white/75 truncate max-w-[160px] sm:max-w-[260px]">
                    {fileName}
                  </span>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-2.5 py-1 rounded-[4px] bg-[#0b0b0f]/90 hover:bg-white/[0.09] border border-white/[0.1] text-[10px] sm:text-[11px] text-white/65 hover:text-white transition-colors cursor-pointer flex items-center gap-1"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span className="hidden sm:inline">Replace</span>
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  {/* Live A/B Bypass Toggle */}
                  <button
                    type="button"
                    onClick={() => setIsBypassed((b) => !b)}
                    className={`px-2.5 py-1.5 rounded-[4px] border font-mono text-[10px] sm:text-[11px] transition-colors cursor-pointer flex items-center gap-1.5 ${
                      isBypassed
                        ? 'bg-white/[0.14] border-white/30 text-white'
                        : 'bg-[#0b0b0f]/90 border-white/[0.1] text-white/60 hover:text-white'
                    }`}
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    {isBypassed ? 'Original (A)' : 'Juiced (B)'}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setSpeed(1.0);
                      setReverb(0);
                      setBass(0);
                      setActivePreset('custom');
                      setIsBypassed(false);
                    }}
                    title="Reset all controls"
                    className="p-1.5 rounded-[4px] bg-[#0b0b0f]/90 hover:bg-white/[0.09] border border-white/[0.1] text-white/55 hover:text-white cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>

                  {/* Desktop Primary Export CTA */}
                  <button
                    type="button"
                    disabled={isExporting}
                    onClick={handleExport}
                    className="hidden md:flex items-center gap-1.5 px-4 py-1.5 rounded-[5px] bg-[#f97316] hover:bg-[#fb923c] active:bg-[#ea580c] text-black text-[12px] font-semibold transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {isExporting ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Rendering WAV…
                      </>
                    ) : exported ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        Saved WAV
                      </>
                    ) : (
                      <>
                        <Download className="w-3.5 h-3.5" />
                        Export WAV
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Center Stage: Live Numeric Readout + Interactive Waveform Scrubber */}
              <div className="flex-1 flex flex-col items-center justify-center min-h-0 max-w-3xl w-full mx-auto">
                {/* Big Crisp Architectural Readout */}
                <div className="flex items-baseline justify-center gap-4 sm:gap-7 mb-5 sm:mb-7">
                  <div className="text-center">
                    <div className="font-mono text-[44px] sm:text-[64px] font-semibold tracking-[-0.04em] leading-none text-white">
                      {effectiveSpeed.toFixed(2)}
                      <span className="text-orange-400 text-[28px] sm:text-[40px] ml-0.5">×</span>
                    </div>
                    <div className="mt-1.5 font-mono text-[9px] sm:text-[10px] uppercase tracking-[0.16em] text-white/40">
                      Tape Speed
                    </div>
                  </div>

                  <div className="w-px h-10 bg-white/10 self-center" />

                  <div className="text-center">
                    <div className="font-mono text-[22px] sm:text-[32px] font-medium tracking-[-0.02em] leading-none text-white/90">
                      {semitones >= 0 ? `+${semitones.toFixed(1)}` : semitones.toFixed(1)}
                      <span className="text-[12px] sm:text-[15px] text-white/45 ml-1">st</span>
                    </div>
                    <div className="mt-1.5 font-mono text-[9px] sm:text-[10px] uppercase tracking-[0.16em] text-white/40">
                      Pitch Shift
                    </div>
                  </div>

                  <div className="w-px h-10 bg-white/10 self-center" />

                  <div className="text-center">
                    <div className="font-mono text-[22px] sm:text-[32px] font-medium tracking-[-0.02em] leading-none text-white/90">
                      {Math.round((isBypassed ? 0 : reverb) * 100)}
                      <span className="text-[12px] sm:text-[15px] text-white/45 ml-0.5">%</span>
                    </div>
                    <div className="mt-1.5 font-mono text-[9px] sm:text-[10px] uppercase tracking-[0.16em] text-white/40">
                      Reverb
                    </div>
                  </div>
                </div>

                {/* Interactive Waveform Card */}
                <div className="w-full rounded-[6px] bg-[#0b0b0f]/90 border border-white/[0.1] p-3.5 sm:p-5">
                  <div className="flex items-center gap-3 sm:gap-4">
                    <button
                      type="button"
                      onClick={togglePlay}
                      aria-label={isPlaying ? 'Pause' : 'Play'}
                      className="w-10 h-10 sm:w-11 sm:h-11 rounded-[5px] bg-[#f97316] hover:bg-[#fb923c] text-black flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                    >
                      {isPlaying ? (
                        <Pause className="w-4 h-4 fill-current" />
                      ) : (
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      )}
                    </button>

                    {/* Clickable 96-Bar Waveform Scrubber */}
                    <div
                      role="slider"
                      tabIndex={0}
                      aria-label="Audio playback position"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.round(progress * 100)}
                      onClick={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        handleSeek((e.clientX - rect.left) / rect.width);
                      }}
                      className="flex-1 h-16 sm:h-20 flex items-center gap-[2px] cursor-pointer select-none relative"
                    >
                      {peaks.map((pk, idx) => {
                        const barPos = idx / Math.max(1, peaks.length - 1);
                        const played = barPos <= progress;
                        return (
                          <div
                            key={idx}
                            style={{ height: `${Math.max(12, Math.round(pk * 100))}%` }}
                            className={`flex-1 rounded-[1px] transition-colors ${
                              played
                                ? isBypassed
                                  ? 'bg-white/80'
                                  : 'bg-[#f97316]'
                                : 'bg-white/[0.16] hover:bg-white/30'
                            }`}
                          />
                        );
                      })}
                    </div>
                  </div>

                  <div className="mt-2.5 flex items-center justify-between font-mono text-[10px] text-white/40 pl-[52px] sm:pl-[60px]">
                    <span>{formatTime(currentTimeDisplay)}</span>
                    <span className="hidden sm:inline text-white/25">
                      Click waveform to seek · Space to play
                    </span>
                    <span>{formatTime(effectiveDuration)}</span>
                  </div>
                </div>
              </div>

              {/* Bottom Sharp Control Dock (Desktop + Mobile unified responsive layout) */}
              <div className="w-full max-w-3xl mx-auto rounded-[6px] bg-[#0b0b0f]/95 border border-white/[0.11] p-3 sm:p-4 space-y-3">
                {/* Row 1: 1-Click Presets */}
                <div className="grid grid-cols-5 gap-1 sm:gap-1.5 text-[10px] sm:text-[11px]">
                  {JUICE_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => applyPreset(p)}
                      className={`py-1.5 px-1 sm:px-2.5 rounded-[4px] font-medium transition-colors cursor-pointer truncate ${
                        activePreset === p.id && !isBypassed
                          ? 'bg-orange-500/20 text-orange-300 border border-orange-400/40'
                          : 'bg-white/[0.03] text-white/50 hover:text-white border border-white/[0.06]'
                      }`}
                    >
                      <span className="hidden sm:inline">{p.label}</span>
                      <span className="sm:hidden">{p.shortLabel}</span>
                    </button>
                  ))}
                </div>

                {/* Row 2: 3 Studio Sliders */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-5 pt-0.5">
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-[10px] text-white/45 w-12">Speed</span>
                    <input
                      type="range"
                      min="0.65"
                      max="1.50"
                      step="0.01"
                      value={speed}
                      onChange={(e) => {
                        setSpeed(parseFloat(e.target.value));
                        setActivePreset('custom');
                        setIsBypassed(false);
                      }}
                      aria-label="Speed"
                      className="fj-slider flex-1 cursor-pointer"
                    />
                    <span className="font-mono text-[10px] text-white/75 w-10 text-right">
                      {speed.toFixed(2)}×
                    </span>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-[10px] text-white/45 w-12">Reverb</span>
                    <input
                      type="range"
                      min="0"
                      max="0.75"
                      step="0.01"
                      value={reverb}
                      onChange={(e) => {
                        setReverb(parseFloat(e.target.value));
                        setActivePreset('custom');
                        setIsBypassed(false);
                      }}
                      aria-label="Reverb amount"
                      className="fj-slider flex-1 cursor-pointer"
                    />
                    <span className="font-mono text-[10px] text-white/75 w-10 text-right">
                      {Math.round(reverb * 100)}%
                    </span>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-[10px] text-white/45 w-12">Bass</span>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      step="1"
                      value={bass}
                      onChange={(e) => {
                        setBass(parseInt(e.target.value, 10));
                        setActivePreset('custom');
                        setIsBypassed(false);
                      }}
                      aria-label="Bass warmth"
                      className="fj-slider flex-1 cursor-pointer"
                    />
                    <span className="font-mono text-[10px] text-white/75 w-10 text-right">
                      +{((bass / 100) * 5.5).toFixed(1)}dB
                    </span>
                  </div>
                </div>

                {/* Row 3 (Mobile only): Full-width Export WAV button */}
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={handleExport}
                  className="md:hidden w-full py-2.5 rounded-[5px] bg-[#f97316] active:bg-[#ea580c] text-black text-[12px] font-semibold flex items-center justify-center gap-1.5 disabled:opacity-60"
                >
                  {isExporting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Rendering WAV…
                    </>
                  ) : exported ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Saved WAV
                    </>
                  ) : (
                    <>
                      <Download className="w-3.5 h-3.5" />
                      Export Juiced WAV
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Discreet Below-the-Fold SEO & Specs Strip */}
      <footer className="w-full bg-[#000000] border-t border-white/[0.07] px-6 py-14 sm:px-10">
        <div className="max-w-5xl mx-auto space-y-10">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="p-5 rounded-[6px] bg-[#060609] border border-white/[0.08]">
              <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-orange-400/90 mb-2">
                01 · Clean Tape Resampling
              </div>
              <h2 className="text-[15px] font-medium text-white mb-1.5">
                Sped Up &amp; Nightcore Ready
              </h2>
              <p className="text-[12px] text-white/45 leading-relaxed">
                True varispeed resampling shifts speed and pitch smoothly together just like analog tape — zero metallic stretching artifacts for TikTok and Reels edits.
              </p>
            </div>
            <div className="p-5 rounded-[6px] bg-[#060609] border border-white/[0.08]">
              <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-orange-400/90 mb-2">
                02 · Slowed + Reverb Studio
              </div>
              <h2 className="text-[15px] font-medium text-white mb-1.5">
                Stereo Reverb &amp; Warm Bass
              </h2>
              <p className="text-[12px] text-white/45 leading-relaxed">
                Built-in stereo convolution reverb, warm low-shelf boost, and a transparent brickwall limiter keep your slowed or sped-up masters punchy and clip-free.
              </p>
            </div>
            <div className="p-5 rounded-[6px] bg-[#060609] border border-white/[0.08]">
              <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-orange-400/90 mb-2">
                03 · Private &amp; Offline
              </div>
              <h2 className="text-[15px] font-medium text-white mb-1.5">
                100% In-Browser WAV Export
              </h2>
              <p className="text-[12px] text-white/45 leading-relaxed">
                Unreleased demos never touch a server. Everything decodes, previews, and renders to 16-bit stereo WAV locally inside your browser.
              </p>
            </div>
          </div>

          <div className="pt-6 border-t border-white/[0.07] flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px] text-white/35">
            <span>Flash Juice — Free Sped Up &amp; Slowed + Reverb Utility by deVee Studio</span>
            <a
              href="https://www.devee-music.com"
              target="_blank"
              rel="noopener noreferrer"
              className="font-mono text-[10px] uppercase tracking-[0.14em] text-white/50 hover:text-orange-400 transition-colors"
            >
              More Free Tools at devee-music.com →
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
