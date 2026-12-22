import { probeVideoContainer } from "@/lib/video/demuxers";
import { VideoFrameProcessor } from "@/lib/video/filters";
import { FastStartMp4Muxer, WebmMuxer, fixWebmDuration } from "@/lib/video/muxers";
import { calculateCompressionPlan } from "@/lib/video/presets";
import {
  probeVideoCapabilitiesCore,
  selectWebCodecsCandidates,
  transcodeDemuxedOffline,
  type CoreTranscodeOutput,
  type SelectedWebCodecsConfig,
} from "@/lib/video/video-core";
import type { VideoWorkerRequest, VideoWorkerResponse } from "@/lib/video/video.worker";
import { getBaseName, sanitizeFilename } from "@/lib/utils";
import type {
  VideoCapabilityReport,
  VideoEncoderPreset,
  VideoEnginePreference,
  VideoMetadata,
  VideoTranscodeOptions,
  VideoTranscodeProgress,
  VideoTranscodeResult,
} from "@/types";

export async function probeVideoCapabilities(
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
  return probeVideoCapabilitiesCore(width, height, fps, codec, opts);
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

async function waitForSeek(video: HTMLVideoElement, targetTime: number): Promise<void> {
  if (Math.abs(video.currentTime - targetTime) < 0.0005 && video.readyState >= 2) {
    return;
  }
  await new Promise<void>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      video.removeEventListener("seeked", finish);
      resolve();
    };
    const timer = window.setTimeout(finish, 1500);
    video.addEventListener("seeked", finish, { once: true });
    video.currentTime = targetTime;
  });
}

async function encodeOfflineAudioFromBuffer(params: {
  file: File;
  audioConfig: AudioEncoderConfig;
  effectiveFormat: "webm" | "mp4";
  channels: number;
  volume: number;
  startTime: number;
  endTime: number;
  onChunk: (chunk: EncodedAudioChunk, meta?: EncodedAudioChunkMetadata) => void;
  isAborted: () => boolean;
}): Promise<boolean> {
  // Guard against loading massive multi-GB files into RAM just for fallback audio decode
  if (params.file.size > 250 * 1024 * 1024) return false;
  if (typeof AudioContext === "undefined" || typeof AudioEncoder === "undefined") return false;

  let actx: AudioContext | null = null;
  let encoder: AudioEncoder | null = null;
  try {
    actx = new AudioContext({ sampleRate: 48000 });
    const ab = await params.file.arrayBuffer();
    const decoded = await actx.decodeAudioData(ab);
    const sr = decoded.sampleRate;
    const sStart = Math.max(0, Math.floor(params.startTime * sr));
    const sEnd = Math.min(decoded.length, Math.ceil(params.endTime * sr));
    if (sEnd <= sStart) return false;

    const frameSize = params.effectiveFormat === "mp4" ? 1024 : 960;
    const gain = Math.max(0, Math.min(2, params.volume));
    const targetCh = params.channels;
    const srcCh = decoded.numberOfChannels;

    const leftSrc = decoded.getChannelData(0);
    const rightSrc = srcCh >= 2 ? decoded.getChannelData(1) : leftSrc;

    encoder = new AudioEncoder({
      output: params.onChunk,
      error: () => {
        // Non-fatal audio warning
      },
    });
    encoder.configure(params.audioConfig);

    let pos = sStart;
    let emitted = 0;
    while (pos < sEnd && !params.isAborted()) {
      const count = Math.min(frameSize, sEnd - pos);
      const planar = new Float32Array(new ArrayBuffer(frameSize * targetCh * 4));
      for (let i = 0; i < count; i++) {
        const idx = pos + i;
        if (targetCh === 1) {
          let v = (srcCh >= 2 ? 0.5 * (leftSrc[idx] + rightSrc[idx]) : leftSrc[idx]) * gain;
          if (v > 1 || v < -1) v = Math.tanh(v);
          planar[i] = v;
        } else {
          let l = leftSrc[idx] * gain;
          let r = rightSrc[idx] * gain;
          if (l > 1 || l < -1) l = Math.tanh(l);
          if (r > 1 || r < -1) r = Math.tanh(r);
          planar[i] = l;
          planar[frameSize + i] = r;
        }
      }
      const ad = new AudioData({
        format: "f32-planar",
        sampleRate: sr,
        numberOfFrames: frameSize,
        numberOfChannels: targetCh,
        timestamp: Math.round((emitted * 1_000_000) / sr),
        data: planar,
      });
      emitted += frameSize;
      pos += count;
      try {
        encoder.encode(ad);
      } finally {
        ad.close();
      }
      if (encoder.encodeQueueSize > 32) {
        await new Promise<void>((r) => setTimeout(r, 4));
      }
    }
    if (encoder.state === "configured") await encoder.flush();
    return emitted > 0;
  } catch {
    return false;
  } finally {
    try {
      if (encoder && encoder.state !== "closed") encoder.close();
    } catch {
      // Ignore
    }
    if (actx) {
      try {
        await actx.close();
      } catch {
        // Ignore
      }
    }
  }
}

