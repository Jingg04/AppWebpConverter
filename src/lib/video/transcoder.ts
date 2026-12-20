import { calculateCompressionPlan } from "@/lib/video/presets";
import { FastStartMp4Muxer, WebmMuxer, fixWebmDuration } from "@/lib/video/muxers";
import { getBaseName, sanitizeFilename } from "@/lib/utils";
import type {
  VideoMetadata,
  VideoTranscodeOptions,
  VideoTranscodeProgress,
  VideoTranscodeResult,
} from "@/types";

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
    const mp4Candidates = ["video/mp4;codecs=avc1,opus", "video/mp4;codecs=avc1", "video/mp4"];
    for (const m of mp4Candidates) {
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
  forceSoftware?: boolean;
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

  let effectiveFormat = params.format;
  let fallbackNote: string | undefined;
  const pixels = params.width * params.height;
  const mbPerSec = Math.ceil(params.width / 16) * Math.ceil(params.height / 16) * params.fps;

  let candidates: string[];
  if (params.codec === "h265") {
    candidates = ["hvc1.1.6.L153.B0", "hev1.1.6.L153.B0", "hvc1.1.6.L120.B0"];
  } else if (params.format === "mp4" || params.codec === "h264") {
    if (pixels > 1920 * 1088 && mbPerSec > 983040) {
      candidates = ["avc1.640034", "avc1.4D4034", "avc1.640033", "avc1.4D4033"];
    } else if (pixels > 1920 * 1088) {
      candidates = ["avc1.640033", "avc1.4D4033", "avc1.640032", "avc1.4D4032"];
    } else if (pixels > 1280 * 720) {
      candidates = ["avc1.640028", "avc1.4D4028", "avc1.64002A"];
    } else {
      candidates = ["avc1.4D401F", "avc1.42E01F", "avc1.640028"];
    }
  } else {
    candidates =
      pixels > 1920 * 1088
        ? ["vp09.00.51.08", "vp09.00.50.08", "vp09.00.41.08", "vp09.00.10.08", "vp8"]
        : ["vp09.00.31.08", "vp09.00.10.08", "vp09.00.41.08", "vp8"];
  }

  const hwModes: HardwareAcceleration[] = params.forceSoftware
    ? ["prefer-software", "no-preference"]
    : ["prefer-hardware", "no-preference", "prefer-software"];
  const bmModes: VideoEncoderBitrateMode[] =
    params.bitrateMode === "constant" ? ["constant", "variable"] : ["variable", "constant"];

  let videoConfig: VideoEncoderConfig | null = null;
  const tryCandidates = async (list: string[]) => {
    for (const c of list) {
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
            if (sup?.supported) return sup.config || cfg;
          } catch {
            // Try next candidate
          }
        }
      }
    }
    return null;
  };

  videoConfig = await tryCandidates(candidates);
  // Graceful fallback if H.265 encoder isn't available in this browser
  if (!videoConfig && params.codec === "h265") {
    videoConfig = await tryCandidates(["avc1.640028", "avc1.4D4028", "avc1.42E01F"]);
    if (videoConfig) {
      effectiveFormat = "mp4";
      fallbackNote = "H.265 encoding is unavailable in this browser; encoded using H.264 MP4 instead.";
    }
  }
  if (!videoConfig) return null;

  let audioConfig: AudioEncoderConfig | null = null;
  if (params.wantAudio) {
    const aCodec = effectiveFormat === "mp4" ? "mp4a.40.2" : "opus";
    const aCfg: AudioEncoderConfig = {
      codec: aCodec,
      sampleRate: 48000,
      numberOfChannels: 2,
      bitrate: Math.max(24000, params.audioBps || 128000),
    };
    try {
      const sup = await AudioEncoder.isConfigSupported(aCfg);
      if (sup?.supported) audioConfig = sup.config || aCfg;
    } catch {
      // Ignore audio config failure
    }
    if (!audioConfig && effectiveFormat === "mp4") return null;
  }

  const effectiveCodec = videoConfig.codec.startsWith("avc1")
    ? "h264"
    : videoConfig.codec.startsWith("hvc1") || videoConfig.codec.startsWith("hev1")
    ? "h265"
    : videoConfig.codec.startsWith("vp8")
    ? "vp8"
    : "vp9";

  return { videoConfig, audioConfig, effectiveFormat, effectiveCodec, fallbackNote };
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
    const codecLabel =
      ext === "webm" ? "VP9 / WebM" : ext === "mkv" ? "MKV / H.264" : ext === "mov" ? "MOV / H.264" : "H.264 / MP4";

    this.metadata = {
      name: file.name,
      extension: ext,
      size: file.size,
      duration,
      width,
      height,
      fps: width >= 3840 ? 60 : 30,
      codecLabel,
      bitrateBps,
      bitrateKbps: Math.round(bitrateBps / 1000),
    };

    video.src = "";
    video.load();
    return { metadata: this.metadata, previewUrl: url };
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
          reject(new Error("Failed to open video for transcoding."));
        },
        { once: true }
      );
    });

    if (startTime > 0.02) {
      await new Promise<void>((res) => {
        const timer = window.setTimeout(res, 4000);
        el.addEventListener(
          "seeked",
          () => {
            clearTimeout(timer);
            res();
          },
          { once: true }
        );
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
      duration: clipDuration,
      resolution: options.resolution,
      fps: options.fps,
      qualityMode: options.qualityMode,
      targetSizeMB: options.targetSizeMB,
      crf: options.crf,
      audioBitrateOption: options.audioBitrateOption,
      codec: options.codec,
    });

    onProgress({
      progress: 2,
      currentTime: startTime,
      currentFrame: 0,
      totalFrames: Math.max(1, Math.round(clipDuration * plan.fps)),
      fps: "0",
      speed: "0x",
      elapsedSeconds: 0,
      remainingSeconds: clipDuration,
      stage: "Initializing client-side codec pipeline…",
    });

    const decoder = await this.createDecoderVideo(startTime);
    const wantAudio = !plan.muteAudio && decoder.hasAudio;

    // 1. Try WebCodecs hardware/software pipeline first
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
        const result = await this.runWebCodecs(decoder.el, meta, plan, wc, startTime, endTime, clipDuration, onProgress);
        this.cleanupVideo(decoder.el);
        return result;
      }
    } catch (err) {
      if (this.aborted) {
        this.cleanupVideo(decoder.el);
        throw err;
      }
      // Fall through cleanly to MediaRecorder fallback
    }

    // 2. Hardened MediaRecorder + EBML duration patcher fallback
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
        ? new FastStartMp4Muxer({
            width: plan.width,
            height: plan.height,
            fps: plan.fps,
            audioBitrate: plan.audioBitrateBps || 128000,
          })
        : new WebmMuxer({
            width: plan.width,
            height: plan.height,
            videoCodec: wc.effectiveCodec,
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
    if (wc.audioConfig) {
      audioEncoder = new AudioEncoder({
        output: (chunk, m) => muxer.addAudioChunk(chunk, m),
        error: () => {
          // Non-fatal audio warning
        },
      });
      audioEncoder.configure(wc.audioConfig);
    }

    const canvas = document.createElement("canvas");
    canvas.width = plan.width;
    canvas.height = plan.height;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("Canvas context unavailable.");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    let audioCtx: AudioContext | null = null;
    let audioStop = false;
    let totalAudioFrames = 0;

    if (audioEncoder && typeof AudioContext !== "undefined") {
      try {
        audioCtx = new AudioContext({ sampleRate: 48000 });
        if (audioCtx.state === "suspended") await audioCtx.resume();
        video.muted = false;
        const src = audioCtx.createMediaElementSource(video);
        const dest = audioCtx.createMediaStreamDestination();
        src.connect(dest);
        const track = dest.stream.getAudioTracks()[0];
        const ProcessorCtor = (window as unknown as {
          MediaStreamTrackProcessor?: new (init: { track: MediaStreamTrack }) => {
            readable: ReadableStream<AudioData>;
          };
        }).MediaStreamTrackProcessor;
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
                const chCount = ad.numberOfChannels || 2;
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
        if (this.aborted) {
          if (videoEncoder.state !== "closed") videoEncoder.close();
          if (audioEncoder && audioEncoder.state !== "closed") audioEncoder.close();
          canvas.width = 0;
          canvas.height = 0;
          reject(new Error("Compression cancelled."));
          return;
        }
        if (fatalError) {
          if (videoEncoder.state !== "closed") videoEncoder.close();
          if (audioEncoder && audioEncoder.state !== "closed") audioEncoder.close();
          canvas.width = 0;
          canvas.height = 0;
          reject(fatalError);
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

      const step = () => {
        if (finished) return;
        if (this.aborted || fatalError) {
          void finish();
          return;
        }
        const cur = video.currentTime;
        if (cur >= endTime - 0.015 || video.ended) {
          void finish();
          return;
        }
        if (cur - lastMediaTime >= minStepSec && videoEncoder.encodeQueueSize < 14) {
          drawFrame(ctx, video, meta.width, meta.height, plan.width, plan.height);
          const tsUs = Math.max(lastTsUs + 1000, Math.round((cur - startTime) * 1_000_000));
          const vf = new VideoFrame(canvas, { timestamp: tsUs, duration: frameDurUs });
          videoEncoder.encode(vf, { keyFrame: encodedFrames % keyInterval === 0 });
          vf.close();
          lastTsUs = tsUs;
          lastMediaTime = cur;
          encodedFrames++;
        }
        const elapsed = (performance.now() - startWall) / 1000;
        const pct = Math.min(0.99, Math.max(0.02, (cur - startTime) / clipDuration));
        onProgress({
          progress: Math.round(pct * 100),
          currentTime: cur,
          currentFrame: encodedFrames,
          totalFrames,
          fps: elapsed > 0 ? (encodedFrames / elapsed).toFixed(1) : String(plan.fps),
          speed: elapsed > 0 ? `${((cur - startTime) / elapsed).toFixed(1)}x` : "1.0x",
          elapsedSeconds: elapsed,
          remainingSeconds: pct > 0.05 ? Math.max(0, elapsed / pct - elapsed) : clipDuration,
          stage: `Encoding ${wc.effectiveFormat.toUpperCase()} (${wc.effectiveCodec.toUpperCase()}) via WebCodecs…`,
        });
      };

      video.onended = () => {
        void finish();
      };
      ticker = window.setInterval(step, Math.max(25, Math.round(1000 / plan.fps)));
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
    const fallbackNote =
      effectiveFormat !== options.format || options.codec === "h265"
        ? `Encoded using ${effectiveFormat.toUpperCase()} (${effectiveCodec.toUpperCase()}) via browser fallback engine.`
        : undefined;

    const canvas = document.createElement("canvas");
    canvas.width = plan.width;
    canvas.height = plan.height;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("Canvas context unavailable.");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    let audioCtx: AudioContext | null = null;
    const stream = canvas.captureStream(plan.fps);
    if (wantAudio && typeof AudioContext !== "undefined") {
      try {
        audioCtx = new AudioContext();
        if (audioCtx.state === "suspended") await audioCtx.resume();
        video.muted = false;
        const src = audioCtx.createMediaElementSource(video);
        const dest = audioCtx.createMediaStreamDestination();
        src.connect(dest);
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
            width: plan.width,
            height: plan.height,
            duration: clipDuration,
            engineUsed: "mediarecorder",
            fallbackNote,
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
        const pct = Math.min(0.99, Math.max(0.02, (video.currentTime - startTime) / clipDuration));
        onProgress({
          progress: Math.round(pct * 100),
          currentTime: video.currentTime,
          currentFrame: encodedFrames,
          totalFrames,
          fps: elapsed > 0 ? (encodedFrames / elapsed).toFixed(1) : String(plan.fps),
          speed: elapsed > 0 ? `${((video.currentTime - startTime) / elapsed).toFixed(1)}x` : "1.0x",
          elapsedSeconds: elapsed,
          remainingSeconds: pct > 0.05 ? Math.max(0, elapsed / pct - elapsed) : clipDuration,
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
    engineUsed: "webcodecs" | "mediarecorder";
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

      // Animated horizon grid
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

      // Moving glowing orb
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
      ctx.fillText("FluxWebP Pro • HandBrake Engine", 72, 112);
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
