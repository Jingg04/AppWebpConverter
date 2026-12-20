import { calculateCompressionPlan, resolveCodecLevels } from "@/lib/video/presets";
import { FastStartMp4Muxer, WebmMuxer, fixWebmDuration } from "@/lib/video/muxers";
import { getBaseName, sanitizeFilename } from "@/lib/utils";
import type {
  VideoCapabilityReport,
  VideoMetadata,
  VideoTranscodeOptions,
  VideoTranscodeProgress,
  VideoTranscodeResult,
} from "@/types";

function drawTransformedFrame(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  srcWidth: number,
  srcHeight: number,
  outWidth: number,
  outHeight: number,
  options: Pick<VideoTranscodeOptions, "rotation" | "flipH" | "flipV" | "fit">
) {
  ctx.save();
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, outWidth, outHeight);

  const rot = options.rotation || 0;
  const isQuarter = rot === 90 || rot === 270;
  const effW = isQuarter ? srcHeight : srcWidth;
  const effH = isQuarter ? srcWidth : srcHeight;
  const srcAspect = effW / Math.max(1, effH);
  const dstAspect = outWidth / Math.max(1, outHeight);

  let drawW = outWidth;
  let drawH = outHeight;
  if (options.fit === "cover") {
    if (srcAspect > dstAspect) {
      drawH = outHeight;
      drawW = outHeight * srcAspect;
    } else {
      drawW = outWidth;
      drawH = outWidth / srcAspect;
    }
  } else if (Math.abs(srcAspect - dstAspect) > 0.01) {
    if (srcAspect > dstAspect) {
      drawW = outWidth;
      drawH = outWidth / srcAspect;
    } else {
      drawH = outHeight;
      drawW = outHeight * srcAspect;
    }
  }

  const unrotW = isQuarter ? drawH : drawW;
  const unrotH = isQuarter ? drawW : drawH;

  ctx.translate(outWidth / 2, outHeight / 2);
  if (rot !== 0) ctx.rotate((rot * Math.PI) / 180);
  if (options.flipH || options.flipV) {
    ctx.scale(options.flipH ? -1 : 1, options.flipV ? -1 : 1);
  }
  ctx.drawImage(video, -unrotW / 2, -unrotH / 2, unrotW, unrotH);
  ctx.restore();
}

function getBestMediaRecorderMime(format: "webm" | "mp4", codec: string): string {
  if (typeof MediaRecorder === "undefined") {
    return format === "mp4" ? "video/mp4" : "video/webm";
  }
  if (format === "mp4") {
    for (const m of ["video/mp4;codecs=avc1,opus", "video/mp4;codecs=avc1", "video/mp4"]) {
      if (MediaRecorder.isTypeSupported(m)) return m;
    }
  }
  const webmCandidates =
    codec === "av1"
      ? ["video/webm;codecs=av01.0.12M.08,opus", "video/webm;codecs=vp9,opus", "video/webm"]
      : ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp9", "video/webm;codecs=vp8,opus", "video/webm"];
  for (const m of webmCandidates) {
    if (MediaRecorder.isTypeSupported(m)) return m;
  }
  return "video/webm";
}

function buildCodecCandidates(
  format: "webm" | "mp4",
  codec: "vp9" | "h264" | "h265" | "av1",
  width: number,
  height: number,
  fps: number
): string[] {
  const levels = resolveCodecLevels(width, height, fps);
  if (codec === "h265") {
    return [
      levels.hevcCodec,
      levels.hevcCodec.replace("hvc1", "hev1"),
      "hvc1.1.6.L183.B0",
      "hvc1.1.6.L180.B0",
      "hvc1.1.6.L156.B0",
      "hvc1.1.6.L153.B0",
      "hvc1.1.6.L123.B0",
    ];
  }
  if (codec === "av1") {
    return [
      levels.av1Codec,
      "av01.0.17M.08",
      "av01.0.13M.08",
      "av01.0.12M.08",
      "av01.0.08M.08",
    ];
  }
  if (format === "mp4" || codec === "h264") {
    return [
      levels.h264Codec,
      "avc1.64003E",
      "avc1.64003D",
      "avc1.64003C",
      "avc1.640034",
      "avc1.640033",
      "avc1.64002A",
      "avc1.640028",
      "avc1.4D401F",
    ];
  }
  return [
    levels.vp9Codec,
    "vp09.00.62.08",
    "vp09.00.61.08",
    "vp09.00.60.08",
    "vp09.00.52.08",
    "vp09.00.51.08",
    "vp09.00.50.08",
    "vp09.00.41.08",
    "vp09.00.31.08",
    "vp8",
  ];
}