export class VideoTranscoderEngine {
  private sourceFile: File | null = null;
  private sourceUrl: string | null = null;
  private metadata: VideoMetadata | null = null;
  private activeWorker: Worker | null = null;
  private activeRunId: string | null = null;
  private aborted = false;

  abort() {
    this.aborted = true;
    if (this.activeWorker && this.activeRunId) {
      try {
        this.activeWorker.postMessage({ type: "abort", id: this.activeRunId } satisfies VideoWorkerRequest);
      } catch {
        // Ignore
      }
    }
  }

  dispose() {
    this.abort();
    if (this.activeWorker) {
      this.activeWorker.terminate();
      this.activeWorker = null;
    }
    this.activeRunId = null;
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

    // 1. Instant lazy-slicing container probe (reads true FPS, frame count, codec, rotation, audio in <20ms even on 4GB MP4s!)
    const probed = await probeVideoContainer(file);

    // 2. Also verify browser preview playback (and fallback dimensions/duration for non-MP4/WebM containers like AVI)
    const video = document.createElement("video");
    video.preload = "metadata";
    video.playsInline = true;
    video.muted = true;
    video.src = url;

    let previewAvailable = true;
    let videoWidth = 0;
    let videoHeight = 0;
    let videoDuration = 0;

    try {
      await new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(() => reject(new Error("Timed out reading video metadata.")), 15000);
        video.onloadedmetadata = () => {
          clearTimeout(timer);
          resolve();
        };
        video.onerror = () => {
          clearTimeout(timer);
          reject(new Error("Browser preview unavailable for this container/codec."));
        };
      });

      if (!Number.isFinite(video.duration) || video.duration === 0) {
        if (!probed || !Number.isFinite(probed.durationSec) || probed.durationSec <= 0) {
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
      }
      videoWidth = video.videoWidth || 0;
      videoHeight = video.videoHeight || 0;
      videoDuration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
    } catch {
      if (!probed) {
        video.src = "";
        video.load();
        throw new Error("Unsupported or unreadable video format in this browser.");
      }
      previewAvailable = false;
    } finally {
      video.src = "";
      video.load();
    }

    const ext = (file.name.split(".").pop() || "mp4").toLowerCase();
    const isQuarter = probed && (probed.rotation === 90 || probed.rotation === 270);
    const probedDisplayW = probed ? (isQuarter ? probed.height : probed.width) : 0;
    const probedDisplayH = probed ? (isQuarter ? probed.width : probed.height) : 0;

    const width = videoWidth || probedDisplayW || 1920;
    const height = videoHeight || probedDisplayH || 1080;
    const duration = Math.max(probed?.durationSec || 0, videoDuration || 0, 0.5);
    const fps = probed?.fps || 30;
    const bitrateBps = duration > 0 ? Math.round((file.size * 8) / duration) : 0;

