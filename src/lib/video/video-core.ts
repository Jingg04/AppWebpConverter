// Shared Pure Native WebCodecs transcoding core (zero FFmpeg/WASM, zero wall-clock dropping).
// Runs identically inside a Dedicated Web Worker (OffscreenCanvas) or on the main thread.

import { BlobRangeReader, demuxVideoFile, type DemuxedAudioTrack, type DemuxedMedia } from "@/lib/video/demuxers";
import { canZeroCopyPassThrough, VideoFrameProcessor, type FrameTransformOptions } from "@/lib/video/filters";
import { FastStartMp4Muxer, WebmMuxer } from "@/lib/video/muxers";
import { calculateCompressionPlan, resolveCodecLevels, type CompressionPlan } from "@/lib/video/presets";
import type {
  VideoCapabilityReport,
  VideoEncoderPreset,
  VideoEnginePreference,
  VideoFpsMode,
  VideoRotation,
  VideoTranscodeOptions,
  VideoTranscodeProgress,
} from "@/types";

export interface SelectedWebCodecsConfig {
  videoConfig: VideoEncoderConfig;
  audioConfig: AudioEncoderConfig | null;
  effectiveFormat: "webm" | "mp4";
  effectiveCodec: "vp9" | "vp8" | "h264" | "h265" | "av1";
  level: string;
  isHardware: boolean;
  fallbackNote?: string;
}

export interface CoreTranscodeOutput {
  blob: Blob;
  format: "webm" | "mp4";
  codec: string;
  level: string;
  width: number;
  height: number;
  fps: number;
  fpsMode: VideoFpsMode;
  duration: number;
  frameCount: number;
  droppedFrames: number;
  engineUsed: "webcodecs-gpu" | "webcodecs-sw";
  pipeline: "webcodecs-demux";
  fallbackNote?: string;
}

function getLevelForCodec(levels: ReturnType<typeof resolveCodecLevels>, codec: string): string {
  if (codec === "h264") return levels.h264;
  if (codec === "h265") return levels.hevc;
  if (codec === "av1") return levels.av1;
  return levels.vp9;
}

function classifyCodec(codecStr: string): SelectedWebCodecsConfig["effectiveCodec"] {
  if (codecStr.startsWith("avc1") || codecStr.startsWith("avc3")) return "h264";
  if (codecStr.startsWith("hvc1") || codecStr.startsWith("hev1")) return "h265";
  if (codecStr.startsWith("av01")) return "av1";
  if (codecStr.startsWith("vp8")) return "vp8";
  return "vp9";
}

/**
 * Generates level-appropriate WebCodecs candidate strings for the target resolution & FPS.
 * Never appends low levels (like L3.1) for 4K/8K high-FPS targets.
 */
export function buildCodecCandidates(
  format: "webm" | "mp4",
  codec: "vp9" | "h264" | "h265" | "av1",
  width: number,
  height: number,
  fps: number
): string[] {
  const levels = resolveCodecLevels(width, height, fps);
  const pixels = width * height;
  const maxDim = Math.max(width, height);

  if (codec === "h265") {
    const out = [levels.hevcCodec, levels.hevcCodec.replace("hvc1", "hev1")];
    // Main 10 profile fallback (some Windows/macOS GPUs expose Main 10 alongside Main)
    out.push(levels.hevcCodec.replace("hvc1.1.6.", "hvc1.2.4."));
    if (pixels <= 3840 * 2176 && fps <= 60) {
      out.push("hvc1.1.6.L153.B0", "hvc1.1.6.L156.B0", "hev1.1.6.L153.B0");
    } else if (pixels > 3840 * 2176) {
      out.push("hvc1.1.6.L186.B0", "hvc1.1.6.L183.B0", "hev1.1.6.L186.B0");
    }
    return Array.from(new Set(out));
  }

  if (codec === "av1") {
    const out = [levels.av1Codec];
    if (pixels > 3840 * 2176) {
      out.push("av01.0.18M.08", "av01.0.17M.08", "av01.0.16M.08");
    } else if (pixels > 1920 * 1088) {
      out.push("av01.0.14M.08", "av01.0.13M.08", "av01.0.12M.08");
    } else {
      out.push("av01.0.12M.08", "av01.0.08M.08");
    }
    return Array.from(new Set(out));
  }

  if (format === "mp4" || codec === "h264") {
    const out = [levels.h264Codec];
    // Main profile variant at same level
    out.push(levels.h264Codec.replace("avc1.6400", "avc1.4D40"));
    // Step up levels only (never down below required MB/s ceiling!)
    if (pixels > 3840 * 2176 || maxDim > 4096) {
      out.push("avc1.64003E", "avc1.64003D", "avc1.64003C", "avc1.4D403E", "avc1.4D403D");
    } else if (pixels > 1920 * 1088) {
      out.push("avc1.64003C", "avc1.640034", "avc1.640033");
    } else if (pixels > 1280 * 720) {
      out.push("avc1.640033", "avc1.64002A", "avc1.640028", "avc1.4D402A");
    } else {
      out.push("avc1.64002A", "avc1.640028", "avc1.4D401F", "avc1.42001F");
    }
    return Array.from(new Set(out));
  }

  // VP9 / VP8
  const out = [levels.vp9Codec];
  if (pixels > 3840 * 2176) {
    out.push("vp09.00.62.08", "vp09.00.61.08", "vp09.00.60.08");
  } else if (pixels > 1920 * 1088) {
    out.push("vp09.00.52.08", "vp09.00.51.08", "vp09.00.50.08");
  } else if (pixels > 1280 * 720) {
    out.push("vp09.00.50.08", "vp09.00.41.08", "vp09.00.40.08");
  } else {
    out.push("vp09.00.41.08", "vp09.00.31.08", "vp8");
  }
  return Array.from(new Set(out));
}

function resolveLatencyModes(preset: VideoEncoderPreset): LatencyMode[] {
  // Fast presets use realtime deadline for dramatically higher throughput (especially libvpx/libaom 4K/8K!)
  if (preset === "ultrafast" || preset === "superfast") {
    return ["realtime", "quality"];
  }
  return ["quality", "realtime"];
}

function resolveHardwareOrder(preference: VideoEnginePreference): HardwareAcceleration[] {
  if (preference === "webcodecs-sw") return ["prefer-software", "no-preference"];
  if (preference === "webcodecs-hw") return ["prefer-hardware", "no-preference"];
  return ["prefer-hardware", "no-preference", "prefer-software"];
}