export async function probeVideoCapabilities(
  width: number,
  height: number,
  fps: number,
  codec: "vp9" | "h264" | "h265" | "av1"
): Promise<VideoCapabilityReport> {
  const levels = resolveCodecLevels(width, height, fps);
  const format: "webm" | "mp4" = codec === "vp9" || codec === "av1" ? "webm" : "mp4";
  const mediaRecorderSupported = typeof MediaRecorder !== "undefined";

  let webCodecsHardware = false;
  let webCodecsSoftware = false;

  if (typeof window !== "undefined" && typeof VideoEncoder !== "undefined") {
    const candidates = Array.from(new Set(buildCodecCandidates(format, codec, width, height, fps))).slice(0, 5);
    const bitrate = Math.min(200_000_000, Math.max(6_000_000, Math.round((width * height * fps) / 20)));

    for (const c of candidates) {
      try {
        const hw = await VideoEncoder.isConfigSupported({
          codec: c,
          width,
          height,
          bitrate,
          framerate: fps,
          hardwareAcceleration: "prefer-hardware",
          ...(c.startsWith("avc1") ? { avc: { format: "avc" } } : {}),
          ...(c.startsWith("hvc1") || c.startsWith("hev1") ? { hevc: { format: "hevc" } } : {}),
        } as VideoEncoderConfig);
        if (hw?.supported) {
          webCodecsHardware = true;
          break;
        }
      } catch {
        // Continue checking
      }
    }

    if (!webCodecsHardware) {
      for (const c of candidates) {
        try {
          const sw = await VideoEncoder.isConfigSupported({
            codec: c,
            width,
            height,
            bitrate,
            framerate: fps,
            hardwareAcceleration: "prefer-software",
            ...(c.startsWith("avc1") ? { avc: { format: "avc" } } : {}),
            ...(c.startsWith("hvc1") || c.startsWith("hev1") ? { hevc: { format: "hevc" } } : {}),
          } as VideoEncoderConfig);
          if (sw?.supported) {
            webCodecsSoftware = true;
            break;
          }
        } catch {
          // Continue checking
        }
      }
    }
  }

  let summary = "Browser MediaRecorder Ready";
  let warning: string | undefined;

  if (webCodecsHardware) {
    summary = `WebCodecs GPU Ready • ${width}×${height} @ ${fps}fps`;
  } else if (webCodecsSoftware) {
    summary = `WebCodecs Software Ready • ${width}×${height} @ ${fps}fps`;
  } else if (!mediaRecorderSupported) {
    warning = "This browser does not expose WebCodecs or MediaRecorder encoding. Use the HandBrake 1.11 JSON Preset or CLI export.";
  } else {
    warning = `Direct ${codec.toUpperCase()} L${
      codec === "h264" ? levels.h264 : codec === "h265" ? levels.hevc : codec === "av1" ? levels.av1 : levels.vp9
    } WebCodecs encoding is unavailable at ${width}×${height} @ ${fps}fps in this browser; fallback encoding or HandBrake 1.11 desktop export will be used.`;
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
  };
}

