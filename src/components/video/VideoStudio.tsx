"use client";

import {
  CheckCircle2,
  Download,
  Film,
  Gauge,
  Lock,
  Maximize,
  Pause,
  Play,
  SlidersHorizontal,
  Sparkles,
  Square,
  UploadCloud,
  Volume2,
  VolumeX,
} from "lucide-react";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFlux } from "@/components/FluxProvider";
import {
  VIDEO_PRESETS,
  calculateCompressionPlan,
} from "@/lib/video/presets";
import {
  VideoTranscoderEngine,
  generateSampleVideoFile,
} from "@/lib/video/transcoder";
import {
  MAX_VIDEO_SIZE_BYTES,
  formatBytes,
  formatDuration,
  isVideoFile,
  triggerBlobDownload,
} from "@/lib/utils";
import type {
  VideoAudioBitrateOption,
  VideoFormatTab,
  VideoMetadata,
  VideoPresetId,
  VideoResolutionOption,
  VideoTranscodeProgress,
  VideoTranscodeResult,
} from "@/types";

const FORMAT_TABS: Array<{ id: VideoFormatTab; label: string; format: "webm" | "mp4"; codec: "vp9" | "h264" | "h265" }> = [
  { id: "webm-vp9", label: "WebM VP9", format: "webm", codec: "vp9" },
  { id: "mp4-h264", label: "MP4 H.264", format: "mp4", codec: "h264" },
  { id: "mp4-h265", label: "MP4 H.265", format: "mp4", codec: "h265" },
];