async function resolveAudioEncoderConfig(
  effectiveFormat: "webm" | "mp4",
  wantAudio: boolean,
  audioBps: number,
  channels: number
): Promise<AudioEncoderConfig | null> {
  if (!wantAudio || typeof AudioEncoder === "undefined") return null;
  const targetBps = Math.max(32000, Math.min(320000, audioBps || 128000));
  const candidates: AudioEncoderConfig[] =
    effectiveFormat === "mp4"
      ? [
          { codec: "mp4a.40.2", sampleRate: 48000, numberOfChannels: channels, bitrate: targetBps, aac: { format: "aac" } } as AudioEncoderConfig,
          { codec: "mp4a.40.2", sampleRate: 48000, numberOfChannels: channels, bitrate: targetBps },
        ]
      : [
          { codec: "opus", sampleRate: 48000, numberOfChannels: channels, bitrate: targetBps },
        ];

  for (const cfg of candidates) {
    try {
      const sup = await AudioEncoder.isConfigSupported(cfg);
      if (sup?.supported) {
        return { ...(sup.config || cfg), ...(effectiveFormat === "mp4" && "aac" in cfg ? { aac: { format: "aac" } } : {}) } as AudioEncoderConfig;
      }
    } catch {
      // Try next audio candidate
    }
  }
  return null;
}

/**
 * Returns an ordered list of ALL viable WebCodecs encode configs (requested codec first,
 * followed by smart codec fallbacks that preserve EXACT resolution & FPS!).
 * Having a list lets the encoder recover automatically if a GPU claims support in
 * isConfigSupported() but throws at configure()/encode() time (common at 8K!).
 */
export async function selectWebCodecsCandidates(params: {
  format: "webm" | "mp4";
  codec: "vp9" | "h264" | "h265" | "av1";
  width: number;
  height: number;
  videoBps: number;
  fps: number;
  bitrateMode: "constant" | "variable";
  encoderPreset: VideoEncoderPreset;
  wantAudio: boolean;
  audioBps: number;
  channels: number;
  preference: VideoEnginePreference;
}): Promise<SelectedWebCodecsConfig[]> {
  if (typeof VideoEncoder === "undefined") return [];

  const levels = resolveCodecLevels(params.width, params.height, params.fps);
  const hwModes = resolveHardwareOrder(params.preference);
  const bmModes: VideoEncoderBitrateMode[] =
    params.bitrateMode === "constant" ? ["constant", "variable"] : ["variable", "constant"];
  const latencyModes = resolveLatencyModes(params.encoderPreset);

  // Codec fallback chain — preserves EXACT user resolution & FPS before ever touching MediaRecorder!
  const chain: Array<{ format: "webm" | "mp4"; codec: "vp9" | "h264" | "h265" | "av1"; note?: string }> = [
    { format: params.format, codec: params.codec },
  ];
  if (params.codec === "h265") {
    chain.push({
      format: "mp4",
      codec: "h264",
      note: "H.265 encoding is unavailable at this resolution/FPS; encoded using WebCodecs H.264 MP4 instead.",
    });
    chain.push({
      format: "webm",
      codec: "vp9",
      note: "H.265 and H.264 encoding are unavailable at this resolution/FPS; encoded using WebCodecs VP9 WebM to preserve exact resolution and FPS.",
    });
  } else if (params.codec === "h264") {
    chain.push({
      format: "mp4",
      codec: "h265",
      note: "H.264 encoding is unavailable at this resolution/FPS; encoded using WebCodecs H.265 MP4 instead.",
    });
    chain.push({
      format: "webm",
      codec: "vp9",
      note: "MP4 H.264/H.265 encoding exceeds browser codec limits at this resolution/FPS; encoded using WebCodecs VP9 WebM to preserve exact resolution and FPS.",
    });
  } else if (params.codec === "av1") {
    chain.push({
      format: "webm",
      codec: "vp9",
      note: "AV1 encoding is unavailable at this resolution/FPS; encoded using WebCodecs VP9 WebM instead.",
    });
  } else {
    chain.push({
      format: "mp4",
      codec: "h264",
      note: "VP9 encoding is unavailable at this resolution/FPS; encoded using WebCodecs H.264 MP4 instead.",
    });
  }

  const results: SelectedWebCodecsConfig[] = [];
  const seenKeys = new Set<string>();
  const audioCache = new Map<string, AudioEncoderConfig | null>();

  const getAudio = async (fmt: "webm" | "mp4") => {
    if (audioCache.has(fmt)) return audioCache.get(fmt) || null;
    const cfg = await resolveAudioEncoderConfig(fmt, params.wantAudio, params.audioBps, params.channels);
    audioCache.set(fmt, cfg);
    return cfg;
  };

  for (const step of chain) {
    const codecStrings = buildCodecCandidates(step.format, step.codec, params.width, params.height, params.fps);
    let foundForStep = 0;

    for (const hw of hwModes) {
      for (const c of codecStrings) {
        for (const lm of latencyModes) {
          for (const bm of bmModes) {
            // Avoid probing excessive redundant combinations once we already have solid HW+SW options for this codec
            if (foundForStep >= 2 && step.codec !== params.codec) break;
            if (foundForStep >= 4) break;

            const cfg: Record<string, unknown> = {
              codec: c,
              width: params.width,
              height: params.height,
              bitrate: Math.max(100_000, Math.round(params.videoBps)),
              framerate: params.fps,
              bitrateMode: bm,
              latencyMode: lm,
              hardwareAcceleration: hw,
            };
            if (c.startsWith("avc1") || c.startsWith("avc3")) cfg.avc = { format: "avc" };
            if (c.startsWith("hvc1") || c.startsWith("hev1")) cfg.hevc = { format: "hevc" };

            try {
              const sup = await VideoEncoder.isConfigSupported(cfg as unknown as VideoEncoderConfig);
              if (sup?.supported) {
                const finalCfg = { ...(sup.config || cfg) } as VideoEncoderConfig;
                // Re-ensure container framing options survive browser config cloning
                if (finalCfg.codec.startsWith("avc1") || finalCfg.codec.startsWith("avc3")) {
                  (finalCfg as unknown as Record<string, unknown>).avc = { format: "avc" };
                }
                if (finalCfg.codec.startsWith("hvc1") || finalCfg.codec.startsWith("hev1")) {
                  (finalCfg as unknown as Record<string, unknown>).hevc = { format: "hevc" };
                }
                const key = `${step.format}|${finalCfg.codec}|${hw}|${lm}|${bm}`;
                if (!seenKeys.has(key)) {
                  seenKeys.add(key);
                  const effectiveCodec = classifyCodec(finalCfg.codec);
                  results.push({
                    videoConfig: finalCfg,
                    audioConfig: await getAudio(step.format),
                    effectiveFormat: step.format,
                    effectiveCodec,
                    level: getLevelForCodec(levels, effectiveCodec),
                    isHardware: hw === "prefer-hardware",
                    fallbackNote: step.note,
                  });
                  foundForStep++;
                  // One working config per (codec, hw, lm) is enough before moving on
                  break;
                }
              }
            } catch {
              // Candidate rejected by browser; continue
            }
          }
          if (foundForStep >= 4 || (foundForStep >= 2 && step.codec !== params.codec)) break;
        }
        if (foundForStep >= 4 || (foundForStep >= 2 && step.codec !== params.codec)) break;
      }
    }
    // If we already found a candidate for the primary codec, keep just 1 fallback codec candidate for safety
    if (results.length > 0 && step.codec !== params.codec) break;
  }

  return results;
}