async function selectWebCodecsConfig(params: {
  format: "webm" | "mp4";
  codec: "vp9" | "h264" | "h265" | "av1";
  width: number;
  height: number;
  videoBps: number;
  fps: number;
  bitrateMode: "constant" | "variable";
  wantAudio: boolean;
  audioBps: number;
  channels: number;
  preference: VideoTranscodeOptions["enginePreference"];
}): Promise<{
  videoConfig: VideoEncoderConfig;
  audioConfig: AudioEncoderConfig | null;
  effectiveFormat: "webm" | "mp4";
  effectiveCodec: string;
  level: string;
  isHardware: boolean;
  fallbackNote?: string;
} | null> {
  if (typeof VideoEncoder === "undefined") return null;

  const levels = resolveCodecLevels(params.width, params.height, params.fps);
  const hwModes: HardwareAcceleration[] =
    params.preference === "webcodecs-sw"
      ? ["prefer-software", "no-preference"]
      : params.preference === "webcodecs-hw"
      ? ["prefer-hardware", "no-preference"]
      : ["prefer-hardware", "no-preference", "prefer-software"];
  const bmModes: VideoEncoderBitrateMode[] =
    params.bitrateMode === "constant" ? ["constant", "variable"] : ["variable", "constant"];

  const tryEncodeSet = async (format: "webm" | "mp4", codec: "vp9" | "h264" | "h265" | "av1") => {
    const candidates = Array.from(new Set(buildCodecCandidates(format, codec, params.width, params.height, params.fps)));
    for (const c of candidates) {
      for (const bm of bmModes) {
        for (const hw of hwModes) {
          const cfg: Record<string, unknown> = {
            codec: c,
            width: params.width,
            height: params.height,
            bitrate: params.videoBps,
            framerate: params.fps,
            bitrateMode: bm,
            latencyMode: "quality",
            hardwareAcceleration: hw,
          };
          if (c.startsWith("avc1")) cfg.avc = { format: "avc" };
          if (c.startsWith("hvc1") || c.startsWith("hev1")) cfg.hevc = { format: "hevc" };
          try {
            const sup = await VideoEncoder.isConfigSupported(cfg as unknown as VideoEncoderConfig);
            if (sup?.supported) {
              return { config: (sup.config || cfg) as VideoEncoderConfig, isHardware: hw === "prefer-hardware" };
            }
          } catch {
            // Try next candidate
          }
        }
      }
    }
    return null;
  };

  let effectiveFormat = params.format;
  let fallbackNote: string | undefined;
  let matched = await tryEncodeSet(params.format, params.codec);

  // Clean fallback: H.265 -> H.264 MP4 when GPU/OS doesn't expose HEVC WebCodecs encode
  if (!matched && params.codec === "h265") {
    matched = await tryEncodeSet("mp4", "h264");
    if (matched) {
      effectiveFormat = "mp4";
      fallbackNote = "H.265 encoding is unavailable in this browser; encoded using WebCodecs H.264 MP4 instead.";
    }
  }
  // Clean fallback: AV1 -> VP9 WebM when browser lacks AV1 WebCodecs encode
  if (!matched && params.codec === "av1") {
    matched = await tryEncodeSet("webm", "vp9");
    if (matched) {
      effectiveFormat = "webm";
      fallbackNote = "AV1 encoding is unavailable in this browser; encoded using WebCodecs VP9 WebM instead.";
    }
  }
  if (!matched) return null;

  let audioConfig: AudioEncoderConfig | null = null;
  if (params.wantAudio && typeof AudioEncoder !== "undefined") {
    const aCodec = effectiveFormat === "mp4" ? "mp4a.40.2" : "opus";
    try {
      const sup = await AudioEncoder.isConfigSupported({
        codec: aCodec,
        sampleRate: 48000,
        numberOfChannels: params.channels,
        bitrate: Math.max(24000, params.audioBps || 128000),
      });
      if (sup?.supported) audioConfig = sup.config || null;
    } catch {
      // Non-fatal; proceed with video track if audio codec missing
    }
  }

  const effectiveCodec = matched.config.codec.startsWith("avc1")
    ? "h264"
    : matched.config.codec.startsWith("hvc1") || matched.config.codec.startsWith("hev1")
    ? "h265"
    : matched.config.codec.startsWith("av01")
    ? "av1"
    : matched.config.codec.startsWith("vp8")
    ? "vp8"
    : "vp9";

  const level =
    effectiveCodec === "h264"
      ? levels.h264
      : effectiveCodec === "h265"
      ? levels.hevc
      : effectiveCodec === "av1"
      ? levels.av1
      : levels.vp9;

  return {
    videoConfig: matched.config,
    audioConfig,
    effectiveFormat,
    effectiveCodec,
    level,
    isHardware: matched.isHardware,
    fallbackNote,
  };
}

export class VideoTranscoderEngine {
  private sourceUrl: string | null = null;
  private metadata: VideoMetadata | null = null;
  private aborted = false;

  abort() {
    this.aborted = true;
  }

  dispose() {
    this.aborted = true;
    if (this.sourceUrl) {
      URL.revokeObjectURL(this.sourceUrl);
      this.sourceUrl = null;
    }
    this.metadata = null;
  }