export function VideoStudio() {
  const { pendingVideoFile, consumePendingVideoFile, notify } = useFlux();
  const engineRef = useRef<VideoTranscoderEngine | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const playerContainerRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [metadata, setMetadata] = useState<VideoMetadata | null>(null);
  const [sourcePreviewUrl, setSourcePreviewUrl] = useState<string>("");
  const [result, setResult] = useState<VideoTranscodeResult | null>(null);
  const [previewingResult, setPreviewingResult] = useState(false);

  // Preset & encoding controls (default: Under 100MB Web, WebM VP9, 98.5 MB)
  const [activePresetId, setActivePresetId] = useState<VideoPresetId>("under-100mb-web");
  const [formatTab, setFormatTab] = useState<VideoFormatTab>("webm-vp9");
  const [targetSizeMB, setTargetSizeMB] = useState<number>(98.5);
  const [qualityMode, setQualityMode] = useState<"target-size" | "crf">("target-size");
  const [crf, setCrf] = useState<number>(26);
  const [fps, setFps] = useState<number>(30);
  const [resolution, setResolution] = useState<VideoResolutionOption>("1080p");
  const [audioBitrate, setAudioBitrate] = useState<VideoAudioBitrateOption>("128");

  // Player state
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.8);
  const [isMuted, setIsMuted] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  // Encoding state
  const [isEncoding, setIsEncoding] = useState(false);
  const [isGeneratingSample, setIsGeneratingSample] = useState(false);
  const [progress, setProgress] = useState<VideoTranscodeProgress | null>(null);

  useEffect(() => {
    engineRef.current = new VideoTranscoderEngine();
    return () => {
      engineRef.current?.dispose();
    };
  }, []);

  // Revoke result blob URL on replacement / unmount
  useEffect(() => {
    return () => {
      if (result?.url) URL.revokeObjectURL(result.url);
    };
  }, [result]);

  const loadVideoFile = useCallback(
    async (file: File) => {
      if (!isVideoFile(file)) {
        notify(`"${file.name}" is not a supported video file (MP4, MKV, MOV, WebM).`, "warning");
        return;
      }
      if (file.size > MAX_VIDEO_SIZE_BYTES) {
        notify(`"${file.name}" exceeds the 4 GB browser video limit.`, "warning");
        return;
      }
      if (!engineRef.current) return;

      try {
        const loaded = await engineRef.current.loadFile(file);
        setResult((prev) => {
          if (prev?.url) URL.revokeObjectURL(prev.url);
          return null;
        });
        setPreviewingResult(false);
        setMetadata(loaded.metadata);
        setSourcePreviewUrl(loaded.previewUrl);
        setDuration(loaded.metadata.duration);
        setCurrentTime(0);
        setIsPlaying(false);
        setProgress(null);
        notify(`Loaded "${file.name}" (${formatBytes(file.size)}).`, "success");
      } catch (err) {
        notify(err instanceof Error ? err.message : "Failed to load video file.", "error");
      }
    },
    [notify]
  );

  // Pick up any video dropped onto the main Converter page
  useEffect(() => {
    if (pendingVideoFile) {
      const f = consumePendingVideoFile();
      if (f) void loadVideoFile(f);
    }
  }, [pendingVideoFile, consumePendingVideoFile, loadVideoFile]);

  const handleSelectPreset = (presetId: VideoPresetId) => {
    const p = VIDEO_PRESETS.find((x) => x.id === presetId);
    if (!p) return;
    setActivePresetId(p.id);
    setFormatTab(p.formatTab);
    setResolution(p.resolution);
    setTargetSizeMB(p.targetSizeMB);
    setQualityMode(p.qualityMode);
    setCrf(p.crf);
    setFps(p.fps);
    setAudioBitrate(p.audioBitrateOption);
  };

  const activeFormatSpec = FORMAT_TABS.find((t) => t.id === formatTab) || FORMAT_TABS[0];

  const projection = useMemo(() => {
    const srcW = metadata?.width || 3840;
    const srcH = metadata?.height || 2160;
    const srcSize = metadata?.size || 1_450_000_000; // Representative 1.35 GB ref when empty
    const srcDuration = metadata?.duration || 240;
    const srcBitrate = metadata?.bitrateBps || Math.round((srcSize * 8) / srcDuration);

    const plan = calculateCompressionPlan({
      srcWidth: srcW,
      srcHeight: srcH,
      sourceBitrateBps: srcBitrate,
      duration: srcDuration,
      resolution,
      fps,
      qualityMode,
      targetSizeMB,
      crf,
      audioBitrateOption: audioBitrate,
      codec: activeFormatSpec.codec,
    });

    const estBytes =
      qualityMode === "target-size"
        ? Math.min(plan.projectedBytes, Math.round(targetSizeMB * 1024 * 1024 * 0.96))
        : plan.projectedBytes;
    const reductionPct =
      srcSize > 0 && estBytes < srcSize
        ? Math.round(((srcSize - estBytes) / srcSize) * 100)
        : 0;

    return {
      srcSize,
      srcResLabel: metadata ? `${metadata.width}×${metadata.height}` : "4K 2160p",
      srcCodec: metadata?.codecLabel || "H.264",
      estBytes,
      reductionPct,
      plan,
    };
  }, [metadata, resolution, fps, qualityMode, targetSizeMB, crf, audioBitrate, activeFormatSpec.codec]);

  const handleLoadSampleVideo = async () => {
    setIsGeneratingSample(true);
    try {
      const sample = await generateSampleVideoFile();
      await loadVideoFile(sample);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not generate sample video.", "error");
    } finally {
      setIsGeneratingSample(false);
    }
  };

  const handleStartCompression = async () => {
    if (!metadata || !engineRef.current) {
      notify("Load a video file (or generate a sample clip) first.", "info");
      return;
    }

    setIsEncoding(true);
    setResult((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
    setPreviewingResult(false);

    try {
      const encoded = await engineRef.current.transcode(
        {
          format: activeFormatSpec.format,
          codec: activeFormatSpec.codec,
          resolution,
          targetSizeMB,
          qualityMode,
          crf,
          fps,
          audioBitrateOption: audioBitrate,
          startTime: 0,
          endTime: metadata.duration,
        },
        (p) => setProgress(p)
      );

      setResult(encoded);
      setPreviewingResult(true);
      setProgress(null);
      if (encoded.fallbackNote) {
        notify(encoded.fallbackNote, "info");
      }
      notify(
        `Compressed to ${formatBytes(encoded.outputSize)} (-${encoded.savedPercent}%).`,
        "success"
      );
    } catch (err) {
      setProgress(null);
      notify(err instanceof Error ? err.message : "Video compression failed.", "error");
    } finally {
      setIsEncoding(false);
    }
  };

  const handleAbort = () => {
    engineRef.current?.abort();
  };

  const activePlayerSrc = previewingResult && result ? result.url : sourcePreviewUrl;

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v || !activePlayerSrc) return;
    if (v.paused) void v.play();
    else v.pause();
  };

  const toggleFullscreen = () => {
    const node = playerContainerRef.current;
    if (!node) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void node.requestFullscreen?.();
    }
  };

  const resBadgeText = metadata
    ? `${metadata.height >= 2160 ? "4K " : ""}${metadata.height}p • ${metadata.fps} FPS`
    : "4K 2160p • 60 FPS";

  return (
    <div className="space-y-5">
      {/* 1. Header Card */}
      <section className="relative overflow-hidden rounded-2xl border border-[#1F2937] bg-[#111827] px-5 py-5 sm:px-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 h-56 w-56 rounded-full bg-[#06B6D4]/10 blur-3xl"
        />
        <div className="relative flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-3.5 sm:items-center">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#06B6D4]/35 bg-gradient-to-br from-[#6366F1]/25 to-[#06B6D4]/20 text-[#06B6D4]">
              <Film className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight text-[#F8FAFC]">
                  HandBrake Video Engine
                </h1>
                <span className="rounded-full border border-[#06B6D4]/35 bg-[#06B6D4]/12 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#06B6D4]">
                  1–2GB MP4 to Under 100MB WebM VP9
                </span>
              </div>
              <p className="mt-1 text-xs text-[#94A3B8] sm:text-[13px]">
                1–2GB MP4 Compressor Under 100MB • WebM VP9 / MP4 • 100% Private In-Browser
              </p>
            </div>
          </div>

          <span className="emerald-badge inline-flex shrink-0 items-center gap-1.5 self-start rounded-full px-3 py-1.5 text-xs font-medium md:self-auto">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            100% Client-Side WebAssembly
          </span>
        </div>
      </section>

      {/* 2. Two-Column Studio Workspace */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Column — Video Preview & Source */}
        <section className="flex flex-col gap-4 lg:col-span-7">
          {/* Top Metric Pills */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#1F2937] bg-[#111827] px-3 py-1.5 font-mono text-xs text-[#CBD5E1]">
              <span className="text-[#64748B]">Original:</span>
              <span className="font-semibold text-[#F8FAFC]">
                {metadata ? formatBytes(metadata.size) : "1.4 GB"}
              </span>
              <span className="text-[#64748B]">•</span>
              <span>
                {projection.srcResLabel} {projection.srcCodec}
              </span>
            </div>

            <div className="emerald-badge inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-mono text-xs font-semibold">
              <span>Projected Output:</span>
              <span>{formatBytes(projection.estBytes)}</span>
              <span>•</span>
              <span>{activeFormatSpec.label}</span>
              {projection.reductionPct > 0 && (
                <span>(-{projection.reductionPct}% reduction)</span>
              )}
            </div>
          </div>

          {/* 16:9 Dark Video Preview Player */}
          <div
            ref={playerContainerRef}
            className="overflow-hidden rounded-2xl border border-[#1F2937] bg-[#060911]"
          >
            <div className="relative aspect-video w-full bg-[#060911]">
              {/* Top-Right Resolution Badge */}
              <span className="absolute right-3 top-3 z-20 rounded-md border border-white/15 bg-[#0B0F19]/80 px-2.5 py-1 font-mono text-[11px] font-semibold text-[#F8FAFC] backdrop-blur-md">
                {resBadgeText}
              </span>

              {result && (
                <div className="absolute left-3 top-3 z-20 inline-flex rounded-lg border border-[#1F2937] bg-[#0B0F19]/85 p-0.5 text-[11px] font-medium backdrop-blur-md">
                  <button
                    type="button"
                    onClick={() => setPreviewingResult(false)}
                    className={`rounded-md px-2.5 py-1 transition ${
                      !previewingResult ? "bg-[#6366F1] text-white" : "text-[#94A3B8]"
                    }`}
                  >
                    Source
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewingResult(true)}
                    className={`rounded-md px-2.5 py-1 transition ${
                      previewingResult ? "bg-[#06B6D4] text-[#041016] font-semibold" : "text-[#94A3B8]"
                    }`}
                  >
                    Compressed
                  </button>
                </div>
              )}

              {activePlayerSrc ? (
                <video
                  ref={videoRef}
                  src={activePlayerSrc}
                  playsInline
                  onClick={togglePlay}
                  onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                  onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || duration)}
                  onPlay={() => setIsPlaying(true)}
                  onPause={() => setIsPlaying(false)}
                  onEnded={() => setIsPlaying(false)}
                  className="h-full w-full cursor-pointer object-contain"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center px-6 text-center">
                  <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#1F2937] bg-[#111827] text-[#06B6D4]">
                    <Film className="h-7 w-7" aria-hidden="true" />
                  </div>
                  <p className="text-sm font-semibold text-[#F8FAFC]">No Source Video Loaded</p>
                  <p className="mt-1 max-w-sm text-xs text-[#64748B]">
                    Drop an MP4, MKV, MOV, or WebM file below — or generate a short demo clip to
                    test real in-browser WebCodecs transcoding.
                  </p>
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="rounded-xl bg-[#6366F1] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#5558E8]"
                    >
                      Select Video
                    </button>
                    <button
                      type="button"
                      disabled={isGeneratingSample}
                      onClick={handleLoadSampleVideo}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#263248] bg-[#111827] px-4 py-2 text-xs font-medium text-[#06B6D4] transition hover:border-[#06B6D4]/50 disabled:opacity-50"
                    >
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      {isGeneratingSample ? "Generating Clip..." : "Load Demo Clip"}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Custom Player Control Bar */}
            <div className="flex items-center gap-3 border-t border-[#1F2937] bg-[#0F1624] px-4 py-2.5">
              <button
                type="button"
                disabled={!activePlayerSrc}
                onClick={togglePlay}
                aria-label={isPlaying ? "Pause video" : "Play video"}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#1F2937] bg-[#111827] text-[#F8FAFC] transition hover:border-[#06B6D4]/50 disabled:opacity-40"
              >
                {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              </button>

              <span className="shrink-0 font-mono text-[11px] text-[#94A3B8]">
                {formatDuration(currentTime)}
              </span>

              <input
                type="range"
                min={0}
                max={Math.max(0.1, duration)}
                step={0.05}
                value={Math.min(currentTime, duration)}
                disabled={!activePlayerSrc}
                aria-label="Video playback timeline"
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setCurrentTime(val);
                  if (videoRef.current) videoRef.current.currentTime = val;
                }}
                style={
                  {
                    "--slider-progress": `${duration > 0 ? (currentTime / duration) * 100 : 0}%`,
                  } as React.CSSProperties
                }
                className="flux-slider flex-1"
              />

              <span className="shrink-0 font-mono text-[11px] text-[#64748B]">
                {formatDuration(duration)}
              </span>

              <button
                type="button"
                aria-label={isMuted ? "Unmute" : "Mute"}
                onClick={() => {
                  const next = !isMuted;
                  setIsMuted(next);
                  if (videoRef.current) videoRef.current.muted = next;
                }}
                className="text-[#94A3B8] hover:text-[#F8FAFC]"
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Volume2 className="h-4 w-4" aria-hidden="true" />
                )}
              </button>

              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                aria-label="Volume"
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setVolume(v);
                  setIsMuted(v === 0);
                  if (videoRef.current) {
                    videoRef.current.volume = v;
                    videoRef.current.muted = v === 0;
                  }
                }}
                style={{ "--slider-progress": `${(isMuted ? 0 : volume) * 100}%` } as React.CSSProperties}
                className="flux-slider hidden w-20 sm:block"
              />

              <button
                type="button"
                onClick={toggleFullscreen}
                aria-label="Toggle fullscreen"
                className="text-[#94A3B8] hover:text-[#F8FAFC]"
              >
                <Maximize className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Compact Dashed Drop Bar Beneath Player */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const file = e.dataTransfer.files?.[0];
              if (file) void loadVideoFile(file);
            }}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={`flex cursor-pointer items-center justify-center gap-2.5 rounded-xl border border-dashed px-4 py-3.5 text-xs transition ${
              isDragging
                ? "dropzone-active border-[#06B6D4] bg-[#0F1624] text-[#F8FAFC]"
                : "border-[#263248] bg-[#111827] text-[#94A3B8] hover:border-[#6366F1]/60 hover:text-[#F8FAFC]"
            }`}
          >
            <UploadCloud className="h-4 w-4 text-[#06B6D4]" aria-hidden="true" />
            <span>Drag and drop or click to load another video • Max 4GB MP4, MKV, MOV</span>
            <input
              ref={fileInputRef}
              type="file"
              accept="video/*,.mp4,.mkv,.mov,.webm,.m4v,.avi"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void loadVideoFile(f);
                e.target.value = "";
              }}
            />
          </div>

          {/* Metadata Footer Line */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 font-mono text-[11px] text-[#64748B]">
            <span className="truncate text-[#94A3B8]">
              {metadata ? metadata.name : "Awaiting video source"}
            </span>
            <span aria-hidden="true">•</span>
            <span>{metadata ? `${metadata.width}×${metadata.height}` : "—"}</span>
            <span aria-hidden="true">•</span>
            <span>{metadata ? `${metadata.fps} FPS` : "—"}</span>
            <span aria-hidden="true">•</span>
            <span>{metadata ? metadata.codecLabel : "—"}</span>
            <span aria-hidden="true">•</span>
            <span>{metadata ? formatDuration(metadata.duration) : "00:00"}</span>
          </div>

          {/* Encoded Output Download Card */}
          {result && (
            <div className="flex flex-col gap-3 rounded-2xl border border-[#10B981]/35 bg-[#10B981]/10 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#10B981]" aria-hidden="true" />
                <div>
                  <div className="text-sm font-semibold text-[#F8FAFC]">
                    Compression Complete (
                    {result.engineUsed === "ffmpeg-wasm"
                      ? "FFmpeg WASM"
                      : result.engineUsed === "muxen-wasm"
                      ? "Muxen VP9 WASM"
                      : result.engineUsed === "webcodecs"
                      ? "WebCodecs"
                      : "MediaRecorder"}
                    )
                  </div>
                  <div className="mt-0.5 font-mono text-xs text-[#CBD5E1]">
                    {formatBytes(result.originalSize)} → {formatBytes(result.outputSize)}{" "}
                    <span className="text-[#10B981]">
                      (-{result.savedPercent}% • {formatBytes(result.savedBytes)} saved)
                    </span>
                  </div>
                  {result.fallbackNote && (
                    <p className="mt-1 text-[11px] text-[#94A3B8]">{result.fallbackNote}</p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => triggerBlobDownload(result.blob, result.fileName)}
                className="btn-gradient inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Download {result.format.toUpperCase()}
              </button>
            </div>
          )}
        </section>

        {/* Right Column — HandBrake Core Presets Panel */}
        <aside className="rounded-2xl border border-[#1F2937] bg-[#111827] p-5 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#F8FAFC]">
              <SlidersHorizontal className="h-4 w-4 text-[#06B6D4]" aria-hidden="true" />
              HandBrake Core Presets
            </div>
            <span className="font-mono text-[11px] text-[#64748B]">Encoder Config</span>
          </div>

          {/* 2x2 Selectable Preset Cards */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {VIDEO_PRESETS.map((preset) => {
              const active = activePresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleSelectPreset(preset.id)}
                  className={`relative rounded-xl border p-3.5 text-left transition ${
                    active
                      ? "border-[#06B6D4]/70 bg-gradient-to-br from-[#6366F1]/20 to-[#06B6D4]/15 shadow-[0_0_24px_-6px_rgba(6,182,212,0.5)]"
                      : "border-[#1F2937] bg-[#0F1624] hover:border-[#263248]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#F8FAFC]">{preset.name}</span>
                    {preset.badge && (
                      <span className="rounded border border-[#06B6D4]/40 bg-[#06B6D4]/15 px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-wider text-[#06B6D4]">
                        {preset.badge}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-[#94A3B8]">
                    {preset.subtitle}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Output Format Segmented Tabs */}
          <div className="mt-5 space-y-2">
            <span className="block text-xs font-medium text-[#CBD5E1]">Output Format</span>
            <div
              role="radiogroup"
              aria-label="Video output format"
              className="grid grid-cols-3 gap-1 rounded-xl border border-[#1F2937] bg-[#0F1624] p-1"
            >
              {FORMAT_TABS.map((tab) => {
                const active = formatTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setFormatTab(tab.id)}
                    className={`rounded-lg px-2 py-2 font-mono text-xs font-semibold transition ${
                      active
                        ? "bg-gradient-to-r from-[#6366F1] to-[#06B6D4] text-white"
                        : "text-[#94A3B8] hover:text-[#F8FAFC]"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
            {formatTab === "mp4-h265" && (
              <p className="text-[11px] text-[#64748B]">
                H.265 uses hardware WebCodecs where supported, with automatic H.264 MP4 fallback.
              </p>
            )}
          </div>

          {/* Target File Size Slider */}
          <div className="mt-5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="target-size-slider" className="text-xs font-medium text-[#CBD5E1]">
                Target File Size: &lt; 100 MB
              </label>
              <span className="rounded-md border border-[#06B6D4]/30 bg-[#06B6D4]/10 px-2 py-0.5 font-mono text-xs font-semibold text-[#06B6D4]">
                {targetSizeMB.toFixed(1)} MB
              </span>
            </div>
            <input
              id="target-size-slider"
              type="range"
              min={25}
              max={500}
              step={0.5}
              aria-valuetext={`${targetSizeMB.toFixed(1)} megabytes`}
              value={targetSizeMB}
              onChange={(e) => {
                setTargetSizeMB(Number(e.target.value));
                setQualityMode("target-size");
              }}
              style={{ "--slider-progress": `${((targetSizeMB - 25) / 475) * 100}%` } as React.CSSProperties}
              className="flux-slider"
            />
            <div className="flex justify-between font-mono text-[10px] text-[#64748B]">
              <span>25 MB</span>
              <span>100 MB</span>
              <span>500 MB</span>
            </div>
          </div>

          {/* 2-Column Dropdowns */}
          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="space-y-1.5 text-xs">
              <span className="font-medium text-[#CBD5E1]">Resolution</span>
              <select
                value={resolution}
                onChange={(e) => setResolution(e.target.value as VideoResolutionOption)}
                className="w-full rounded-lg border border-[#1F2937] bg-[#0F1624] px-3 py-2 text-xs text-[#F8FAFC] transition hover:border-[#263248] focus:border-[#06B6D4]"
              >
                <option value="original">Original</option>
                <option value="4k">4K UHD</option>
                <option value="1080p">1080p Full HD</option>
                <option value="720p">720p HD</option>
                <option value="480p">480p</option>
              </select>
            </label>

            <label className="space-y-1.5 text-xs">
              <span className="font-medium text-[#CBD5E1]">Audio Bitrate</span>
              <select
                value={audioBitrate}
                onChange={(e) => setAudioBitrate(e.target.value as VideoAudioBitrateOption)}
                className="w-full rounded-lg border border-[#1F2937] bg-[#0F1624] px-3 py-2 text-xs text-[#F8FAFC] transition hover:border-[#263248] focus:border-[#06B6D4]"
              >
                <option value="192">192 kbps AAC/Opus</option>
                <option value="128">128 kbps Opus</option>
                <option value="96">96 kbps</option>
                <option value="mute">Mute / Strip Audio</option>
              </select>
            </label>
          </div>

          {/* Computed Target Summary */}
          <div className="mt-4 flex items-center justify-between rounded-xl border border-[#1F2937] bg-[#0F1624] px-3.5 py-2.5 font-mono text-[11px] text-[#94A3B8]">
            <span className="inline-flex items-center gap-1.5">
              <Gauge className="h-3.5 w-3.5 text-[#06B6D4]" aria-hidden="true" />
              Planned Output
            </span>
            <span className="text-[#F8FAFC]">
              {projection.plan.width}×{projection.plan.height} • {Math.round(projection.plan.videoBitrateBps / 1000)} kbps
            </span>
          </div>

          {/* Primary Action + Embedded Encoding Progress Bar */}
          <div className="mt-5 space-y-2.5">
            {isEncoding ? (
              <div className="flex gap-2">
                <div className="relative flex-1 overflow-hidden rounded-xl border border-[#06B6D4]/45 bg-[#0F1624] px-4 py-3">
                  <div
                    className="absolute inset-y-0 left-0 bg-gradient-to-r from-[#6366F1]/40 to-[#06B6D4]/40 transition-[width] duration-200"
                    style={{ width: `${progress?.progress || 4}%` }}
                  />
                  <div className="relative flex items-center justify-between font-mono text-xs font-semibold text-[#F8FAFC]">
                    <span className="truncate">{progress?.stage || "Encoding…"}</span>
                    <span className="text-[#06B6D4]">{progress?.progress || 0}%</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleAbort}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/25"
                >
                  <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  Stop
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleStartCompression}
                className="btn-gradient w-full overflow-hidden rounded-xl px-5 py-3 text-sm font-semibold"
              >
                Start In-Browser Compression
              </button>
            )}

            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#1F2937]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#6366F1] to-[#06B6D4] transition-[width] duration-300"
                style={{ width: `${isEncoding ? progress?.progress || 6 : result ? 100 : 0}%` }}
              />
            </div>

            <p className="text-center font-mono text-[11px] text-[#64748B]">
              {isEncoding
                ? `Frame ${progress?.currentFrame || 0}/${progress?.totalFrames || 0} • ${progress?.fps || "0"} fps • Speed ${progress?.speed || "1.0x"}`
                : "Ready to Compress • 100% Client-Side WebAssembly • No server uploads"}
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