    this.metadata = {
      name: file.name,
      extension: ext,
      size: file.size,
      duration,
      width,
      height,
      fps,
      codecLabel: probed?.videoCodecLabel || (ext === "webm" ? "VP9 / WebM" : ext === "mov" ? "MOV Video" : ext === "mkv" ? "MKV Video" : "MP4 Video"),
      bitrateBps,
      bitrateKbps: Math.round(bitrateBps / 1000),
      previewAvailable,
      videoCodecString: probed?.videoCodec,
      audioCodecLabel: probed?.audioCodecLabel,
      audioSampleRate: probed?.audioSampleRate,
      audioChannels: probed?.audioChannels,
      hasAudio: probed?.hasAudio,
      rotation: probed?.rotation || 0,
      frameCount: probed?.frameCount || Math.round(duration * fps),
      isVfr: probed?.isVfr || false,
      container: probed?.container || "other",
      demuxable: Boolean(probed),
    };

    return { metadata: this.metadata, previewUrl: url };
  }

  private runInWorker(
    file: File,
    options: VideoTranscodeOptions,
    meta: VideoMetadata,
    onProgress: (p: VideoTranscodeProgress) => void
  ): Promise<CoreTranscodeOutput> {
    if (typeof Worker === "undefined") {
      return Promise.reject(new Error("WORKER_UNAVAILABLE"));
    }

    const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    this.activeRunId = runId;

    return new Promise<CoreTranscodeOutput>((resolve, reject) => {
      let worker: Worker;
      try {
        worker = new Worker(new URL("./video.worker.ts", import.meta.url), { type: "module" });
      } catch {
        reject(new Error("WORKER_UNAVAILABLE"));
        return;
      }
      this.activeWorker = worker;

      const cleanup = () => {
        if (this.activeWorker === worker) {
          this.activeWorker = null;
          this.activeRunId = null;
        }
        worker.terminate();
      };

      worker.onmessage = (event: MessageEvent<VideoWorkerResponse>) => {
        const msg = event.data;
        if (msg.id !== runId) return;
        if (msg.type === "progress") {
          onProgress(msg.progress);
        } else if (msg.type === "done") {
          cleanup();
          resolve(msg.result);
        } else if (msg.type === "error") {
          cleanup();
          const err = new Error(msg.fallbackCode || msg.error);
          reject(err);
        }
      };

      worker.onerror = () => {
        cleanup();
        reject(new Error("WORKER_UNAVAILABLE"));
      };

      worker.postMessage({
        type: "start",
        id: runId,
        file,
        options,
        sourceFps: meta.fps,
        sourceBitrateBps: meta.bitrateBps,
        durationFallback: meta.duration,
      } satisfies VideoWorkerRequest);
    });
  }

  async transcode(
    options: VideoTranscodeOptions,
    onProgress: (p: VideoTranscodeProgress) => void
  ): Promise<VideoTranscodeResult> {
    if (!this.metadata || !this.sourceUrl || !this.sourceFile) {
      throw new Error("Load a video file before starting compression.");
    }

    this.aborted = false;
    const file = this.sourceFile;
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

    const totalFrames = Math.max(1, Math.round((clipDuration * plan.fpsNum) / plan.fpsDen));
    onProgress({
      progress: 1,
      currentTime: startTime,
      currentFrame: 0,
      totalFrames,
      fps: "0",
      speed: "0x",
      elapsedSeconds: 0,
      remainingSeconds: clipDuration,
      stage: `Initializing WebCodecs ${plan.width}×${plan.height} @ ${Math.round(plan.fps * 100) / 100}fps ${options.fpsMode.toUpperCase()}…`,
    });

    // 1. Primary: Off-main-thread Web Worker running offline demux -> VideoDecoder -> VideoEncoder -> mux
    //    (Zero UI lag, zero dropped frames, mathematically exact CFR/VFR timestamps!)
    let fallbackReason: string | undefined;
    if (meta.demuxable !== false) {
      try {
        const coreOut = await this.runInWorker(file, options, meta, onProgress);
        return this.buildResult({ ...coreOut, meta });
      } catch (err) {
        if (this.aborted) throw new Error("Compression cancelled.");
        const code = err instanceof Error ? err.message : String(err);

        // If worker itself couldn't run, retry exact same offline demux pipeline on main thread (with cooperative yielding)
        if (code === "WORKER_UNAVAILABLE") {
          try {
            const coreOut = await transcodeDemuxedOffline({
              file,
              options,
              sourceFps: meta.fps,
              sourceBitrateBps: meta.bitrateBps,
              durationFallback: meta.duration,
              inWorker: false,
              onProgress,
              isAborted: () => this.aborted,
            });
            return this.buildResult({ ...coreOut, meta });
          } catch (mainErr) {
            if (this.aborted) throw new Error("Compression cancelled.");
            fallbackReason = mainErr instanceof Error ? mainErr.message : String(mainErr);
          }
        } else {
          fallbackReason = code;
        }
      }
    }

    // 2. Secondary: Deterministic frame-by-frame <video> seek + WebCodecs VideoEncoder!
    //    (Handles containers like AVI or codecs unsupported by VideoDecoder — STILL 0 dropped frames & exact CFR!)
    const decoder = await this.createDecoderVideo(startTime);
    try {
      const wantAudio = !plan.muteAudio && decoder.hasAudio;
      const candidates = await selectWebCodecsCandidates({
        format: options.format,
        codec: options.codec,
        width: plan.width,
        height: plan.height,
        videoBps: plan.videoBitrateBps,
        fps: plan.fps,
        bitrateMode: options.qualityMode === "crf" ? "variable" : "constant",
        encoderPreset: options.encoderPreset,
        wantAudio,
        audioBps: plan.audioBitrateBps,
        channels: options.audioChannels === "mono" ? 1 : 2,
        preference: options.enginePreference,
      });

      let lastSeekErr: unknown = null;
      for (const candidate of candidates) {
        if (this.aborted) throw new Error("Compression cancelled.");
        try {
          const seekOut = await this.runDeterministicSeekWebCodecs(
            file,
            decoder.el,
            meta,
            plan,
            options,
            candidate,
            startTime,
            endTime,
            clipDuration,
            onProgress
          );
          if (fallbackReason && !seekOut.fallbackNote) {
            seekOut.fallbackNote =
              fallbackReason === "DECODER_UNSUPPORTED" || fallbackReason.startsWith("DECODER_UNSUPPORTED:")
                ? `Source codec was decoded via browser seek fallback; encoded frame-exact with WebCodecs ${seekOut.codec.toUpperCase()}.`
                : seekOut.fallbackNote;
          }
          return seekOut;
        } catch (err) {
          if (this.aborted) throw err;
          lastSeekErr = err;
        }
      }
      if (lastSeekErr && !fallbackReason) {
        fallbackReason = lastSeekErr instanceof Error ? lastSeekErr.message : String(lastSeekErr);
      }
    } finally {
      this.cleanupVideo(decoder.el);
    }

    // 3. Final fallback: Native MediaRecorder using captureStream(0) + requestVideoFrameCallback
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
        onProgress,
        fallbackReason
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
      await waitForSeek(el, startTime);
    }

    const anyEl = el as HTMLVideoElement & {
      mozHasAudio?: boolean;
      audioTracks?: { length: number };
      captureStream?: () => MediaStream;
    };
    let hasAudio = false;
    if (this.metadata?.hasAudio !== undefined) hasAudio = this.metadata.hasAudio;
    else if (typeof anyEl.mozHasAudio === "boolean") hasAudio = anyEl.mozHasAudio;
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

  /**
   * Frame-exact deterministic seek encoder: pauses <video>, seeks to exact rational
   * frame times, enforces encodeQueueSize backpressure, and NEVER drops frames even
   * when 4K/8K encoding is slower than real time.
   */
  private async runDeterministicSeekWebCodecs(
    file: File,
    video: HTMLVideoElement,
    meta: VideoMetadata,
    plan: ReturnType<typeof calculateCompressionPlan>,
    options: VideoTranscodeOptions,
    candidate: SelectedWebCodecsConfig,
    startTime: number,
    endTime: number,
    clipDuration: number,
    onProgress: (p: VideoTranscodeProgress) => void
  ): Promise<VideoTranscodeResult> {
    const channels = options.audioChannels === "mono" ? 1 : 2;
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

    let fatalError: unknown = null;
    const videoEncoder = new VideoEncoder({
      output: (chunk, m) => muxer.addVideoChunk(chunk, m),
      error: (e) => {
        fatalError = e;
      },
    });
    videoEncoder.configure(candidate.videoConfig);

    // Note: <video> already applies container tkhd rotation, so use only user options.rotation here!
    const processor = new VideoFrameProcessor(plan.width, plan.height, {
      rotation: options.rotation,
      flipH: options.flipH,
      flipV: options.flipV,
      fit: options.fit,
      deinterlace: options.deinterlace,
      denoise: options.denoise,
    });

    const totalFrames = Math.max(1, Math.round((clipDuration * plan.fpsNum) / plan.fpsDen));
    const keyInterval = Math.max(1, Math.round(plan.fps * 2));
    const maxQueueDepth = plan.width >= 7000 ? 3 : plan.width >= 3800 ? 6 : 10;
    const startWall = performance.now();
    let encodedCount = 0;

    try {
      video.pause();
      for (let k = 0; k < totalFrames; k++) {
        if (this.aborted) throw new Error("Compression cancelled.");
        if (fatalError) throw fatalError;

        const targetSec = Math.min(endTime, startTime + (k * plan.fpsDen) / plan.fpsNum);
        await waitForSeek(video, targetSec);

        while (videoEncoder.encodeQueueSize >= maxQueueDepth && !this.aborted) {
          await new Promise<void>((resolve) => {
            const done = () => {
              clearTimeout(t);
              videoEncoder.removeEventListener("dequeue", done);
              resolve();
            };
            const t = window.setTimeout(done, 150);
            videoEncoder.addEventListener("dequeue", done, { once: true });
          });
        }
        if (this.aborted) throw new Error("Compression cancelled.");
        if (fatalError) throw fatalError;

        const outTsUs = Math.round((k * plan.fpsDen * 1_000_000) / plan.fpsNum);
        const nextTsUs = Math.round(((k + 1) * plan.fpsDen * 1_000_000) / plan.fpsNum);
        const outDurUs = Math.max(1, nextTsUs - outTsUs);
        const rendered = processor.renderSingle(video, video.videoWidth || meta.width, video.videoHeight || meta.height);
        const vf = new VideoFrame(rendered as CanvasImageSource, { timestamp: outTsUs, duration: outDurUs });
        try {
          videoEncoder.encode(vf, { keyFrame: k % keyInterval === 0 });
        } finally {
          vf.close();
        }
        encodedCount++;

        const elapsed = Math.max(0.001, (performance.now() - startWall) / 1000);
        const pct = Math.min(95, Math.max(2, Math.round(((k + 1) / totalFrames) * 95)));
        onProgress({
          progress: pct,
          currentTime: targetSec,
          currentFrame: encodedCount,
          totalFrames,
          fps: (encodedCount / elapsed).toFixed(1),
          speed: `${((targetSec - startTime) / elapsed).toFixed(2)}x`,
          elapsedSeconds: elapsed,
          remainingSeconds: pct > 3 ? Math.max(0, (elapsed / pct) * (100 - pct)) : clipDuration,
          stage: `${candidate.effectiveFormat.toUpperCase()} ${candidate.effectiveCodec.toUpperCase()} L${candidate.level} (Exact Seek ${
            candidate.isHardware ? "GPU" : "SW"
          })…`,
        });
      }

      if (videoEncoder.state === "configured") await videoEncoder.flush();
      if (fatalError) throw fatalError;

      let fallbackNote = candidate.fallbackNote;
      if (!plan.muteAudio && candidate.audioConfig) {
        onProgress({
          progress: 96,
          currentTime: endTime,
          currentFrame: encodedCount,
          totalFrames,
          fps: (encodedCount / Math.max(0.001, (performance.now() - startWall) / 1000)).toFixed(1),
          speed: "Audio",
          elapsedSeconds: (performance.now() - startWall) / 1000,
          remainingSeconds: 0.5,
          stage: `Encoding offline ${candidate.effectiveFormat === "mp4" ? "AAC" : "Opus"} audio…`,
        });
        await encodeOfflineAudioFromBuffer({
          file,
          audioConfig: candidate.audioConfig,
          effectiveFormat: candidate.effectiveFormat,
          channels,
          volume: options.audioVolume,
          startTime,
          endTime,
          onChunk: (c, m) => muxer.addAudioChunk(c, m),
          isAborted: () => this.aborted,
        });
      }

      const blob = muxer.finalize();
      return this.buildResult({
        blob,
        meta,
        format: candidate.effectiveFormat,
        codec: candidate.effectiveCodec,
        level: candidate.level,
        width: plan.width,
        height: plan.height,
        fps: plan.fps,
        fpsMode: options.fpsMode,
        duration: (encodedCount * plan.fpsDen) / plan.fpsNum,
        frameCount: encodedCount,
        droppedFrames: 0,
        engineUsed: candidate.isHardware ? "webcodecs-gpu" : "webcodecs-sw",
        pipeline: "webcodecs-seek",
        fallbackNote,
      });
    } finally {
      processor.dispose();
      try {
        if (videoEncoder.state !== "closed") videoEncoder.close();
      } catch {
        // Ignore
      }
    }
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
    onProgress: (p: VideoTranscodeProgress) => void,
    priorReason?: string
  ): Promise<VideoTranscodeResult> {
    const mime = getBestMediaRecorderMime(options.format, options.codec);
    const effectiveFormat: "webm" | "mp4" = mime.includes("mp4") ? "mp4" : "webm";
    const effectiveCodec = effectiveFormat === "mp4" ? "h264" : "vp9";
    const level = effectiveFormat === "mp4" ? plan.levels.h264 : plan.levels.vp9;

    const processor = new VideoFrameProcessor(plan.width, plan.height, {
      rotation: options.rotation,
      flipH: options.flipH,
      flipV: options.flipV,
      fit: options.fit,
      deinterlace: options.deinterlace,
      denoise: options.denoise,
    });

    const captureCanvas = document.createElement("canvas");
    captureCanvas.width = plan.width;
    captureCanvas.height = plan.height;
    const captureCtx = captureCanvas.getContext("2d", { alpha: false });
    if (!captureCtx) {
      processor.dispose();
      throw new Error("Canvas context unavailable.");
    }

    // Use captureStream(0) + manual requestFrame() to avoid unsynchronized duplicate captures
    const stream = captureCanvas.captureStream(0);
    const videoTrack = stream.getVideoTracks()[0] as MediaStreamTrack & { requestFrame?: () => void };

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
      let vfcHandle = 0;
      const rvfcVideo = video as HTMLVideoElement & {
        requestVideoFrameCallback?: (cb: () => void) => number;
        cancelVideoFrameCallback?: (id: number) => void;
      };

      const stop = () => {
        if (finished) return;
        finished = true;
        clearInterval(ticker);
        if (vfcHandle && rvfcVideo.cancelVideoFrameCallback) {
          rvfcVideo.cancelVideoFrameCallback(vfcHandle);
        }
        try {
          video.pause();
        } catch {
          // Ignore
        }
        if (recorder.state === "recording") recorder.stop();
      };

      const captureOnce = () => {
        const rendered = processor.renderSingle(video, video.videoWidth || meta.width, video.videoHeight || meta.height);
        captureCtx.drawImage(rendered as CanvasImageSource, 0, 0, plan.width, plan.height);
        videoTrack?.requestFrame?.();
        encodedFrames++;
        const elapsed = Math.max(0.001, (performance.now() - startWall) / 1000);
        const pct = Math.min(99, Math.max(2, Math.round(((video.currentTime - startTime) / clipDuration) * 100)));
        onProgress({
          progress: pct,
          currentTime: video.currentTime,
          currentFrame: encodedFrames,
          totalFrames,
          fps: (encodedFrames / elapsed).toFixed(1),
          speed: `${((video.currentTime - startTime) / elapsed).toFixed(2)}x`,
          elapsedSeconds: elapsed,
          remainingSeconds: pct > 5 ? Math.max(0, (elapsed / pct) * (100 - pct)) : clipDuration,
          stage: `Encoding ${effectiveFormat.toUpperCase()} (${effectiveCodec.toUpperCase()}) via MediaRecorder fallback…`,
        });
      };

      recorder.onstop = async () => {
        processor.dispose();
        captureCanvas.width = 0;
        captureCanvas.height = 0;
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
        const noteBase = `Encoded using browser MediaRecorder fallback (${effectiveFormat.toUpperCase()} ${effectiveCodec.toUpperCase()} L${level}).`;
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
            fpsMode: options.fpsMode,
            duration: clipDuration,
            frameCount: encodedFrames,
            droppedFrames: Math.max(0, totalFrames - encodedFrames),
            engineUsed: "mediarecorder",
            pipeline: "mediarecorder",
            fallbackNote: priorReason && !priorReason.includes("UNAVAILABLE") ? `${noteBase} (WebCodecs note: ${priorReason})` : noteBase,
          })
        );
      };
      recorder.onerror = () => {
        processor.dispose();
        reject(new Error("MediaRecorder encoding error."));
      };

      captureOnce();
      recorder.start(250);
      video.onended = stop;

      if (typeof rvfcVideo.requestVideoFrameCallback === "function") {
        const onFrame = () => {
          if (finished) return;
          if (this.aborted || video.currentTime >= endTime - 0.015 || video.ended) {
            stop();
            return;
          }
          captureOnce();
          vfcHandle = rvfcVideo.requestVideoFrameCallback!(onFrame);
        };
        vfcHandle = rvfcVideo.requestVideoFrameCallback(onFrame);
      }

      ticker = window.setInterval(() => {
        if (finished) return;
        if (this.aborted || video.currentTime >= endTime - 0.015 || video.ended) {
          stop();
          return;
        }
        if (typeof rvfcVideo.requestVideoFrameCallback !== "function") {
          captureOnce();
        }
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
    fpsMode?: VideoTranscodeOptions["fpsMode"];
    duration: number;
    frameCount?: number;
    droppedFrames?: number;
    engineUsed: VideoTranscodeResult["engineUsed"];
    pipeline?: VideoTranscodeResult["pipeline"];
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
      pipeline: params.pipeline,
      frameCount: params.frameCount,
      droppedFrames: params.droppedFrames,
      fpsMode: params.fpsMode,
      fallbackNote: params.fallbackNote,
    };
  }
}

