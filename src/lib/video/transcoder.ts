import { calculateCompressionPlan } from "@/lib/video/presets";
import { FastStartMp4Muxer, WebmMuxer, fixWebmDuration } from "@/lib/video/muxers";
import { getBaseName, sanitizeFilename } from "@/lib/utils";
import type {
  VideoMetadata,
  VideoTranscodeOptions,
  VideoTranscodeProgress,
  VideoTranscodeResult,
} from "@/types";

interface FluxFfmpegAdapter {
  readMetadata(
    probe: unknown,
    file: File
  ): {
    name: string;
    extension: string;
    size: number;
    duration: number;
    width: number;
    height: number;
    bitrateBps: number;
    bitrateKbps: number;
    fps: number;
    videoIndex: number;
    audioIndex: number | null;
    videoStartTime?: number;
    audioStartTime?: number;
    sampleAspectRatio: number;
  };
  probeFile?(
    file: File,
    signal?: AbortSignal
  ): Promise<{
    name: string;
    extension: string;
    size: number;
    duration: number;
    width: number;
    height: number;
    bitrateBps: number;
    bitrateKbps: number;
    fps: number;
    videoIndex: number;
    audioIndex: number | null;
    videoStartTime?: number;
    audioStartTime?: number;
    sampleAspectRatio: number;
  }>;
  buildEncodePasses(
    meta: Record<string, unknown>,
    plan: Record<string, unknown>,
    options: Record<string, unknown>,
    start: number,
    duration: number
  ): {
    extension: string;
    codec: string;
    withAudio: boolean;
    passes: string[][];
  };
  runJob(
    file: File,
    job: Record<string, unknown>,
    opts?: {
      signal?: AbortSignal;
      onProgress?: (data: {
        type?: string;
        time?: number;
        passIndex?: number;
        passCount?: number;
      }) => void;
    }
  ): Promise<{ probe?: unknown; bytes?: Uint8Array }>;
  runWebmJob(
    file: File,
    meta: Record<string, unknown>,
    plan: Record<string, unknown>,
    options: Record<string, unknown>,
    start: number,
    duration: number,
    opts?: {
      signal?: AbortSignal;
      onProgress?: (data: {
        type?: string;
        time?: number;
        passIndex?: number;
        passCount?: number;
      }) => void;
    }
  ): Promise<{ bytes: Uint8Array; extension: string; codec: string; withAudio: boolean }>;
}

let ffmpegScriptPromise: Promise<FluxFfmpegAdapter | null> | null = null;

function loadFfmpegAdapter(): Promise<FluxFfmpegAdapter | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  const w = window as unknown as { FluxVideoFFmpeg?: FluxFfmpegAdapter };
  if (w.FluxVideoFFmpeg) return Promise.resolve(w.FluxVideoFFmpeg);
  if (ffmpegScriptPromise) return ffmpegScriptPromise;

  ffmpegScriptPromise = new Promise<FluxFfmpegAdapter | null>((resolve) => {
    const script = document.createElement("script");
    script.src = "/video-ffmpeg.js";
    script.async = true;
    script.onload = () => {
      resolve((window as unknown as { FluxVideoFFmpeg?: FluxFfmpegAdapter }).FluxVideoFFmpeg || null);
    };
    script.onerror = () => {
      ffmpegScriptPromise = null;
      resolve(null);
    };
    document.head.appendChild(script);
  });

  return ffmpegScriptPromise;
}

function drawFrame(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  srcWidth: number,
  srcHeight: number,
  outWidth: number,
  outHeight: number
) {
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, outWidth, outHeight);
  const srcAspect = srcWidth / Math.max(1, srcHeight);
  const dstAspect = outWidth / Math.max(1, outHeight);
  let dx = 0;
  let dy = 0;
  let dw = outWidth;
  let dh = outHeight;
  if (Math.abs(srcAspect - dstAspect) > 0.01) {
    if (srcAspect > dstAspect) {
      dw = outWidth;
      dh = outWidth / srcAspect;
      dy = (outHeight - dh) / 2;
    } else {
      dh = outHeight;
      dw = outHeight * srcAspect;
      dx = (outWidth - dw) / 2;
    }
  }
  ctx.drawImage(video, dx, dy, dw, dh);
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
    codec === "vp9"
      ? ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp9", "video/webm;codecs=vp8,opus", "video/webm"]
      : ["video/webm;codecs=vp8,opus", "video/webm;codecs=vp9,opus", "video/webm"];
  for (const m of webmCandidates) {
    if (MediaRecorder.isTypeSupported(m)) return m;
  }
  return "video/webm";
}