/**
 * Accurate capability probe that checks the ACTUAL planned bitrate, rate mode,
 * latency mode, and fallback chain (no false "GPU Ready" badges on 8K120!).
 */
export async function probeVideoCapabilitiesCore(
  width: number,
  height: number,
  fps: number,
  codec: "vp9" | "h264" | "h265" | "av1",
  opts?: {
    videoBps?: number;
    bitrateMode?: "constant" | "variable";
    encoderPreset?: VideoEncoderPreset;
    preference?: VideoEnginePreference;
  }
): Promise<VideoCapabilityReport> {
  const levels = resolveCodecLevels(width, height, fps);
  const format: "webm" | "mp4" = codec === "vp9" || codec === "av1" ? "webm" : "mp4";
  const mediaRecorderSupported = typeof MediaRecorder !== "undefined";
  const videoBps = opts?.videoBps || Math.min(320_000_000, Math.max(4_000_000, Math.round((width * height * fps) / 20)));

  const candidates = await selectWebCodecsCandidates({
    format,
    codec,
    width,
    height,
    videoBps,
    fps,
    bitrateMode: opts?.bitrateMode || "variable",
    encoderPreset: opts?.encoderPreset || "veryfast",
    wantAudio: false,
    audioBps: 128000,
    channels: 2,
    preference: opts?.preference || "auto",
  });

  const primary = candidates[0] || null;
  const webCodecsHardware = candidates.some((c) => c.effectiveCodec === codec && c.isHardware);
  const webCodecsSoftware = candidates.some((c) => c.effectiveCodec === codec && !c.isHardware);
  const willFallback = Boolean(primary && primary.effectiveCodec !== codec);

  let summary = "Browser MediaRecorder Fallback";
  let warning: string | undefined;

  if (primary) {
    const modeLabel = primary.isHardware ? "GPU" : "Software";
    if (!willFallback) {
      summary = `WebCodecs ${modeLabel} Ready • ${width}×${height} @ ${Math.round(fps * 100) / 100}fps`;
    } else {
      summary = `WebCodecs ${modeLabel} Fallback (${primary.effectiveCodec.toUpperCase()}) • ${width}×${height} @ ${Math.round(fps * 100) / 100}fps`;
      warning = primary.fallbackNote;
    }
    if (!primary.isHardware && width >= 3840) {
      const swNote = `Software encoding at ${width}×${height} @ ${Math.round(fps)}fps runs offline with zero dropped frames, though it may take longer than real time.`;
      warning = warning ? `${warning} ${swNote}` : swNote;
    }
  } else if (!mediaRecorderSupported) {
    warning = "This browser does not expose WebCodecs or MediaRecorder encoding. Use the HandBrake 1.11 JSON Preset or CLI export.";
  } else {
    warning = `Direct WebCodecs encoding is unavailable at ${width}×${height} @ ${Math.round(fps * 100) / 100}fps in this browser; fallback encoding or HandBrake 1.11 desktop export will be used.`;
  }

  return {
    h264Level: levels.h264,
    vp9Level: levels.vp9,
    hevcLevel: levels.hevc,
    av1Level: levels.av1,
    webCodecsHardware,
    webCodecsSoftware,
    mediaRecorderSupported,
    summary,
    warning,
    resolvedCodec: primary?.effectiveCodec,
    resolvedFormat: primary?.effectiveFormat,
    resolvedEngine: primary ? (primary.isHardware ? "webcodecs-gpu" : "webcodecs-sw") : mediaRecorderSupported ? "mediarecorder" : undefined,
    willFallback,
    fallbackReason: willFallback ? primary?.fallbackNote : undefined,
  };
}

async function yieldToEventLoop(inWorker: boolean) {
  if (inWorker) return;
  const nav = globalThis as unknown as { scheduler?: { yield?: () => Promise<void> } };
  if (typeof nav.scheduler?.yield === "function") {
    await nav.scheduler.yield();
    return;
  }
  await new Promise<void>((r) => setTimeout(r, 0));
}

async function waitForEncoderQueue(encoder: VideoEncoder, maxDepth: number, isAborted: () => boolean) {
  while (encoder.state === "configured" && encoder.encodeQueueSize >= maxDepth && !isAborted()) {
    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        encoder.removeEventListener("dequeue", done);
        resolve();
      };
      const timer = setTimeout(done, 150);
      encoder.addEventListener("dequeue", done, { once: true });
    });
  }
}

async function waitForAudioEncoderQueue(encoder: AudioEncoder, maxDepth: number, isAborted: () => boolean) {
  while (encoder.state === "configured" && encoder.encodeQueueSize >= maxDepth && !isAborted()) {
    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        encoder.removeEventListener("dequeue", done);
        resolve();
      };
      const timer = setTimeout(done, 100);
      encoder.addEventListener("dequeue", done, { once: true });
    });
  }
}