  async loadFile(file: File): Promise<{ metadata: VideoMetadata; previewUrl: string }> {
    this.dispose();
    this.aborted = false;
    const url = URL.createObjectURL(file);
    this.sourceUrl = url;

    const video = document.createElement("video");
    video.preload = "metadata";
    video.playsInline = true;
    video.muted = true;
    video.src = url;

    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error("Timed out reading video metadata.")), 25000);
      video.onloadedmetadata = () => {
        clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        clearTimeout(timer);
        reject(new Error("Unsupported or unreadable video format in this browser."));
      };
    });

    if (!Number.isFinite(video.duration) || video.duration === 0) {
      await new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, 2500);
        const onReady = () => {
          if (Number.isFinite(video.duration) && video.duration > 0) {
            clearTimeout(timer);
            video.removeEventListener("durationchange", onReady);
            resolve();
          }
        };
        video.addEventListener("durationchange", onReady);
        try {
          video.currentTime = 1e9;
        } catch {
          clearTimeout(timer);
          resolve();
        }
      });
    }

    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1;
    const width = video.videoWidth || 1920;
    const height = video.videoHeight || 1080;
    const ext = (file.name.split(".").pop() || "mp4").toLowerCase();
    const bitrateBps = duration > 0 ? Math.round((file.size * 8) / duration) : 0;

    this.metadata = {
      name: file.name,
      extension: ext,
      size: file.size,
      duration,
      width,
      height,
      fps: width >= 3840 ? 60 : 30,
      codecLabel: ext === "webm" ? "VP9 / WebM" : ext === "mov" ? "MOV Video" : ext === "mkv" ? "MKV Video" : "MP4 Video",
      bitrateBps,
      bitrateKbps: Math.round(bitrateBps / 1000),
      previewAvailable: true,
    };

    video.src = "";
    video.load();
    return { metadata: this.metadata, previewUrl: url };
  }

  async transcode(
    options: VideoTranscodeOptions,
    onProgress: (p: VideoTranscodeProgress) => void
  ): Promise<VideoTranscodeResult> {
    if (!this.metadata || !this.sourceUrl) {
      throw new Error("Load a video file before starting compression.");
    }

    this.aborted = false;
    const meta = this.metadata;
    const startTime = Math.max(0, options.startTime || 0);
    const endTime = options.endTime > startTime ? Math.min(meta.duration, options.endTime) : meta.duration;
    const clipDuration = Math.max(0.25, endTime - startTime);

    const plan = calculateCompressionPlan({
      srcWidth: meta.width,
      srcHeight: meta.height,
      sourceBitrateBps: meta.bitrateBps,
      sourceFps: meta.fps,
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

    const totalFrames = Math.max(1, Math.round(clipDuration * plan.fps));

    onProgress({
      progress: 2,
      currentTime: startTime,
      currentFrame: 0,
      totalFrames,
      fps: "0",
      speed: "0x",
      elapsedSeconds: 0,
      remainingSeconds: clipDuration,
      stage: `Configuring WebCodecs ${plan.width}×${plan.height} @ ${plan.fps}fps…`,
    });

    const decoder = await this.createDecoderVideo(startTime);
    const wantAudio = !plan.muteAudio && decoder.hasAudio;

    // 1. Primary: Pure native browser WebCodecs (GPU hardware preferred, software fallback)
    try {
      const wc = await selectWebCodecsConfig({
        format: options.format,
        codec: options.codec,
        width: plan.width,
        height: plan.height,
        videoBps: plan.videoBitrateBps,
        fps: plan.fps,
        bitrateMode: options.qualityMode === "crf" ? "variable" : "constant",
        wantAudio,
        audioBps: plan.audioBitrateBps,
        channels: options.audioChannels === "mono" ? 1 : 2,
        preference: options.enginePreference,
      });

      if (wc) {
        const result = await this.runWebCodecs(
          decoder.el,
          meta,
          plan,
          options,
          wc,
          startTime,
          endTime,
          clipDuration,
          onProgress
        );
        this.cleanupVideo(decoder.el);
        return result;
      }
    } catch (err) {
      if (this.aborted) {
        this.cleanupVideo(decoder.el);
        throw err;
      }
    }

    // 2. Fallback: Native browser MediaRecorder + EBML duration patcher
    this.cleanupVideo(decoder.el);
    const fresh = await this.createDecoderVideo(startTime);
    try {
      return await this.runMediaRecorder(
        fresh.el,
        meta,
        plan,
        options,
        !plan.muteAudio && fresh.hasAudio,
        startTime,
        endTime,
        clipDuration,
        onProgress
      );
    } finally {
      this.cleanupVideo(fresh.el);
    }
  }

  private async createDecoderVideo(startTime: number): Promise<{ el: HTMLVideoElement; hasAudio: boolean }> {
    if (!this.sourceUrl) throw new Error("No source video loaded.");
    const el = document.createElement("video");
    el.preload = "auto";
    el.playsInline = true;
    el.muted = true;
    el.style.cssText = "position:fixed;top:0;left:0;width:2px;height:2px;opacity:0.001;pointer-events:none;z-index:-1;";
    document.body.appendChild(el);
    el.src = this.sourceUrl;

    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error("Timed out preparing video decoder.")), 25000);
      const onReady = () => {
        if (el.readyState >= 2) {
          clearTimeout(timer);
          el.removeEventListener("canplay", onReady);
          el.removeEventListener("loadeddata", onReady);
          resolve();
        }
      };
      el.addEventListener("canplay", onReady);
      el.addEventListener("loadeddata", onReady);
      el.addEventListener(
        "error",
        () => {
          clearTimeout(timer);
          reject(new Error("Failed to open video for encoding in this browser."));
        },
        { once: true }
      );
    });

    if (startTime > 0.02) {
      await new Promise<void>((res) => {
        const timer = window.setTimeout(res, 4000);
        el.addEventListener("seeked", () => { clearTimeout(timer); res(); }, { once: true });
        el.currentTime = startTime;
      });
    }

    const anyEl = el as HTMLVideoElement & {
      mozHasAudio?: boolean;
      audioTracks?: { length: number };
      captureStream?: () => MediaStream;
    };
    let hasAudio = false;
    if (typeof anyEl.mozHasAudio === "boolean") hasAudio = anyEl.mozHasAudio;
    else if (anyEl.audioTracks) hasAudio = anyEl.audioTracks.length > 0;
    else if (typeof anyEl.captureStream === "function") {
      try {
        const probe = anyEl.captureStream();
        hasAudio = probe.getAudioTracks().length > 0;
        probe.getTracks().forEach((t) => t.stop());
      } catch {
        hasAudio = true;
      }
    }

    return { el, hasAudio };
  }

  private cleanupVideo(el: HTMLVideoElement | null) {
    if (!el) return;
    try {
      el.pause();
      el.src = "";
      el.load();
    } catch {
      // Ignore
    }
    el.remove();
  }

  private async runWebCodecs(
    video: HTMLVideoElement,
    meta: VideoMetadata,
    plan: ReturnType<typeof calculateCompressionPlan>,
    options: VideoTranscodeOptions,
    wc: NonNullable<Awaited<ReturnType<typeof selectWebCodecsConfig>>>,
    startTime: number,
    endTime: number,
    clipDuration: number,
    onProgress: (p: VideoTranscodeProgress) => void
  ): Promise<VideoTranscodeResult> {
    const channels = options.audioChannels === "mono" ? 1 : 2;
    const muxer =
      wc.effectiveFormat === "mp4"
        ? new FastStartMp4Muxer({
            width: plan.width,
            height: plan.height,
            fps: plan.fps,
            videoCodec: wc.effectiveCodec === "h265" ? "h265" : "h264",
            audioBitrate: plan.audioBitrateBps || 128000,
            audioChannels: channels,
          })
        : new WebmMuxer({
            width: plan.width,
            height: plan.height,
            videoCodec: wc.effectiveCodec,
            audioChannels: channels,
          });

    let fatalError: unknown = null;
    const videoEncoder = new VideoEncoder({
      output: (chunk, m) => muxer.addVideoChunk(chunk, m),
      error: (e) => {
        fatalError = e;
      },
    });
    videoEncoder.configure(wc.videoConfig);

    let audioEncoder: AudioEncoder | null = null;
    let audioCtx: AudioContext | null = null;
    let audioStop = false;
    let totalAudioFrames = 0;

    if (wc.audioConfig && typeof AudioContext !== "undefined") {
      try {
        audioEncoder = new AudioEncoder({
          output: (chunk, m) => muxer.addAudioChunk(chunk, m),
          error: () => {
            // Non-fatal audio warning
          },
        });
        audioEncoder.configure(wc.audioConfig);

        audioCtx = new AudioContext({ sampleRate: 48000 });
        if (audioCtx.state === "suspended") await audioCtx.resume();
        video.muted = false;
        const src = audioCtx.createMediaElementSource(video);
        const gain = audioCtx.createGain();
        gain.gain.value = Math.max(0, Math.min(2, options.audioVolume));
        src.connect(gain);

        const ProcessorCtor = (window as unknown as {
          MediaStreamTrackProcessor?: new (init: { track: MediaStreamTrack }) => {
            readable: ReadableStream<AudioData>;
          };
        }).MediaStreamTrackProcessor;

        const dest = audioCtx.createMediaStreamDestination();
        gain.connect(dest);
        const track = dest.stream.getAudioTracks()[0];

        if (track && ProcessorCtor) {
          const reader = new ProcessorCtor({ track }).readable.getReader();
          void (async () => {
            try {
              while (!audioStop && !this.aborted) {
                const { value: ad, done } = await reader.read();
                if (done || !ad) break;
                if (audioStop || audioEncoder?.state !== "configured") {
                  ad.close();
                  break;
                }
                const chCount = ad.numberOfChannels || channels;
                const frames = ad.numberOfFrames;
                const sr = ad.sampleRate || 48000;
                const pcm = new Float32Array(frames * chCount);
                for (let ch = 0; ch < chCount; ch++) {
                  ad.copyTo(pcm.subarray(ch * frames, (ch + 1) * frames), {
                    planeIndex: ch,
                    format: "f32-planar",
                  });
                }
                const rebased = new AudioData({
                  format: "f32-planar",
                  sampleRate: sr,
                  numberOfFrames: frames,
                  numberOfChannels: chCount,
                  timestamp: Math.round((totalAudioFrames * 1_000_000) / sr),
                  data: pcm,
                });
                ad.close();
                totalAudioFrames += frames;
                try {
                  audioEncoder?.encode(rebased);
                } finally {
                  rebased.close();
                }
              }
            } catch {
              // Ignore teardown errors
            }
          })();
        }
      } catch {
        video.muted = true;
      }
    } else {
      video.muted = true;
    }

    const canvas = document.createElement("canvas");
    canvas.width = plan.width;
    canvas.height = plan.height;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("Canvas context unavailable.");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    const frameDurUs = Math.max(1000, Math.round(1_000_000 / plan.fps));
    const keyInterval = Math.max(1, Math.round(plan.fps * 2));
    const minStepSec = 0.85 / plan.fps;
    const maxQueueDepth = plan.width >= 3840 ? 4 : 10;
    const totalFrames = Math.max(1, Math.round(clipDuration * plan.fps));
    const startWall = performance.now();

    drawTransformedFrame(ctx, video, meta.width, meta.height, plan.width, plan.height, options);
    const vf0 = new VideoFrame(canvas, { timestamp: 0, duration: frameDurUs });
    videoEncoder.encode(vf0, { keyFrame: true });
    vf0.close();
    let encodedFrames = 1;
    let lastTsUs = 0;
    let lastMediaTime = startTime;

    return new Promise<VideoTranscodeResult>((resolve, reject) => {
      let finished = false;
      let ticker = 0;

      const finish = async () => {
        if (finished) return;
        finished = true;
        audioStop = true;
        clearInterval(ticker);
        try {
          video.pause();
        } catch {
          // Ignore
        }
        if (audioCtx) {
          try {
            await audioCtx.close();
          } catch {
            // Ignore
          }
        }
        if (this.aborted || fatalError) {
          if (videoEncoder.state !== "closed") videoEncoder.close();
          if (audioEncoder && audioEncoder.state !== "closed") audioEncoder.close();
          canvas.width = 0;
          canvas.height = 0;
          reject(this.aborted ? new Error("Compression cancelled.") : fatalError);
          return;
        }
        try {
          if (videoEncoder.state === "configured") {
            await videoEncoder.flush();
            videoEncoder.close();
          }
          if (audioEncoder && audioEncoder.state === "configured") {
            await audioEncoder.flush();
            audioEncoder.close();
          }
          canvas.width = 0;
          canvas.height = 0;
          const blob = muxer.finalize();
          resolve(
            this.buildResult({
              blob,
              meta,
              format: wc.effectiveFormat,
              codec: wc.effectiveCodec,
              level: wc.level,
              width: plan.width,
              height: plan.height,
              fps: plan.fps,
              duration: clipDuration,
              engineUsed: wc.isHardware ? "webcodecs-gpu" : "webcodecs-sw",
              fallbackNote: wc.fallbackNote,
            })
          );
        } catch (err) {
          reject(err);
        }
      };

      video.onended = () => void finish();
      const pollMs = Math.max(8, Math.round(1000 / Math.min(plan.fps, 120)));
      ticker = window.setInterval(() => {
        if (finished) return;
        if (this.aborted || fatalError || video.currentTime >= endTime - 0.015 || video.ended) {
          void finish();
          return;
        }
        if (video.currentTime - lastMediaTime >= minStepSec && videoEncoder.encodeQueueSize < maxQueueDepth) {
          drawTransformedFrame(ctx, video, meta.width, meta.height, plan.width, plan.height, options);
          const tsUs = Math.max(lastTsUs + 1000, Math.round((video.currentTime - startTime) * 1_000_000));
          const vf = new VideoFrame(canvas, { timestamp: tsUs, duration: frameDurUs });
          videoEncoder.encode(vf, { keyFrame: encodedFrames % keyInterval === 0 });
          vf.close();
          lastTsUs = tsUs;
          lastMediaTime = video.currentTime;
          encodedFrames++;
        }
        const elapsed = (performance.now() - startWall) / 1000;
        const pct = Math.min(99, Math.max(2, Math.round(((video.currentTime - startTime) / clipDuration) * 100)));
        onProgress({
          progress: pct,
          currentTime: video.currentTime,
          currentFrame: encodedFrames,
          totalFrames,
          fps: elapsed > 0 ? (encodedFrames / elapsed).toFixed(1) : String(plan.fps),
          speed: elapsed > 0 ? `${((video.currentTime - startTime) / elapsed).toFixed(2)}x` : "1.0x",
          elapsedSeconds: elapsed,
          remainingSeconds: pct > 5 ? Math.max(0, (elapsed / pct) * (100 - pct)) : clipDuration,
          stage: `${wc.effectiveFormat.toUpperCase()} ${wc.effectiveCodec.toUpperCase()} L${wc.level} (${
            wc.isHardware ? "WebCodecs GPU" : "WebCodecs Software"
          })…`,
        });
      }, pollMs);

      video.play().catch((err) => {
        clearInterval(ticker);
        reject(new Error(`Playback decode failed: ${err.message}`));
      });
    });
  }

  private async runMediaRecorder(
    video: HTMLVideoElement,
    meta: VideoMetadata,
    plan: ReturnType<typeof calculateCompressionPlan>,
    options: VideoTranscodeOptions,
    wantAudio: boolean,
    startTime: number,
    endTime: number,
    clipDuration: number,
    onProgress: (p: VideoTranscodeProgress) => void
  ): Promise<VideoTranscodeResult> {
    const mime = getBestMediaRecorderMime(options.format, options.codec);
    const effectiveFormat: "webm" | "mp4" = mime.includes("mp4") ? "mp4" : "webm";
    const effectiveCodec = effectiveFormat === "mp4" ? "h264" : "vp9";
    const level = effectiveFormat === "mp4" ? plan.levels.h264 : plan.levels.vp9;

    const canvas = document.createElement("canvas");
    canvas.width = plan.width;
    canvas.height = plan.height;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("Canvas context unavailable.");
    const stream = canvas.captureStream(Math.min(120, plan.fps));

    let audioCtx: AudioContext | null = null;
    if (wantAudio && typeof AudioContext !== "undefined") {
      try {
        audioCtx = new AudioContext();
        if (audioCtx.state === "suspended") await audioCtx.resume();
        video.muted = false;
        const src = audioCtx.createMediaElementSource(video);
        const gain = audioCtx.createGain();
        gain.gain.value = Math.max(0, Math.min(2, options.audioVolume));
        const dest = audioCtx.createMediaStreamDestination();
        src.connect(gain);
        gain.connect(dest);
        const t = dest.stream.getAudioTracks()[0];
        if (t) stream.addTrack(t);
      } catch {
        video.muted = true;
      }
    } else {
      video.muted = true;
    }

    const recorder = new MediaRecorder(stream, {
      mimeType: mime,
      videoBitsPerSecond: plan.videoBitrateBps,
      audioBitsPerSecond: wantAudio ? plan.audioBitrateBps || 128000 : undefined,
    });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };

    const startWall = performance.now();
    const totalFrames = Math.max(1, Math.round(clipDuration * plan.fps));
    let encodedFrames = 0;

    return new Promise<VideoTranscodeResult>((resolve, reject) => {
      let finished = false;
      let ticker = 0;

      const stop = () => {
        if (finished) return;
        finished = true;
        clearInterval(ticker);
        try {
          video.pause();
        } catch {
          // Ignore
        }
        if (recorder.state === "recording") recorder.stop();
      };

      recorder.onstop = async () => {
        canvas.width = 0;
        canvas.height = 0;
        if (audioCtx) {
          try {
            await audioCtx.close();
          } catch {
            // Ignore
          }
        }
        stream.getTracks().forEach((t) => t.stop());
        if (this.aborted) {
          reject(new Error("Compression cancelled."));
          return;
        }
        const raw = new Blob(chunks, { type: mime });
        const finalBlob = effectiveFormat === "webm" ? await fixWebmDuration(raw, clipDuration) : raw;
        resolve(
          this.buildResult({
            blob: finalBlob,
            meta,
            format: effectiveFormat,
            codec: effectiveCodec,
            level,
            width: plan.width,
            height: plan.height,
            fps: plan.fps,
            duration: clipDuration,
            engineUsed: "mediarecorder",
            fallbackNote: `Encoded using browser MediaRecorder (${effectiveFormat.toUpperCase()} ${effectiveCodec.toUpperCase()} L${level}).`,
          })
        );
      };
      recorder.onerror = () => reject(new Error("MediaRecorder encoding error."));

      drawTransformedFrame(ctx, video, meta.width, meta.height, plan.width, plan.height, options);
      recorder.start(250);
      video.onended = stop;

      ticker = window.setInterval(() => {
        if (finished) return;
        if (this.aborted || video.currentTime >= endTime - 0.015 || video.ended) {
          stop();
          return;
        }
        drawTransformedFrame(ctx, video, meta.width, meta.height, plan.width, plan.height, options);
        encodedFrames++;
        const elapsed = (performance.now() - startWall) / 1000;
        const pct = Math.min(99, Math.max(2, Math.round(((video.currentTime - startTime) / clipDuration) * 100)));
        onProgress({
          progress: pct,
          currentTime: video.currentTime,
          currentFrame: encodedFrames,
          totalFrames,
          fps: elapsed > 0 ? (encodedFrames / elapsed).toFixed(1) : String(plan.fps),
          speed: elapsed > 0 ? `${((video.currentTime - startTime) / elapsed).toFixed(2)}x` : "1.0x",
          elapsedSeconds: elapsed,
          remainingSeconds: pct > 5 ? Math.max(0, (elapsed / pct) * (100 - pct)) : clipDuration,
          stage: `Encoding ${effectiveFormat.toUpperCase()} (${effectiveCodec.toUpperCase()}) via MediaRecorder…`,
        });
      }, Math.max(8, Math.round(1000 / Math.min(plan.fps, 120))));

      video.play().catch((err) => {
        stop();
        reject(new Error(`Playback decode failed: ${err.message}`));
      });
    });
  }

  private buildResult(params: {
    blob: Blob;
    meta: VideoMetadata;
    format: "webm" | "mp4";
    codec: string;
    level: string;
    width: number;
    height: number;
    fps: number;
    duration: number;
    engineUsed: VideoTranscodeResult["engineUsed"];
    fallbackNote?: string;
  }): VideoTranscodeResult {
    const savedBytes = Math.max(0, params.meta.size - params.blob.size);
    const savedPercent =
      params.meta.size > 0 && params.blob.size < params.meta.size
        ? Number((((params.meta.size - params.blob.size) / params.meta.size) * 100).toFixed(1))
        : 0;
    const base = sanitizeFilename(getBaseName(params.meta.name));
    return {
      blob: params.blob,
      url: URL.createObjectURL(params.blob),
      fileName: `${base}_${params.width}x${params.height}_${Math.round(params.fps)}fps_${params.codec}.${params.format}`,
      format: params.format,
      codec: params.codec,
      level: params.level,
      mimeType: params.blob.type,
      width: params.width,
      height: params.height,
      fps: params.fps,
      originalSize: params.meta.size,
      outputSize: params.blob.size,
      savedBytes,
      savedPercent,
      duration: params.duration,
      engineUsed: params.engineUsed,
      fallbackNote: params.fallbackNote,
    };
  }
}