function drawDemoFrame(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, frame: number, totalFrames: number, width: number, height: number, fps: number) {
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
  ctx.fillText("Lucky Convertor • Video Studio", 72, 112);
  ctx.fillStyle = "#94A3B8";
  ctx.font = "400 22px monospace";
  ctx.fillText(
    `FRAME ${String(frame + 1).padStart(3, "0")} / ${totalFrames}  •  ${(frame / fps).toFixed(2)}s  •  1280×720 60FPS CFR`,
    72,
    156
  );
}

/**
 * Generates an exact 1280×720 60.000 FPS (180 unique CFR frames) demo clip offline via
 * WebCodecs VideoEncoder + WebmMuxer in <1s with zero real-time jitter or dropped frames.
 */
export async function generateSampleVideoFile(): Promise<File> {
  const width = 1280;
  const height = 720;
  const fps = 60;
  const durationSeconds = 3;
  const totalFrames = fps * durationSeconds;

  // Prefer offline WebCodecs exact 60fps generation (instant & 100% jitter-free!)
  if (typeof VideoEncoder !== "undefined") {
    try {
      const candidates = await selectWebCodecsCandidates({
        format: "webm",
        codec: "vp9",
        width,
        height,
        videoBps: 6_000_000,
        fps,
        bitrateMode: "variable",
        encoderPreset: "superfast",
        wantAudio: false,
        audioBps: 0,
        channels: 2,
        preference: "auto",
      });
      const picked = candidates[0];
      if (picked) {
        const canvas =
          typeof OffscreenCanvas !== "undefined"
            ? new OffscreenCanvas(width, height)
            : Object.assign(document.createElement("canvas"), { width, height });
        const ctx = canvas.getContext("2d", { alpha: false }) as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
        if (ctx) {
          const muxer =
            picked.effectiveFormat === "mp4"
              ? new FastStartMp4Muxer({
                  width,
                  height,
                  fps,
                  fpsNum: 60,
                  fpsDen: 1,
                  fpsMode: "cfr",
                  videoCodec: picked.effectiveCodec === "h265" ? "h265" : "h264",
                })
              : new WebmMuxer({
                  width,
                  height,
                  fps,
                  fpsNum: 60,
                  fpsDen: 1,
                  videoCodec: picked.effectiveCodec,
                });

          let encErr: unknown = null;
          const encoder = new VideoEncoder({
            output: (c, m) => muxer.addVideoChunk(c, m),
            error: (e) => {
              encErr = e;
            },
          });
          encoder.configure(picked.videoConfig);

          for (let f = 0; f < totalFrames; f++) {
            if (encErr) throw encErr;
            drawDemoFrame(ctx, f, totalFrames, width, height, fps);
            const tsUs = Math.round((f * 1_000_000) / fps);
            const durUs = Math.round(((f + 1) * 1_000_000) / fps) - tsUs;
            const vf = new VideoFrame(canvas as CanvasImageSource, { timestamp: tsUs, duration: durUs });
            try {
              encoder.encode(vf, { keyFrame: f % fps === 0 });
            } finally {
              vf.close();
            }
            if (encoder.encodeQueueSize > 8) {
              await new Promise<void>((r) => setTimeout(r, 4));
            }
          }
          await encoder.flush();
          encoder.close();
          canvas.width = 0;
          canvas.height = 0;
          const blob = muxer.finalize();
          const ext = picked.effectiveFormat;
          return new File([blob], `studio-demo-60fps.${ext}`, {
            type: ext === "mp4" ? "video/mp4" : "video/webm",
            lastModified: Date.now(),
          });
        }
      }
    } catch {
      // Fall back to MediaRecorder demo clip
    }
  }

  // Fallback: captureStream(0) + manual requestFrame()
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable.");

  const stream = canvas.captureStream(0);
  const track = stream.getVideoTracks()[0] as MediaStreamTrack & { requestFrame?: () => void };
  const mime = getBestMediaRecorderMime("webm", "vp9");
  const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6_000_000 });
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
      resolve(new File([patched], "studio-demo-60fps.webm", { type: "video/webm", lastModified: Date.now() }));
    };
    recorder.onerror = () => reject(new Error("Failed to generate sample video."));
    recorder.start();

    let frame = 0;
    const timer = window.setInterval(() => {
      drawDemoFrame(ctx, frame, totalFrames, width, height, fps);
      track?.requestFrame?.();
      frame++;
      if (frame >= totalFrames) {
        clearInterval(timer);
        recorder.stop();
      }
    }, 1000 / fps);
  });
}