function readAudioPlanesAsF32(ad: AudioData, maxChannels: number): Float32Array[] {
  const chCount = Math.max(1, ad.numberOfChannels);
  const frames = ad.numberOfFrames;
  const out: Float32Array[] = [];

  try {
    for (let ch = 0; ch < Math.min(chCount, maxChannels); ch++) {
      const plane = new Float32Array(frames);
      ad.copyTo(plane, { planeIndex: ch, format: "f32-planar" });
      out.push(plane);
    }
    return out;
  } catch {
    // Fallback for interleaved-only implementations
    const interleaved = new Float32Array(frames * chCount);
    ad.copyTo(interleaved, { planeIndex: 0, format: "f32" });
    const count = Math.min(chCount, maxChannels);
    for (let ch = 0; ch < count; ch++) {
      const plane = new Float32Array(frames);
      for (let i = 0; i < frames; i++) plane[i] = interleaved[i * chCount + ch];
      out.push(plane);
    }
    return out;
  }
}

/**
 * Offline sample-accurate audio transcoder using WebCodecs AudioDecoder + AudioEncoder.
 * Applies trim [startTimeUs, endTimeUs], volume gain (with soft clip guard), stereo/mono
 * mixdown, and smooth linear resampling to 48kHz — constant < 1MB RAM regardless of length.
 */
async function transcodeAudioTrack(params: {
  file: File;
  audio: DemuxedAudioTrack;
  audioConfig: AudioEncoderConfig;
  effectiveFormat: "webm" | "mp4";
  channels: number;
  volume: number;
  startTimeUs: number;
  endTimeUs: number;
  onEncodedChunk: (chunk: EncodedAudioChunk, meta?: EncodedAudioChunkMetadata) => void;
  isAborted: () => boolean;
}): Promise<boolean> {
  if (typeof AudioDecoder === "undefined" || typeof AudioEncoder === "undefined") return false;
  if (!params.audio.samples.length) return false;

  const decCfg: AudioDecoderConfig = {
    codec: params.audio.codec,
    sampleRate: params.audio.sampleRate || 48000,
    numberOfChannels: params.audio.numberOfChannels || 2,
    ...(params.audio.description ? { description: params.audio.description } : {}),
  };

  let supported = false;
  try {
    const res = await AudioDecoder.isConfigSupported(decCfg);
    supported = Boolean(res?.supported);
  } catch {
    supported = false;
  }
  // Retry AAC without explicit ASC if needed
  if (!supported && params.audio.codec === "mp4a.40.2" && decCfg.description) {
    delete decCfg.description;
    try {
      const res = await AudioDecoder.isConfigSupported(decCfg);
      supported = Boolean(res?.supported);
    } catch {
      supported = false;
    }
  }
  if (!supported) return false;

  const targetRate = 48000;
  const targetCh = params.channels;
  const frameSize = params.effectiveFormat === "mp4" ? 1024 : 960; // AAC=1024, Opus=960 (20ms @ 48kHz)
  const gain = Math.max(0, Math.min(2, params.volume));

  const ring: Float32Array[] = Array.from({ length: targetCh }, () => new Float32Array(frameSize));
  let ringFill = 0;
  let totalOutFrames = 0;
  let srcPhase = 0;
  let lastSrcSamples: Float32Array | null = null;
  let fatalErr: unknown = null;

  const encoder = new AudioEncoder({
    output: params.onEncodedChunk,
    error: (e) => {
      fatalErr = e;
    },
  });
  encoder.configure(params.audioConfig);

  const emitChunk = (framesToEmit: number) => {
    if (encoder.state !== "configured" || framesToEmit <= 0) return;
    const planar = new Float32Array(new ArrayBuffer(framesToEmit * targetCh * 4));
    for (let ch = 0; ch < targetCh; ch++) {
      planar.set(ring[ch].subarray(0, framesToEmit), ch * framesToEmit);
    }
    const ad = new AudioData({
      format: "f32-planar",
      sampleRate: targetRate,
      numberOfFrames: framesToEmit,
      numberOfChannels: targetCh,
      timestamp: Math.round((totalOutFrames * 1_000_000) / targetRate),
      data: planar,
    });
    totalOutFrames += framesToEmit;
    try {
      encoder.encode(ad);
    } finally {
      ad.close();
    }
  };

  const pushSample = (chVals: Float32Array) => {
    for (let ch = 0; ch < targetCh; ch++) {
      let v = chVals[ch] * gain;
      if (v > 1 || v < -1) v = Math.tanh(v);
      ring[ch][ringFill] = v;
    }
    ringFill++;
    if (ringFill >= frameSize) {
      emitChunk(frameSize);
      ringFill = 0;
    }
  };

  const tmpOut = new Float32Array(targetCh);
  const processDecoded = (ad: AudioData) => {
    try {
      if (params.isAborted() || fatalErr) return;
      const adStartUs = ad.timestamp;
      const sr = ad.sampleRate || 48000;
      const nFrames = ad.numberOfFrames;
      const adEndUs = adStartUs + (nFrames * 1_000_000) / sr;
      if (adEndUs <= params.startTimeUs || adStartUs >= params.endTimeUs) return;

      const planes = readAudioPlanesAsF32(ad, 2);
      const srcCh = planes.length;

      // Trim sample range cleanly inside this decoded AudioData block
      const sStart = Math.max(0, Math.floor(((params.startTimeUs - adStartUs) * sr) / 1_000_000));
      const sEnd = Math.min(nFrames, Math.ceil(((params.endTimeUs - adStartUs) * sr) / 1_000_000));
      if (sEnd <= sStart) return;

      const mixAt = (idx: number, dst: Float32Array) => {
        if (targetCh === 1) {
          dst[0] = srcCh >= 2 ? 0.5 * (planes[0][idx] + planes[1][idx]) : planes[0][idx];
        } else {
          dst[0] = planes[0][idx];
          dst[1] = srcCh >= 2 ? planes[1][idx] : planes[0][idx];
        }
      };

      if (sr === targetRate) {
        for (let i = sStart; i < sEnd; i++) {
          mixAt(i, tmpOut);
          pushSample(tmpOut);
        }
      } else {
        const step = sr / targetRate;
        const curr = new Float32Array(targetCh);
        if (!lastSrcSamples) {
          lastSrcSamples = new Float32Array(targetCh);
          mixAt(sStart, lastSrcSamples);
        }
        while (srcPhase < sEnd - sStart) {
          const pos = sStart + srcPhase;
          const i0 = Math.floor(pos);
          const frac = pos - i0;
          if (i0 < sStart) {
            mixAt(sStart, curr);
            for (let ch = 0; ch < targetCh; ch++) {
              tmpOut[ch] = lastSrcSamples[ch] * (1 - frac) + curr[ch] * frac;
            }
          } else {
            const i1 = Math.min(sEnd - 1, i0 + 1);
            mixAt(i0, curr);
            for (let ch = 0; ch < targetCh; ch++) {
              const s1 = targetCh === 1 ? (srcCh >= 2 ? 0.5 * (planes[0][i1] + planes[1][i1]) : planes[0][i1]) : ch === 0 ? planes[0][i1] : (srcCh >= 2 ? planes[1][i1] : planes[0][i1]);
              tmpOut[ch] = curr[ch] * (1 - frac) + s1 * frac;
            }
          }
          pushSample(tmpOut);
          srcPhase += step;
        }
        srcPhase -= sEnd - sStart;
        mixAt(sEnd - 1, lastSrcSamples);
      }
    } finally {
      ad.close();
    }
  };

  let decodeFailed = false;
  const decoder = new AudioDecoder({
    output: processDecoded,
    error: () => {
      decodeFailed = true;
    },
  });

  try {
    decoder.configure(decCfg);
    const reader = new BlobRangeReader(params.file, 2 * 1024 * 1024);
    const padStartUs = Math.max(0, params.startTimeUs - 200_000); // small pre-roll for codec priming

    for (const sample of params.audio.samples) {
      if (params.isAborted() || fatalErr || decodeFailed) break;
      const sEnd = sample.ptsUs + sample.durUs;
      if (sEnd < padStartUs) continue;
      if (sample.ptsUs > params.endTimeUs + 50_000) break;

      const data = await reader.readCopy(sample.offset, sample.size);
      if (!data.byteLength) continue;
      decoder.decode(
        new EncodedAudioChunk({
          type: sample.key ? "key" : "delta",
          timestamp: Math.max(0, sample.ptsUs),
          duration: Math.max(1, sample.durUs),
          data,
        })
      );
      if (encoder.encodeQueueSize > 32) {
        await waitForAudioEncoderQueue(encoder, 16, params.isAborted);
      }
      if (decoder.decodeQueueSize > 64) {
        await new Promise<void>((r) => setTimeout(r, 4));
      }
    }

    if (!params.isAborted() && !decodeFailed && decoder.state === "configured") {
      await decoder.flush();
    }
    if (!params.isAborted() && !fatalErr && ringFill > 0) {
      // Zero-pad final partial frame cleanly for AAC/Opus
      for (let ch = 0; ch < targetCh; ch++) ring[ch].fill(0, ringFill);
      emitChunk(frameSize);
    }
    if (!params.isAborted() && !fatalErr && encoder.state === "configured") {
      await encoder.flush();
    }
    return totalOutFrames > 0 && !fatalErr;
  } catch {
    return false;
  } finally {
    try {
      if (decoder.state !== "closed") decoder.close();
    } catch {
      // Ignore
    }
    try {
      if (encoder.state !== "closed") encoder.close();
    } catch {
      // Ignore
    }
  }
}