async function selectWebCodecsConfig(params: {
  format: "webm" | "mp4";
  codec: "vp9" | "h264" | "h265";
  width: number;
  height: number;
  videoBps: number;
  fps: number;
  bitrateMode: "constant" | "variable";
  wantAudio: boolean;
  audioBps: number;
}): Promise<{
  videoConfig: VideoEncoderConfig;
  audioConfig: AudioEncoderConfig | null;
  effectiveFormat: "webm" | "mp4";
  effectiveCodec: string;
  fallbackNote?: string;
} | null> {
  if (typeof VideoEncoder === "undefined" || (params.wantAudio && typeof AudioEncoder === "undefined")) {
    return null;
  }

  const candidates =
    params.codec === "h265"
      ? ["hvc1.1.6.L153.B0", "hev1.1.6.L153.B0", "hvc1.1.6.L120.B0"]
      : params.format === "mp4" || params.codec === "h264"
      ? ["avc1.640033", "avc1.640028", "avc1.4D4028", "avc1.42E01F"]
      : ["vp09.00.50.08", "vp09.00.41.08", "vp09.00.31.08", "vp09.00.10.08", "vp8"];

  const hwModes: HardwareAcceleration[] = ["prefer-hardware", "no-preference", "prefer-software"];
  const bmModes: VideoEncoderBitrateMode[] =
    params.bitrateMode === "constant" ? ["constant", "variable"] : ["variable", "constant"];

  let videoConfig: VideoEncoderConfig | null = null;
  outer: for (const c of candidates) {
    for (const bm of bmModes) {
      for (const hw of hwModes) {
        const cfg: VideoEncoderConfig = {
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
        try {
          const sup = await VideoEncoder.isConfigSupported(cfg);
          if (sup?.supported) {
            videoConfig = sup.config || cfg;
            break outer;
          }
        } catch {
          // Try next
        }
      }
    }
  }
  if (!videoConfig) return null;

  let audioConfig: AudioEncoderConfig | null = null;
  if (params.wantAudio) {
    const aCodec = params.format === "mp4" ? "mp4a.40.2" : "opus";
    try {
      const sup = await AudioEncoder.isConfigSupported({
        codec: aCodec,
        sampleRate: 48000,
        numberOfChannels: 2,
        bitrate: Math.max(24000, params.audioBps || 128000),
      });
      if (sup?.supported) audioConfig = sup.config || null;
    } catch {
      // Non-fatal
    }
    if (!audioConfig && params.format === "mp4") return null;
  }

  const effectiveCodec = videoConfig.codec.startsWith("avc1")
    ? "h264"
    : videoConfig.codec.startsWith("hvc1") || videoConfig.codec.startsWith("hev1")
    ? "h265"
    : videoConfig.codec.startsWith("vp8")
    ? "vp8"
    : "vp9";

  return { videoConfig, audioConfig, effectiveFormat: params.format, effectiveCodec };
}

function toBlobPart(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(bytes.byteLength));
  out.set(bytes);
  return out;
}

export class VideoTranscoderEngine {
  private sourceFile: File | null = null;
  private sourceUrl: string | null = null;
  private metadata: VideoMetadata | null = null;
  private abortController: AbortController | null = null;
  private aborted = false;

  abort() {
    this.aborted = true;
    this.abortController?.abort();
  }

  dispose() {
    this.abort();
    if (this.sourceUrl) {
      URL.revokeObjectURL(this.sourceUrl);
      this.sourceUrl = null;
    }
    this.sourceFile = null;
    this.metadata = null;
  }