export async function generateSampleVideoFile(): Promise<File> {
  const width = 1280;
  const height = 720;
  const fps = 60;
  const durationSeconds = 3;
  const totalFrames = fps * durationSeconds;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable.");

  const stream = canvas.captureStream(fps);
  const mime = getBestMediaRecorderMime("webm", "vp9");
  const recorder = new MediaRecorder(stream, {
    mimeType: mime,
    videoBitsPerSecond: 6_000_000,
  });

  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  return new Promise<File>((resolve, reject) => {
    recorder.onstop = async () => {
      canvas.width = 0;
      canvas.height = 0;
      stream.getTracks().forEach((t) => t.stop());
      const raw = new Blob(chunks, { type: "video/webm" });
      const patched = await fixWebmDuration(raw, durationSeconds);
      resolve(
        new File([patched], "studio-demo-60fps.webm", {
          type: "video/webm",
          lastModified: Date.now(),
        })
      );
    };
    recorder.onerror = () => reject(new Error("Failed to generate sample video."));
    recorder.start();

    let frame = 0;
    const timer = window.setInterval(() => {
      frame++;
      const t = frame / totalFrames;
      const g = ctx.createLinearGradient(0, 0, width, height);
      g.addColorStop(0, "#0B0F19");
      g.addColorStop(0.5, "#1E1B4B");
      g.addColorStop(1, "#083344");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, width, height);

      ctx.strokeStyle = "rgba(99, 102, 241, 0.22)";
      ctx.lineWidth = 1;
      for (let x = 0; x < width; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
      }
      for (let y = 0; y < height; y += 64) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }

      const cx = width * (0.18 + 0.64 * t);
      const cy = height * 0.5 + Math.sin(t * Math.PI * 4) * 115;
      const orb = ctx.createRadialGradient(cx, cy, 10, cx, cy, 150);
      orb.addColorStop(0, "rgba(6, 182, 212, 0.95)");
      orb.addColorStop(0.35, "rgba(99, 102, 241, 0.55)");
      orb.addColorStop(1, "rgba(99, 102, 241, 0)");
      ctx.fillStyle = orb;
      ctx.beginPath();
      ctx.arc(cx, cy, 150, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#F8FAFC";
      ctx.font = "600 40px system-ui, sans-serif";
      ctx.fillText("FluxWebP Pro • HandBrake Studio", 72, 112);
      ctx.fillStyle = "#94A3B8";
      ctx.font = "400 22px monospace";
      ctx.fillText(`FRAME ${String(frame).padStart(3, "0")} / ${totalFrames}  •  ${(frame / fps).toFixed(2)}s  •  1280×720 60FPS`, 72, 156);

      if (frame >= totalFrames) {
        clearInterval(timer);
        recorder.stop();
      }
    }, 1000 / fps);
  });
}