async function runSingleDemuxEncodePass(params: {
  file: File;
  demuxed: DemuxedMedia;
  plan: CompressionPlan;
  options: VideoTranscodeOptions;
  candidate: SelectedWebCodecsConfig;
  startTime: number;
  endTime: number;
  clipDuration: number;
  inWorker: boolean;
  onProgress: (p: VideoTranscodeProgress) => void;
  isAborted: () => boolean;
}): Promise<CoreTranscodeOutput> {
  const { file, demuxed, plan, options, candidate, startTime, endTime, clipDuration, inWorker, onProgress, isAborted } = params;
  const vTrack = demuxed.video!;
  const channels = options.audioChannels === "mono" ? 1 : 2;
  const startTimeUs = Math.round(startTime * 1_000_000);
  const endTimeUs = Math.round(endTime * 1_000_000);
  const combinedRotation = (((vTrack.rotation || 0) + (options.rotation || 0)) % 360) as VideoRotation;

  const transformOpts: FrameTransformOptions = {
    rotation: combinedRotation,
    flipH: options.flipH,
    flipV: options.flipV,
    fit: options.fit,
    deinterlace: options.deinterlace,
    denoise: options.denoise,
  };

  const zeroCopyEligible = canZeroCopyPassThrough(vTrack.width, vTrack.height, plan.width, plan.height, transformOpts);
  const motionMode = options.motionMode || "cadence";

  // Check if source decoder supports this video stream BEFORE allocating encoder resources
  const decCfg: VideoDecoderConfig = {
    codec: vTrack.codec,
    codedWidth: vTrack.width,
    codedHeight: vTrack.height,
    ...(vTrack.description ? { description: vTrack.description } : {}),
  };
  const decSupport = await VideoDecoder.isConfigSupported(decCfg);
  if (!decSupport?.supported) {
    throw new Error(`DECODER_UNSUPPORTED:${vTrack.codec}`);
  }

  const muxer =
    candidate.effectiveFormat === "mp4"
      ? new FastStartMp4Muxer({
          width: plan.width,
          height: plan.height,
          fps: plan.fps,
          fpsNum: plan.fpsNum,
          fpsDen: plan.fpsDen,
          fpsMode: options.fpsMode,
          videoCodec: candidate.effectiveCodec === "h265" ? "h265" : "h264",
          audioSampleRate: 48000,
          audioBitrate: plan.audioBitrateBps || 128000,
          audioChannels: channels,
        })
      : new WebmMuxer({
          width: plan.width,
          height: plan.height,
          fps: plan.fps,
          fpsNum: plan.fpsNum,
          fpsDen: plan.fpsDen,
          videoCodec: candidate.effectiveCodec,
          audioSampleRate: 48000,
          audioChannels: channels,
        });

  let encoderError: unknown = null;
  let decoderError: unknown = null;

  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => {
      encoderError = e;
    },
  });

  const decodedQueue: VideoFrame[] = [];
  let flushWaiters: Array<() => void> = [];
  const notifyFrame = () => {
    const waiters = flushWaiters;
    flushWaiters = [];
    for (const w of waiters) w();
  };

  const videoDecoder = new VideoDecoder({
    output: (frame) => {
      decodedQueue.push(frame);
      notifyFrame();
    },
    error: (e) => {
      decoderError = e;
      notifyFrame();
    },
  });

  const processorRef: { current: VideoFrameProcessor | null } = {
    current: zeroCopyEligible && motionMode !== "blend" ? null : new VideoFrameProcessor(plan.width, plan.height, transformOpts),
  };

  let prevFrame: VideoFrame | null = null;
  let currFrame: VideoFrame | null = null;
  let prevTsUs = 0;
  let currTsUs = 0;

  try {
    videoEncoder.configure(candidate.videoConfig);
    videoDecoder.configure(decSupport.config || decCfg);

    const isHuge = plan.width >= 7000 || plan.height >= 4000;
    const is4k = plan.width >= 3800 || plan.height >= 2100;
    const maxDecodeQueue = isHuge ? 3 : is4k ? 6 : 12;
    const maxEncodeQueue = isHuge ? 3 : is4k ? 6 : 12;

    // Locate nearest preceding keyframe at or before startTimeUs so decoding starts cleanly!
    const samples = vTrack.samples;
    let startIdx = 0;
    for (let i = 0; i < samples.length; i++) {
      if (samples[i].key && samples[i].ptsUs <= startTimeUs) {
        startIdx = i;
      }
      if (samples[i].dtsUs > startTimeUs + 5_000_000) break;
    }

    const reader = new BlobRangeReader(file, isHuge ? 8 * 1024 * 1024 : 4 * 1024 * 1024);
    let feedIdx = startIdx;
    let feedDone = false;
    let pumping = false;
    let flushPromise: Promise<void> | null = null;
    let flushFinished = false;
    const feedStopUs = endTimeUs + 250_000; // small lookahead for exact CFR end & blending

    const pumpDecoder = async () => {
      if (pumping || feedDone || decoderError || isAborted()) return;
      pumping = true;
      try {
        while (
          !feedDone &&
          !decoderError &&
          !isAborted() &&
          decodedQueue.length + videoDecoder.decodeQueueSize < maxDecodeQueue
        ) {
          if (
            feedIdx >= samples.length ||
            (feedIdx > startIdx && samples[feedIdx].ptsUs > feedStopUs && samples[feedIdx].dtsUs > feedStopUs)
          ) {
            feedDone = true;
            if (videoDecoder.state === "configured") {
              flushPromise = videoDecoder.flush().then(
                () => {
                  flushFinished = true;
                  notifyFrame();
                },
                (e) => {
                  decoderError = e;
                  flushFinished = true;
                  notifyFrame();
                }
              );
            } else {
              flushFinished = true;
            }
            break;
          }
          const s = samples[feedIdx++];
          const payload = await reader.readCopy(s.offset, s.size);
          if (isAborted() || decoderError) break;
          if (payload.byteLength === 0) continue;
          videoDecoder.decode(
            new EncodedVideoChunk({
              type: s.key ? "key" : "delta",
              timestamp: s.ptsUs,
              duration: Math.max(1, s.durUs),
              data: payload,
            })
          );
        }
      } catch (e) {
        decoderError = e;
        notifyFrame();
      } finally {
        pumping = false;
      }
    };

    const pullNextFrame = async (): Promise<VideoFrame | null> => {
      while (decodedQueue.length === 0) {
        if (isAborted() || decoderError) return null;
        if (!feedDone) {
          await pumpDecoder();
          if (decodedQueue.length > 0) break;
        }
        if (feedDone && (flushFinished || !flushPromise)) {
          return null;
        }
        await new Promise<void>((resolve) => {
          flushWaiters.push(resolve);
          setTimeout(resolve, 100);
        });
      }
      const fr = decodedQueue.shift() || null;
      // Keep decoder pipeline fed ahead
      if (!feedDone && decodedQueue.length + videoDecoder.decodeQueueSize < maxDecodeQueue) {
        void pumpDecoder();
      }
      return fr;
    };

    const startWall = performance.now();
    const keyInterval = Math.max(1, Math.round(plan.fps * 2));
    let encodedCount = 0;
    let lastProgressAt = 0;

    const encodePreparedFrame = async (
      srcFrame: VideoFrame,
      blendPrev: VideoFrame | null,
      blendAlpha: number,
      outTsUs: number,
      outDurUs: number,
      isKey: boolean
    ) => {
      if (isAborted()) throw new Error("Compression cancelled.");
      if (encoderError) throw encoderError;
      if (decoderError) throw decoderError;

      await waitForEncoderQueue(videoEncoder, maxEncodeQueue, isAborted);
      if (isAborted()) throw new Error("Compression cancelled.");
      if (encoderError) throw encoderError;

      let outFrame: VideoFrame;
      const srcDispW = srcFrame.displayWidth || vTrack.width;
      const srcDispH = srcFrame.displayHeight || vTrack.height;
      const canDirect =
        zeroCopyEligible &&
        !blendPrev &&
        srcDispW === plan.width &&
        srcDispH === plan.height;

      if (canDirect) {
        outFrame = new VideoFrame(srcFrame, { timestamp: outTsUs, duration: outDurUs });
      } else {
        if (!processorRef.current) {
          processorRef.current = new VideoFrameProcessor(plan.width, plan.height, transformOpts);
        }
        const rendered =
          blendPrev && blendAlpha > 0.04 && blendAlpha < 0.96
            ? processorRef.current.renderBlended(blendPrev, srcFrame, srcDispW, srcDispH, blendAlpha)
            : processorRef.current.renderSingle(srcFrame, srcDispW, srcDispH);
        outFrame = new VideoFrame(rendered as CanvasImageSource, { timestamp: outTsUs, duration: outDurUs });
      }

      try {
        videoEncoder.encode(outFrame, { keyFrame: isKey });
      } finally {
        outFrame.close();
      }
      encodedCount++;
    };

    const reportProgress = (doneUnits: number, totalUnits: number, force = false) => {
      const now = performance.now();
      if (!force && now - lastProgressAt < 80) return;
      lastProgressAt = now;
      const elapsed = Math.max(0.001, (now - startWall) / 1000);
      const pct = Math.min(97, Math.max(2, Math.round((doneUnits / Math.max(1, totalUnits)) * 95)));
      const encTimeSec = (doneUnits / Math.max(1, totalUnits)) * clipDuration;
      onProgress({
        progress: pct,
        currentTime: startTime + encTimeSec,
        currentFrame: encodedCount,
        totalFrames: totalUnits,
        fps: (encodedCount / elapsed).toFixed(1),
        speed: `${(encTimeSec / elapsed).toFixed(2)}x`,
        elapsedSeconds: elapsed,
        remainingSeconds: pct > 3 ? Math.max(0, (elapsed / pct) * (100 - pct)) : clipDuration,
        stage: `${candidate.effectiveFormat.toUpperCase()} ${candidate.effectiveCodec.toUpperCase()} L${candidate.level} (${
          candidate.isHardware ? "WebCodecs GPU" : "WebCodecs SW"
        } • Exact ${options.fpsMode.toUpperCase()})…`,
      });
    };

    const totalOutFrames = Math.max(1, Math.round((clipDuration * plan.fpsNum) / plan.fpsDen));

    if (options.fpsMode === "cfr") {
      // Prime decoder until we reach startTimeUs
      let first = await pullNextFrame();
      while (first) {
        if (first.timestamp >= startTimeUs) {
          currFrame = first;
          currTsUs = first.timestamp;
          break;
        }
        if (prevFrame) prevFrame.close();
        prevFrame = first;
        prevTsUs = first.timestamp;
        first = await pullNextFrame();
      }
      if (!currFrame && prevFrame) {
        currFrame = prevFrame;
        currTsUs = prevTsUs;
        prevFrame = null;
      }
      if (!currFrame) {
        throw new Error("Could not decode any video frames inside the selected trim range.");
      }

      // Emit mathematically exact CFR frames: t_k = (k * fpsDen * 1_000_000) / fpsNum
      for (let k = 0; k < totalOutFrames; k++) {
        if (isAborted()) throw new Error("Compression cancelled.");
        const relTargetUs = (k * plan.fpsDen * 1_000_000) / plan.fpsNum;
        const absTargetUs = startTimeUs + relTargetUs;
        const outTsUs = Math.round(relTargetUs);
        const nextTsUs = Math.round(((k + 1) * plan.fpsDen * 1_000_000) / plan.fpsNum);
        const outDurUs = Math.max(1, nextTsUs - outTsUs);

        // Advance decoder window until currTsUs >= absTargetUs (or EOF)
        while (currTsUs < absTargetUs) {
          const nxt = await pullNextFrame();
          if (!nxt) break;
          if (prevFrame && prevFrame !== currFrame) prevFrame.close();
          prevFrame = currFrame;
          prevTsUs = currTsUs;
          currFrame = nxt;
          currTsUs = nxt.timestamp;
        }

        let pick = currFrame;
        let blendPrev: VideoFrame | null = null;
        let alpha = 0;

        if (prevFrame && prevFrame !== currFrame && prevTsUs <= absTargetUs && absTargetUs <= currTsUs) {
          const span = currTsUs - prevTsUs;
          if (span > 0) {
            alpha = (absTargetUs - prevTsUs) / span;
            if (motionMode === "blend" && alpha > 0.04 && alpha < 0.96) {
              blendPrev = prevFrame;
              pick = currFrame;
            } else {
              pick = alpha < 0.5 ? prevFrame : currFrame;
            }
          }
        }

        await encodePreparedFrame(pick, blendPrev, alpha, outTsUs, outDurUs, k % keyInterval === 0);
        reportProgress(k + 1, totalOutFrames);
        if (!inWorker && k % 2 === 0) await yieldToEventLoop(false);
      }
    } else {
      // VFR mode: preserve exact source timestamps (or cap peak framerate when target FPS specified)
      const minStepUs =
        options.fpsOption === "source" ? 0 : Math.round((0.92 * plan.fpsDen * 1_000_000) / plan.fpsNum);
      let firstTsUs = -1;
      let lastEmittedUs = -1;
      const estimatedTotal = Math.max(1, Math.round(clipDuration * Math.min(vTrack.fps, plan.fps)));

      let fr = await pullNextFrame();
      while (fr) {
        if (isAborted()) throw new Error("Compression cancelled.");
        const ts = fr.timestamp;
        if (ts >= startTimeUs && ts <= endTimeUs) {
          if (firstTsUs < 0) firstTsUs = ts;
          const relUs = Math.max(0, ts - firstTsUs);
          if (lastEmittedUs < 0 || relUs - lastEmittedUs >= minStepUs) {
            const durUs = Math.max(1000, fr.duration || Math.round((plan.fpsDen * 1_000_000) / plan.fpsNum));
            const outTsUs = lastEmittedUs >= 0 ? Math.max(lastEmittedUs + 1, relUs) : 0;
            await encodePreparedFrame(fr, null, 0, outTsUs, durUs, encodedCount % keyInterval === 0);
            lastEmittedUs = outTsUs;
            reportProgress(encodedCount, Math.max(encodedCount + 1, estimatedTotal));
            if (!inWorker && encodedCount % 2 === 0) await yieldToEventLoop(false);
          }
        }
        fr.close();
        if (ts > endTimeUs) break;
        fr = await pullNextFrame();
      }
    }

    if (decoderError) throw decoderError;
    if (encoderError) throw encoderError;
    if (videoEncoder.state === "configured") {
      await videoEncoder.flush();
    }
    if (encoderError) throw encoderError;
    if (encodedCount === 0) {
      throw new Error("No video frames were encoded.");
    }

    // Offline audio transcode (sample-accurate, 0ms drift, zero real-time jitter!)
    let fallbackNote = candidate.fallbackNote;
    if (!plan.muteAudio && demuxed.audio && candidate.audioConfig) {
      onProgress({
        progress: 96,
        currentTime: endTime,
        currentFrame: encodedCount,
        totalFrames: encodedCount,
        fps: ((encodedCount / Math.max(0.001, (performance.now() - startWall) / 1000))).toFixed(1),
        speed: "Audio",
        elapsedSeconds: (performance.now() - startWall) / 1000,
        remainingSeconds: 0.5,
        stage: `Encoding sample-accurate ${candidate.effectiveFormat === "mp4" ? "AAC" : "Opus"} audio track…`,
      });
      const okAudio = await transcodeAudioTrack({
        file,
        audio: demuxed.audio,
        audioConfig: candidate.audioConfig,
        effectiveFormat: candidate.effectiveFormat,
        channels,
        volume: options.audioVolume,
        startTimeUs,
        endTimeUs,
        onEncodedChunk: (c, m) => muxer.addAudioChunk(c, m),
        isAborted,
      });
      if (!okAudio && !isAborted()) {
        const audioNote = `Source audio codec (${demuxed.audio.codecLabel}) could not be decoded natively in this browser; output contains video only.`;
        fallbackNote = fallbackNote ? `${fallbackNote} ${audioNote}` : audioNote;
      }
    }

    if (isAborted()) throw new Error("Compression cancelled.");

    onProgress({
      progress: 99,
      currentTime: endTime,
      currentFrame: encodedCount,
      totalFrames: encodedCount,
      fps: (encodedCount / Math.max(0.001, (performance.now() - startWall) / 1000)).toFixed(1),
      speed: "Mux",
      elapsedSeconds: (performance.now() - startWall) / 1000,
      remainingSeconds: 0.1,
      stage: `Finalizing FastStart ${candidate.effectiveFormat.toUpperCase()} container…`,
    });

    const blob = muxer.finalize();
    return {
      blob,
      format: candidate.effectiveFormat,
      codec: candidate.effectiveCodec,
      level: candidate.level,
      width: plan.width,
      height: plan.height,
      fps: plan.fps,
      fpsMode: options.fpsMode,
      duration: options.fpsMode === "cfr" ? (encodedCount * plan.fpsDen) / plan.fpsNum : clipDuration,
      frameCount: encodedCount,
      droppedFrames: 0,
      engineUsed: candidate.isHardware ? "webcodecs-gpu" : "webcodecs-sw",
      pipeline: "webcodecs-demux",
      fallbackNote,
    };
  } finally {
    if (prevFrame) {
      try { prevFrame.close(); } catch { /* ignore */ }
    }
    if (currFrame && currFrame !== prevFrame) {
      try { currFrame.close(); } catch { /* ignore */ }
    }
    while (decodedQueue.length > 0) {
      try { decodedQueue.shift()?.close(); } catch { /* ignore */ }
    }
    processorRef.current?.dispose();
    try {
      if (videoDecoder.state !== "closed") videoDecoder.close();
    } catch { /* ignore */ }
    try {
      if (videoEncoder.state !== "closed") videoEncoder.close();
    } catch { /* ignore */ }
  }
}