  async loadFile(file: File): Promise<{ metadata: VideoMetadata; previewUrl: string }> {
    this.dispose();
    this.aborted = false;
    this.sourceFile = file;
    const url = URL.createObjectURL(file);
    this.sourceUrl = url;
    const controller = new AbortController();
    this.abortController = controller;

    // 1. Primary: Muxen / FFmpeg WASM probe (reads MKV/MOV/AVI/MP4/WebM locally without loading full file into RAM)
    const adapter = await loadFfmpegAdapter();
    if (adapter) {
      try {
        const rawMeta = adapter.probeFile
          ? await adapter.probeFile(file, controller.signal)
          : adapter.readMetadata(
              (await adapter.runJob(file, { type: "probe" }, { signal: controller.signal })).probe,
              file
            );
        const codecLabel = `${rawMeta.extension.toUpperCase()} Video`;

        this.metadata = {
          ...rawMeta,
          fps: Math.round(rawMeta.fps * 100) / 100 || 30,
          codecLabel,
          previewAvailable: true,
        };
        return { metadata: this.metadata, previewUrl: url };
      } catch (err) {
        if (controller.signal.aborted) throw err;
        // Fall through to browser <video> probe
      }
    }

    // 2. Fallback: native browser <video> metadata probe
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
      codecLabel: ext === "webm" ? "VP9 / WebM" : ext === "mkv" ? "MKV / H.264" : "H.264 / MP4",
      bitrateBps,
      bitrateKbps: Math.round(bitrateBps / 1000),
      videoIndex: 0,
      audioIndex: null,
      sampleAspectRatio: 1,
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
    if (!this.metadata || !this.sourceFile || !this.sourceUrl) {
      throw new Error("Load a video file before starting compression.");
    }

    this.aborted = false;
    const controller = new AbortController();
    this.abortController = controller;
    const file = this.sourceFile;
    const meta = this.metadata;
    const startTime = Math.max(0, options.startTime || 0);
    const endTime = options.endTime > startTime ? Math.min(meta.duration, options.endTime) : meta.duration;
    const clipDuration = Math.max(0.25, endTime - startTime);

    const plan = calculateCompressionPlan({
      srcWidth: meta.width,
      srcHeight: meta.height,
      sourceBitrateBps: meta.bitrateBps,
      duration: clipDuration,
      resolution: options.resolution,
      fps: options.fps,
      qualityMode: options.qualityMode,
      targetSizeMB: options.targetSizeMB,
      crf: options.crf,
      audioBitrateOption: options.audioBitrateOption,
      codec: options.codec,
    });

    const totalFrames = Math.max(1, Math.round(clipDuration * plan.fps));
    const startWall = performance.now();

    onProgress({
      progress: 2,
      currentTime: startTime,
      currentFrame: 0,
      totalFrames,
      fps: "0",
      speed: "0x",
      elapsedSeconds: 0,
      remainingSeconds: clipDuration,
      stage: "Loading WebAssembly encoder…",
    });

    // 1. Primary REAL WASM Engine (Muxen for WebM VP9/VP8, FFmpeg 2-pass libx264 for MP4 H.264)
    const adapter = await loadFfmpegAdapter();
    if (adapter && meta.videoIndex !== undefined) {
      const adapterMeta: Record<string, unknown> = {
        name: meta.name,
        extension: meta.extension,
        size: meta.size,
        duration: meta.duration,
        width: meta.width,
        height: meta.height,
        bitrateBps: meta.bitrateBps,
        bitrateKbps: meta.bitrateKbps,
        fps: meta.fps,
        videoIndex: meta.videoIndex,
        audioIndex: meta.audioIndex ?? null,
        sampleAspectRatio: meta.sampleAspectRatio ?? 1,
      };
      const adapterPlan: Record<string, unknown> = {
        width: plan.width,
        height: plan.height,
        fps: plan.fps,
        videoBitrateBps: plan.videoBitrateBps,
        audioBitrateBps: plan.audioBitrateBps,
        muteAudio: plan.muteAudio,
        isAudioOnly: false,
      };
      const adapterOpts: Record<string, unknown> = {
        format: options.codec === "h265" ? "mp4" : options.format,
        codec: options.codec === "h265" ? "h264" : options.codec,
        fps: options.resolution === "original" ? "source" : plan.fps,
        qualityMode: options.qualityMode,
        crf: options.crf,
        volume: 1,
        encodingMode: "balanced",
        fit: "contain",
      };

      const mapProgress = (stagePrefix: string) => (data: {
        type?: string;
        time?: number;
        passIndex?: number;
        passCount?: number;
      }) => {
        if (data.type === "ready") {
          onProgress({
            progress: 4,
            currentTime: 0,
            currentFrame: 0,
            totalFrames,
            fps: "0",
            speed: "0x",
            elapsedSeconds: (performance.now() - startWall) / 1000,
            remainingSeconds: clipDuration,
            stage: `${stagePrefix} ready…`,
          });
          return;
        }
        const passIdx = data.passIndex || 0;
        const passCount = data.passCount || 1;
        const timeSec = Math.max(0, (data.time || 0) / 1_000_000);
        const rawFraction = Math.min(1, timeSec / Math.max(0.25, clipDuration));
        const overall = Math.min(99, Math.max(4, Math.round(((passIdx + rawFraction) / passCount) * 100)));
        const elapsed = (performance.now() - startWall) / 1000;
        const speedVal = elapsed > 0 && timeSec > 0 ? timeSec / elapsed : 0;
        onProgress({
          progress: overall,
          currentTime: timeSec,
          currentFrame: Math.round(rawFraction * totalFrames),
          totalFrames,
          fps: elapsed > 0 ? ((rawFraction * totalFrames) / elapsed).toFixed(1) : "0",
          speed: speedVal > 0 ? `${speedVal.toFixed(1)}x` : "—",
          elapsedSeconds: elapsed,
          remainingSeconds: overall > 5 ? Math.max(0, (elapsed / overall) * (100 - overall)) : clipDuration,
          stage: passCount > 1 ? `${stagePrefix} (Pass ${passIdx + 1}/${passCount})…` : `${stagePrefix}…`,
        });
      };

      // Try Muxen single-threaded WebM VP9 first for WebM target
      if (options.format === "webm") {
        try {
          const webmRes = await adapter.runWebmJob(
            file,
            adapterMeta,
            adapterPlan,
            adapterOpts,
            startTime,
            clipDuration,
            { signal: controller.signal, onProgress: mapProgress("Encoding WebM VP9 (Muxen WASM)") }
          );
          const blob = new Blob([toBlobPart(webmRes.bytes)], { type: "video/webm" });
          return this.buildResult({
            blob,
            meta,
            format: "webm",
            codec: webmRes.codec || "vp9",
            width: plan.width,
            height: plan.height,
            duration: clipDuration,
            engineUsed: "muxen-wasm",
          });
        } catch (muxenErr) {
          if (controller.signal.aborted) throw muxenErr;
          // Fallback to FFmpeg WASM libvpx-vp9
          try {
            const jobSpec = adapter.buildEncodePasses(adapterMeta, adapterPlan, adapterOpts, startTime, clipDuration);
            const encoded = await adapter.runJob(
              file,
              { type: "encode", extension: jobSpec.extension, passes: jobSpec.passes },
              { signal: controller.signal, onProgress: mapProgress("Encoding WebM VP9 (FFmpeg WASM)") }
            );
            if (!encoded.bytes?.byteLength) throw new Error("FFmpeg produced an empty WebM output.");
            const blob = new Blob([toBlobPart(encoded.bytes)], { type: "video/webm" });
            return this.buildResult({
              blob,
              meta,
              format: "webm",
              codec: jobSpec.codec || "vp9",
              width: plan.width,
              height: plan.height,
              duration: clipDuration,
              engineUsed: "ffmpeg-wasm",
            });
          } catch (ffErr) {
            if (controller.signal.aborted) throw ffErr;
            // Fall through to WebCodecs / MediaRecorder
          }
        }
      } else {
        // MP4 H.264 (or H.265 -> H.264 MP4 fallback via FFmpeg WASM libx264 + AAC + faststart)
        const fallbackNote =
          options.codec === "h265"
            ? "Single-threaded FFmpeg WASM encodes H.264 MP4 for universal playback (HEVC/H.265 encoder unavailable in WASM core)."
            : undefined;
        try {
          const jobSpec = adapter.buildEncodePasses(adapterMeta, adapterPlan, adapterOpts, startTime, clipDuration);
          const encoded = await adapter.runJob(
            file,
            { type: "encode", extension: jobSpec.extension, passes: jobSpec.passes },
            { signal: controller.signal, onProgress: mapProgress("Encoding MP4 H.264 (FFmpeg WASM)") }
          );
          if (!encoded.bytes?.byteLength) throw new Error("FFmpeg produced an empty MP4 output.");
          const blob = new Blob([toBlobPart(encoded.bytes)], { type: "video/mp4" });
          return this.buildResult({
            blob,
            meta,
            format: "mp4",
            codec: "h264",
            width: plan.width,
            height: plan.height,
            duration: clipDuration,
            engineUsed: "ffmpeg-wasm",
            fallbackNote,
          });
        } catch (ffErr) {
          if (controller.signal.aborted) throw ffErr;
          // Fall through to WebCodecs / MediaRecorder
        }
      }
    }

    // 2. Fallback: WebCodecs / MediaRecorder browser pipeline
    const decoder = await this.createDecoderVideo(startTime);
    const wantAudio = !plan.muteAudio && decoder.hasAudio;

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
      });
      if (wc && wc.effectiveCodec !== "h265") {
        const res = await this.runWebCodecs(decoder.el, meta, plan, wc, startTime, endTime, clipDuration, onProgress);
        this.cleanupVideo(decoder.el);
        return res;
      }
    } catch (err) {
      if (this.aborted) {
        this.cleanupVideo(decoder.el);
        throw err;
      }
    }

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
          reject(new Error("Failed to open video for fallback transcoding."));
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

    const anyEl = el as HTMLVideoElement & { mozHasAudio?: boolean; audioTracks?: { length: number } };
    let hasAudio = false;
    if (typeof anyEl.mozHasAudio === "boolean") hasAudio = anyEl.mozHasAudio;
    else if (anyEl.audioTracks) hasAudio = anyEl.audioTracks.length > 0;
    else hasAudio = this.metadata?.audioIndex !== null && this.metadata?.audioIndex !== undefined;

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
    wc: NonNullable<Awaited<ReturnType<typeof selectWebCodecsConfig>>>,
    startTime: number,
    endTime: number,
    clipDuration: number,
    onProgress: (p: VideoTranscodeProgress) => void
  ): Promise<VideoTranscodeResult> {
    const muxer =
      wc.effectiveFormat === "mp4"
        ? new FastStartMp4Muxer({ width: plan.width, height: plan.height, fps: plan.fps, audioBitrate: plan.audioBitrateBps || 128000 })
        : new WebmMuxer({ width: plan.width, height: plan.height, videoCodec: wc.effectiveCodec });

    let fatalError: unknown = null;
    const videoEncoder = new VideoEncoder({
      output: (chunk, m) => muxer.addVideoChunk(chunk, m),
      error: (e) => { fatalError = e; },
    });
    videoEncoder.configure(wc.videoConfig);

    const canvas = document.createElement("canvas");
    canvas.width = plan.width;
    canvas.height = plan.height;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("Canvas context unavailable.");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    video.muted = true;

    const frameDurUs = Math.max(1000, Math.round(1_000_000 / plan.fps));
    const keyInterval = Math.max(1, Math.round(plan.fps * 2));
    const minStepSec = 0.8 / plan.fps;
    const totalFrames = Math.max(1, Math.round(clipDuration * plan.fps));
    const startWall = performance.now();

    drawFrame(ctx, video, meta.width, meta.height, plan.width, plan.height);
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
        clearInterval(ticker);
        try { video.pause(); } catch { /* ignore */ }
        if (this.aborted || fatalError) {
          if (videoEncoder.state !== "closed") videoEncoder.close();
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
          canvas.width = 0;
          canvas.height = 0;
          const blob = muxer.finalize();
          resolve(
            this.buildResult({
              blob,
              meta,
              format: wc.effectiveFormat,
              codec: wc.effectiveCodec,
              width: plan.width,
              height: plan.height,
              duration: clipDuration,
              engineUsed: "webcodecs",
              fallbackNote: wc.fallbackNote,
            })
          );
        } catch (err) {
          reject(err);
        }
      };

      video.onended = () => void finish();
      ticker = window.setInterval(() => {
        if (finished) return;
        if (this.aborted || fatalError || video.currentTime >= endTime - 0.015 || video.ended) {
          void finish();
          return;
        }
        if (video.currentTime - lastMediaTime >= minStepSec && videoEncoder.encodeQueueSize < 14) {
          drawFrame(ctx, video, meta.width, meta.height, plan.width, plan.height);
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
          speed: elapsed > 0 ? `${((video.currentTime - startTime) / elapsed).toFixed(1)}x` : "1.0x",
          elapsedSeconds: elapsed,
          remainingSeconds: pct > 5 ? Math.max(0, (elapsed / pct) * (100 - pct)) : clipDuration,
          stage: `Encoding ${wc.effectiveFormat.toUpperCase()} (${wc.effectiveCodec.toUpperCase()}) via WebCodecs…`,
        });
      }, Math.max(25, Math.round(1000 / plan.fps)));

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

    const canvas = document.createElement("canvas");
    canvas.width = plan.width;
    canvas.height = plan.height;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("Canvas context unavailable.");
    const stream = canvas.captureStream(plan.fps);
    video.muted = !wantAudio;

    const recorder = new MediaRecorder(stream, {
      mimeType: mime,
      videoBitsPerSecond: plan.videoBitrateBps,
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
        try { video.pause(); } catch { /* ignore */ }
        if (recorder.state === "recording") recorder.stop();
      };

      recorder.onstop = async () => {
        canvas.width = 0;
        canvas.height = 0;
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
            width: plan.width,
            height: plan.height,
            duration: clipDuration,
            engineUsed: "mediarecorder",
            fallbackNote: `Encoded using ${effectiveFormat.toUpperCase()} (${effectiveCodec.toUpperCase()}) browser fallback.`,
          })
        );
      };
      recorder.onerror = () => reject(new Error("MediaRecorder encoding error."));

      drawFrame(ctx, video, meta.width, meta.height, plan.width, plan.height);
      recorder.start(250);
      video.onended = stop;

      ticker = window.setInterval(() => {
        if (finished) return;
        if (this.aborted || video.currentTime >= endTime - 0.015 || video.ended) {
          stop();
          return;
        }
        drawFrame(ctx, video, meta.width, meta.height, plan.width, plan.height);
        encodedFrames++;
        const elapsed = (performance.now() - startWall) / 1000;
        const pct = Math.min(99, Math.max(2, Math.round(((video.currentTime - startTime) / clipDuration) * 100)));
        onProgress({
          progress: pct,
          currentTime: video.currentTime,
          currentFrame: encodedFrames,
          totalFrames,
          fps: elapsed > 0 ? (encodedFrames / elapsed).toFixed(1) : String(plan.fps),
          speed: elapsed > 0 ? `${((video.currentTime - startTime) / elapsed).toFixed(1)}x` : "1.0x",
          elapsedSeconds: elapsed,
          remainingSeconds: pct > 5 ? Math.max(0, (elapsed / pct) * (100 - pct)) : clipDuration,
          stage: `Encoding ${effectiveFormat.toUpperCase()} (${effectiveCodec.toUpperCase()}) in browser…`,
        });
      }, Math.max(25, Math.round(1000 / plan.fps)));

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
    width: number;
    height: number;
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
      fileName: `${base}_handbrake_${params.codec}.${params.format}`,
      format: params.format,
      codec: params.codec,
      mimeType: params.blob.type,
      width: params.width,
      height: params.height,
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
  const fps = 30;
  const durationSeconds = 4;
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
    videoBitsPerSecond: 3_500_000,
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
        new File([patched], "studio-4k-demo-clip.webm", {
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

      const cx = width * (0.2 + 0.6 * t);
      const cy = height * 0.5 + Math.sin(t * Math.PI * 4) * 110;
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
      ctx.fillText("FluxWebP Pro • HandBrake WASM", 72, 112);
      ctx.fillStyle = "#94A3B8";
      ctx.font = "400 22px monospace";
      ctx.fillText(`FRAME ${String(frame).padStart(3, "0")} / ${totalFrames}  •  ${(frame / fps).toFixed(2)}s  •  1280×720`, 72, 156);

      if (frame >= totalFrames) {
        clearInterval(timer);
        recorder.stop();
      }
    }, 1000 / fps);
  });
}