/**
 * Full offline demux -> WebCodecs decode -> frame-exact encode -> mux entry point.
 * Automatically tries every compatible WebCodecs candidate (GPU -> SW -> fallback codec)
 * so hardware surface limits (e.g. 8K H.264) recover cleanly without losing resolution/FPS!
 */
export async function transcodeDemuxedOffline(params: {
  file: File;
  options: VideoTranscodeOptions;
  sourceFps: number;
  sourceBitrateBps: number;
  durationFallback: number;
  inWorker: boolean;
  onProgress: (p: VideoTranscodeProgress) => void;
  isAborted: () => boolean;
}): Promise<CoreTranscodeOutput> {
  const { file, options, inWorker, onProgress, isAborted } = params;

  if (typeof VideoDecoder === "undefined" || typeof VideoEncoder === "undefined") {
    throw new Error("WEBCODECS_UNAVAILABLE");
  }

  onProgress({
    progress: 1,
    currentTime: options.startTime || 0,
    currentFrame: 0,
    totalFrames: 1,
    fps: "0",
    speed: "0x",
    elapsedSeconds: 0,
    remainingSeconds: 0,
    stage: "Parsing container index for frame-exact offline decode…",
  });

  const demuxed = await demuxVideoFile(file);
  if (!demuxed?.video) {
    throw new Error("DEMUX_UNAVAILABLE");
  }

  const vTrack = demuxed.video;
  const isQuarter = vTrack.rotation === 90 || vTrack.rotation === 270;
  const displaySrcW = isQuarter ? vTrack.height : vTrack.width;
  const displaySrcH = isQuarter ? vTrack.width : vTrack.height;
  const totalDur = Math.max(demuxed.durationSec, params.durationFallback || 0.25);

  const startTime = Math.max(0, Math.min(options.startTime || 0, Math.max(0, totalDur - 0.1)));
  const endTime = options.endTime > startTime ? Math.min(totalDur, options.endTime) : totalDur;
  const clipDuration = Math.max(0.1, endTime - startTime);

  const plan = calculateCompressionPlan({
    srcWidth: displaySrcW,
    srcHeight: displaySrcH,
    sourceBitrateBps: params.sourceBitrateBps || Math.round((file.size * 8) / Math.max(0.25, totalDur)),
    sourceFps: vTrack.fps || params.sourceFps || 30,
    duration: clipDuration,
    resolution: options.resolution,
    fpsOption: options.fpsOption,
    qualityMode: options.qualityMode,
    targetSizeMB: options.targetSizeMB,
    crf: options.crf,
    bitrateMbps: options.bitrateMbps,
    adaptiveScale: options.adaptiveScale,
    rotation: options.rotation,
    audioBitrateOption: options.audioBitrateOption,
    codec: options.codec,
  });

  const candidates = await selectWebCodecsCandidates({
    format: options.format,
    codec: options.codec,
    width: plan.width,
    height: plan.height,
    videoBps: plan.videoBitrateBps,
    fps: plan.fps,
    bitrateMode: options.qualityMode === "crf" ? "variable" : "constant",
    encoderPreset: options.encoderPreset,
    wantAudio: !plan.muteAudio && Boolean(demuxed.audio),
    audioBps: plan.audioBitrateBps,
    channels: options.audioChannels === "mono" ? 1 : 2,
    preference: options.enginePreference,
  });

  if (!candidates.length) {
    throw new Error("ENCODER_UNAVAILABLE");
  }

  let lastError: unknown = null;
  for (const candidate of candidates) {
    if (isAborted()) throw new Error("Compression cancelled.");
    try {
      return await runSingleDemuxEncodePass({
        file,
        demuxed,
        plan,
        options,
        candidate,
        startTime,
        endTime,
        clipDuration,
        inWorker,
        onProgress,
        isAborted,
      });
    } catch (err) {
      if (isAborted()) throw err;
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.startsWith("DECODER_UNSUPPORTED:")) {
        throw err; // Same source decoder won't succeed with a different encoder; fall back to seek decoder!
      }
      lastError = err;
    }
  }

  throw lastError || new Error("ENCODER_UNAVAILABLE");
}
