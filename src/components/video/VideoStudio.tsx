"use client";

import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Cpu,
  Download,
  FileJson,
  Film,
  Gauge,
  Lock,
  Maximize,
  Pause,
  Play,
  SlidersHorizontal,
  Sparkles,
  Square,
  Terminal,
  UploadCloud,
  Upload,
  Volume2,
  VolumeX,
} from "lucide-react";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFlux } from "@/components/FluxProvider";
import {
  FPS_OPTIONS,
  HIGH_RES_PRESETS,
  VIDEO_PRESETS,
  buildHandBrakeCliCommand,
  buildHandBrakePresetJson,
  calculateCompressionPlan,
  parseHandBrakePresetJson,
} from "@/lib/video/presets";
import {
  VideoTranscoderEngine,
  generateSampleVideoFile,
  probeVideoCapabilities,
} from "@/lib/video/transcoder";
import {
  MAX_VIDEO_SIZE_BYTES,
  formatBytes,
  formatDuration,
  getBaseName,
  isVideoFile,
  sanitizeFilename,
  triggerBlobDownload,
} from "@/lib/utils";
import type {
  VideoAudioBitrateOption,
  VideoAudioChannels,
  VideoCapabilityReport,
  VideoDeinterlace,
  VideoDenoise,
  VideoEncoderPreset,
  VideoEnginePreference,
  VideoFitMode,
  VideoFormatTab,
  VideoFpsMode,
  VideoFpsOption,
  VideoMetadata,
  VideoPresetId,
  VideoRateMode,
  VideoResolutionOption,
  VideoRotation,
  VideoTranscodeProgress,
  VideoTranscodeResult,
} from "@/types";

const FORMAT_TABS: Array<{
  id: VideoFormatTab;
  label: string;
  format: "webm" | "mp4";
  codec: "vp9" | "h264" | "h265" | "av1";
}> = [
  { id: "webm-vp9", label: "WebM VP9", format: "webm", codec: "vp9" },
  { id: "mp4-h264", label: "MP4 H.264", format: "mp4", codec: "h264" },
  { id: "mp4-h265", label: "MP4 H.265", format: "mp4", codec: "h265" },
  { id: "webm-av1", label: "WebM AV1", format: "webm", codec: "av1" },
];

export function VideoStudio() {
  const { pendingVideoFile, consumePendingVideoFile, notify } = useFlux();
  const engineRef = useRef<VideoTranscoderEngine | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const playerContainerRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const presetInputRef = useRef<HTMLInputElement | null>(null);

  const [metadata, setMetadata] = useState<VideoMetadata | null>(null);
  const [sourcePreviewUrl, setSourcePreviewUrl] = useState<string>("");
  const [result, setResult] = useState<VideoTranscodeResult | null>(null);
  const [previewingResult, setPreviewingResult] = useState(false);

  // HandBrake core + high-res controls
  const [activePresetId, setActivePresetId] = useState<VideoPresetId>("under-100mb-web");
  const [formatTab, setFormatTab] = useState<VideoFormatTab>("webm-vp9");
  const [qualityMode, setQualityMode] = useState<VideoRateMode>("target-size");
  const [targetSizeMB, setTargetSizeMB] = useState<number>(98.5);
  const [crf, setCrf] = useState<number>(26);
  const [bitrateMbps, setBitrateMbps] = useState<number>(35);
  const [adaptiveScale, setAdaptiveScale] = useState<boolean>(true);
  const [resolution, setResolution] = useState<VideoResolutionOption>("1080p");
  const [fpsOption, setFpsOption] = useState<VideoFpsOption>("30");
  const [fpsMode, setFpsMode] = useState<VideoFpsMode>("cfr");
  const [encoderPreset, setEncoderPreset] = useState<VideoEncoderPreset>("veryfast");
  const [fit, setFit] = useState<VideoFitMode>("contain");
  const [rotation, setRotation] = useState<VideoRotation>(0);
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [deinterlace, setDeinterlace] = useState<VideoDeinterlace>("off");
  const [denoise, setDenoise] = useState<VideoDenoise>("off");
  const [audioBitrate, setAudioBitrate] = useState<VideoAudioBitrateOption>("128");
  const [audioChannels, setAudioChannels] = useState<VideoAudioChannels>("stereo");
  const [audioVolume, setAudioVolume] = useState<number>(1);
  const [startTime, setStartTime] = useState<number>(0);
  const [endTime, setEndTime] = useState<number>(0);
  const [enginePreference, setEnginePreference] = useState<VideoEnginePreference>("auto");

  // Live hardware / WASM capability report
  const [capability, setCapability] = useState<VideoCapabilityReport | null>(null);
  const [copiedCli, setCopiedCli] = useState(false);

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
        setStartTime(0);
        setEndTime(loaded.metadata.duration);
        setCurrentTime(0);
        setIsPlaying(false);
        setProgress(null);
        notify(
          `Loaded "${file.name}" (${loaded.metadata.width}×${loaded.metadata.height} • ${loaded.metadata.fps} FPS).`,
          "success"
        );
      } catch (err) {
        notify(err instanceof Error ? err.message : "Failed to load video file.", "error");
      }
    },
    [notify]
  );

  useEffect(() => {
    if (pendingVideoFile) {
      const f = consumePendingVideoFile();
      if (f) void loadVideoFile(f);
    }
  }, [pendingVideoFile, consumePendingVideoFile, loadVideoFile]);

  const handleSelectPreset = (presetId: VideoPresetId) => {
    const p = [...VIDEO_PRESETS, ...HIGH_RES_PRESETS].find((x) => x.id === presetId);
    if (!p) return;
    setActivePresetId(p.id);
    setFormatTab(p.formatTab);
    setResolution(p.resolution);
    setFpsOption(p.fpsOption);
    setFpsMode(p.fpsMode);
    setQualityMode(p.qualityMode);
    setTargetSizeMB(p.targetSizeMB);
    setCrf(p.crf);
    setBitrateMbps(p.bitrateMbps);
    setAdaptiveScale(p.adaptiveScale);
    setEncoderPreset(p.encoderPreset);
    setAudioBitrate(p.audioBitrateOption);
  };

  const activeFormatSpec = FORMAT_TABS.find((t) => t.id === formatTab) || FORMAT_TABS[0];

  const projection = useMemo(() => {
    const srcW = metadata?.width || 3840;
    const srcH = metadata?.height || 2160;
    const srcSize = metadata?.size || 1_450_000_000;
    const clipDuration =
      metadata && endTime > startTime ? Math.max(0.25, endTime - startTime) : metadata?.duration || 240;
    const srcBitrate = metadata?.bitrateBps || Math.round((srcSize * 8) / clipDuration);

    const plan = calculateCompressionPlan({
      srcWidth: srcW,
      srcHeight: srcH,
      sourceBitrateBps: srcBitrate,
      sourceFps: metadata?.fps || 60,
      duration: clipDuration,
      resolution,
      fpsOption,
      qualityMode,
      targetSizeMB,
      crf,
      bitrateMbps,
      adaptiveScale,
      rotation,
      audioBitrateOption: audioBitrate,
      codec: activeFormatSpec.codec,
    });

    const estBytes =
      qualityMode === "target-size"
        ? Math.min(plan.projectedBytes, Math.round(targetSizeMB * 1024 * 1024 * 0.96))
        : plan.projectedBytes;
    const reductionPct = srcSize > 0 && estBytes < srcSize ? Math.round(((srcSize - estBytes) / srcSize) * 100) : 0;

    return {
      srcSize,
      clipDuration,
      srcResLabel: metadata ? `${metadata.width}×${metadata.height}` : "4K 2160p",
      srcCodec: metadata?.codecLabel || "H.264",
      estBytes,
      reductionPct,
      plan,
    };
  }, [
    metadata,
    startTime,
    endTime,
    resolution,
    fpsOption,
    qualityMode,
    targetSizeMB,
    crf,
    bitrateMbps,
    adaptiveScale,
    rotation,
    audioBitrate,
    activeFormatSpec.codec,
  ]);

  // Run live codec capability probe whenever resolution, FPS, or codec changes
  useEffect(() => {
    let cancelled = false;
    void probeVideoCapabilities(
      projection.plan.width,
      projection.plan.height,
      projection.plan.fps,
      activeFormatSpec.codec
    ).then((report) => {
      if (!cancelled) setCapability(report);
    });
    return () => {
      cancelled = true;
    };
  }, [projection.plan.width, projection.plan.height, projection.plan.fps, activeFormatSpec.codec]);

  const activeLevel =
    activeFormatSpec.codec === "h264"
      ? projection.plan.levels.h264
      : activeFormatSpec.codec === "h265"
      ? projection.plan.levels.hevc
      : activeFormatSpec.codec === "av1"
      ? projection.plan.levels.av1
      : projection.plan.levels.vp9;

  const cliCommand = useMemo(
    () =>
      buildHandBrakeCliCommand({
        sourceName: metadata?.name || "input.mp4",
        format: activeFormatSpec.format,
        codec: activeFormatSpec.codec,
        plan: projection.plan,
        fpsOption,
        fpsMode,
        qualityMode,
        crf,
        encoderPreset,
        fit,
        rotation,
        deinterlace,
        denoise,
        audioBitrateOption: audioBitrate,
        audioChannels,
        startTime,
        endTime,
        duration: metadata?.duration || projection.clipDuration,
      }),
    [
      metadata,
      activeFormatSpec,
      projection.plan,
      projection.clipDuration,
      fpsOption,
      fpsMode,
      qualityMode,
      crf,
      encoderPreset,
      fit,
      rotation,
      deinterlace,
      denoise,
      audioBitrate,
      audioChannels,
      startTime,
      endTime,
    ]
  );

  const handleCopyCli = async () => {
    try {
      await navigator.clipboard.writeText(cliCommand);
      setCopiedCli(true);
      notify("Copied HandBrakeCLI command to clipboard.", "success");
      window.setTimeout(() => setCopiedCli(false), 2000);
    } catch {
      notify("Could not copy command automatically.", "warning");
    }
  };

  const handleExportPresetJson = () => {
    const label = `${resolution.toUpperCase()} ${Math.round(projection.plan.fps)}fps ${activeFormatSpec.label}`;
    const json = buildHandBrakePresetJson({
      presetName: `FluxWebP Pro - ${label}`,
      format: activeFormatSpec.format,
      codec: activeFormatSpec.codec,
      plan: projection.plan,
      fpsOption,
      fpsMode,
      qualityMode,
      crf,
      encoderPreset,
      audioBitrateOption: audioBitrate,
      audioChannels,
    });
    const blob = new Blob([json], { type: "application/json" });
    triggerBlobDownload(blob, `${sanitizeFilename(getBaseName(label))}.json`);
    notify("Downloaded HandBrake 1.11 JSON preset.", "success");
  };

  const handleImportPresetJson = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = parseHandBrakePresetJson(text);
      setFormatTab(parsed.formatTab);
      setResolution(parsed.resolution);
      setFpsOption(parsed.fpsOption);
      setFpsMode(parsed.fpsMode);
      setQualityMode(parsed.qualityMode);
      setCrf(parsed.crf);
      setBitrateMbps(parsed.bitrateMbps);
      setEncoderPreset(parsed.encoderPreset);
      setAudioBitrate(parsed.audioBitrateOption);
      setAudioChannels(parsed.audioChannels);
      notify(`Imported HandBrake preset "${parsed.name}".`, "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not parse HandBrake JSON preset.", "error");
    }
  };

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
          fpsOption,
          fpsMode,
          qualityMode,
          targetSizeMB,
          crf,
          bitrateMbps,
          adaptiveScale,
          encoderPreset,
          fit,
          rotation,
          flipH,
          flipV,
          deinterlace,
          denoise,
          audioBitrateOption: audioBitrate,
          audioChannels,
          audioVolume,
          startTime,
          endTime: endTime > startTime ? endTime : metadata.duration,
          enginePreference,
        },
        (p) => setProgress(p)
      );

      setResult(encoded);
      setPreviewingResult(true);
      setProgress(null);
      if (encoded.fallbackNote) notify(encoded.fallbackNote, "info");
      notify(
        `Encoded ${encoded.width}×${encoded.height} @ ${encoded.fps}fps → ${formatBytes(encoded.outputSize)}.`,
        "success"
      );
    } catch (err) {
      setProgress(null);
      notify(err instanceof Error ? err.message : "Video compression failed.", "error");
    } finally {
      setIsEncoding(false);
    }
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
    if (document.fullscreenElement) void document.exitFullscreen();
    else void node.requestFullscreen?.();
  };

  const resBadgeText = metadata
    ? `${metadata.height >= 4320 ? "8K " : metadata.height >= 2160 ? "4K " : ""}${metadata.height}p • ${metadata.fps} FPS`
    : `${projection.plan.height >= 4320 ? "8K " : projection.plan.height >= 2160 ? "4K " : ""}${projection.plan.height}p • ${Math.round(projection.plan.fps)} FPS`;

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
                  480p → 4K / 8K • Up to 120 FPS CFR
                </span>
              </div>
              <p className="mt-1 text-xs text-[#94A3B8] sm:text-[13px]">
                1–2GB MP4 Compressor Under 100MB • WebM VP9 / AV1 / MP4 H.264 (L6.2) • 100% Private In-Browser
              </p>
            </div>
          </div>

          <span className="emerald-badge inline-flex shrink-0 items-center gap-1.5 self-start rounded-full px-3 py-1.5 text-xs font-medium md:self-auto">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            100% Native WebCodecs • Zero FFmpeg
          </span>
        </div>
      </section>

      {/* 2. Two-Column Studio Workspace */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Column — Preview, Drop Bar, Capability Probe & HandBrakeCLI Companion */}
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
              <span>
                {activeFormatSpec.label} L{activeLevel}
              </span>
              {projection.reductionPct > 0 && <span>(-{projection.reductionPct}%)</span>}
            </div>
          </div>

          {/* 16:9 Dark Video Preview Player */}
          <div
            ref={playerContainerRef}
            className="overflow-hidden rounded-2xl border border-[#1F2937] bg-[#060911]"
          >
            <div className="relative aspect-video w-full bg-[#060911]">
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
                      previewingResult ? "bg-[#06B6D4] font-semibold text-[#041016]" : "text-[#94A3B8]"
                    }`}
                  >
                    Encoded ({result.width}×{result.height} @ {result.fps}fps)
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
                    Drop any 480p, 1080p, 4K, or 8K clip (30/60/120 FPS) below — or generate a 60 FPS demo clip.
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
                      {isGeneratingSample ? "Generating 60 FPS Clip..." : "Load 60 FPS Demo Clip"}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Player Controls */}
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
              <span className="shrink-0 font-mono text-[11px] text-[#94A3B8]">{formatDuration(currentTime)}</span>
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
                style={{ "--slider-progress": `${duration > 0 ? (currentTime / duration) * 100 : 0}%` } as React.CSSProperties}
                className="flux-slider flex-1"
              />
              <span className="shrink-0 font-mono text-[11px] text-[#64748B]">{formatDuration(duration)}</span>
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
                {isMuted || volume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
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
                <Maximize className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Drop Bar */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const f = e.dataTransfer.files?.[0];
              if (f) void loadVideoFile(f);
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
            className={`flex cursor-pointer items-center justify-center gap-2.5 rounded-xl border border-dashed px-4 py-3 text-xs transition ${
              isDragging
                ? "dropzone-active border-[#06B6D4] bg-[#0F1624] text-[#F8FAFC]"
                : "border-[#263248] bg-[#111827] text-[#94A3B8] hover:border-[#6366F1]/60 hover:text-[#F8FAFC]"
            }`}
          >
            <UploadCloud className="h-4 w-4 text-[#06B6D4]" aria-hidden="true" />
            <span>Drag and drop or click to load another video • Max 4GB MP4, MKV, MOV, WebM</span>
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

          {/* Metadata Footer */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 font-mono text-[11px] text-[#64748B]">
            <span className="truncate text-[#94A3B8]">{metadata ? metadata.name : "Awaiting video source"}</span>
            <span aria-hidden="true">•</span>
            <span>{metadata ? `${metadata.width}×${metadata.height}` : "—"}</span>
            <span aria-hidden="true">•</span>
            <span>{metadata ? `${metadata.fps} FPS` : "—"}</span>
            <span aria-hidden="true">•</span>
            <span>{metadata ? metadata.codecLabel : "—"}</span>
            <span aria-hidden="true">•</span>
            <span>{metadata ? formatDuration(metadata.duration) : "00:00"}</span>
          </div>

          {/* Live Hardware & WASM Capability Probe */}
          {capability && (
            <div className="rounded-xl border border-[#1F2937] bg-[#111827] p-3.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2 font-medium text-[#F8FAFC]">
                  <Cpu className="h-4 w-4 text-[#06B6D4]" aria-hidden="true" />
                  <span>{capability.summary}</span>
                </div>
                <span className="font-mono text-[10px] text-[#94A3B8]">
                  H.264 L{capability.h264Level} • VP9 L{capability.vp9Level} • HEVC L{capability.hevcLevel}
                </span>
              </div>
              {capability.warning && (
                <p className="mt-2 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[11px] leading-relaxed text-amber-200">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" aria-hidden="true" />
                  <span>{capability.warning}</span>
                </p>
              )}
            </div>
          )}

          {/* HandBrake 1.11 Desktop Companion Export */}
          <div className="rounded-xl border border-[#1F2937] bg-[#0F1624] p-3.5">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F8FAFC]">
                  <Terminal className="h-3.5 w-3.5 text-[#06B6D4]" aria-hidden="true" />
                  HandBrake 1.11 Exact Preset &amp; CLI Sync
                </div>
                <p className="mt-0.5 text-[11px] text-[#64748B]">
                  For multi-core native desktop speed on massive 8K 60/120 FPS files, export these exact settings to HandBrake.
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                <input
                  ref={presetInputRef}
                  type="file"
                  accept=".json,application/json"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleImportPresetJson(f);
                    e.target.value = "";
                  }}
                />
                <button
                  type="button"
                  onClick={() => presetInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#263248] bg-[#111827] px-2.5 py-1.5 text-[11px] font-medium text-[#F8FAFC] transition hover:border-[#06B6D4]/50"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Import Preset JSON
                </button>
                <button
                  type="button"
                  onClick={handleCopyCli}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#263248] bg-[#111827] px-2.5 py-1.5 text-[11px] font-medium text-[#F8FAFC] transition hover:border-[#06B6D4]/50"
                >
                  {copiedCli ? <Check className="h-3.5 w-3.5 text-[#10B981]" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedCli ? "Copied CLI" : "Copy HandBrakeCLI"}
                </button>
                <button
                  type="button"
                  onClick={handleExportPresetJson}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#263248] bg-[#111827] px-2.5 py-1.5 text-[11px] font-medium text-[#06B6D4] transition hover:border-[#06B6D4]/50"
                >
                  <FileJson className="h-3.5 w-3.5" />
                  Export Preset JSON
                </button>
              </div>
            </div>
          </div>

          {/* Encoded Output Download Banner */}
          {result && (
            <div className="flex flex-col gap-3 rounded-2xl border border-[#10B981]/35 bg-[#10B981]/10 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#10B981]" aria-hidden="true" />
                <div>
                  <div className="text-sm font-semibold text-[#F8FAFC]">
                    Encoded {result.width}×{result.height} @ {result.fps}fps (
                    {result.engineUsed === "webcodecs-gpu"
                      ? "WebCodecs GPU"
                      : result.engineUsed === "webcodecs-sw"
                      ? "WebCodecs Software"
                      : "MediaRecorder"}{" "}
                    • L{result.level})
                  </div>
                  <div className="mt-0.5 font-mono text-xs text-[#CBD5E1]">
                    {formatBytes(result.originalSize)} → {formatBytes(result.outputSize)}{" "}
                    {result.savedPercent > 0 && (
                      <span className="text-[#10B981]">
                        (-{result.savedPercent}% • {formatBytes(result.savedBytes)} saved)
                      </span>
                    )}
                  </div>
                  {result.fallbackNote && <p className="mt-1 text-[11px] text-[#94A3B8]">{result.fallbackNote}</p>}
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

        {/* Right Column — HandBrake Core Presets & Full Workload Controls */}
        <aside className="rounded-2xl border border-[#1F2937] bg-[#111827] p-5 lg:col-span-5">
          <div className="mb-3.5 flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#F8FAFC]">
              <SlidersHorizontal className="h-4 w-4 text-[#06B6D4]" aria-hidden="true" />
              HandBrake Core Presets
            </div>
            <span className="font-mono text-[11px] text-[#64748B]">Level {activeLevel}</span>
          </div>

          {/* 2x2 Primary Selectable Preset Cards */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {VIDEO_PRESETS.map((preset) => {
              const active = activePresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleSelectPreset(preset.id)}
                  className={`rounded-xl border p-3 text-left transition ${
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
                  <div className="mt-1 font-mono text-[10px] text-[#94A3B8]">{preset.subtitle}</div>
                </button>
              );
            })}
          </div>

          {/* High-Resolution / High-FPS Quick Strip (4K60, 4K120, 8K60, 8K120) */}
          <div className="mt-3">
            <div className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-[#64748B]">
              4K / 8K High Frame Rate Presets (CFR Exact)
            </div>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {HIGH_RES_PRESETS.map((preset) => {
                const active = activePresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleSelectPreset(preset.id)}
                    className={`rounded-lg border px-2 py-2 text-center font-mono text-[11px] font-semibold transition ${
                      active
                        ? "border-[#06B6D4] bg-[#06B6D4]/20 text-[#F8FAFC]"
                        : "border-[#1F2937] bg-[#0F1624] text-[#94A3B8] hover:border-[#263248] hover:text-[#F8FAFC]"
                    }`}
                  >
                    {preset.badge}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Output Format Segmented Tabs */}
          <div className="mt-4 space-y-1.5">
            <span className="block text-xs font-medium text-[#CBD5E1]">Output Format &amp; Codec</span>
            <div
              role="radiogroup"
              aria-label="Video output format"
              className="grid grid-cols-4 gap-1 rounded-xl border border-[#1F2937] bg-[#0F1624] p-1"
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
                    className={`rounded-lg px-1.5 py-1.5 font-mono text-[11px] font-semibold transition ${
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
          </div>

          {/* Rate Control Mode Tabs (Target Size / RF Quality / Bitrate Mbps) */}
          <div className="mt-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#CBD5E1]">Rate Control</span>
              <div className="inline-flex rounded-lg border border-[#1F2937] bg-[#0F1624] p-0.5 font-mono text-[10px]">
                {(
                  [
                    { id: "target-size", label: "Target MB" },
                    { id: "crf", label: "RF Quality" },
                    { id: "bitrate", label: "Bitrate" },
                  ] as Array<{ id: VideoRateMode; label: string }>
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setQualityMode(m.id)}
                    className={`rounded-md px-2 py-1 transition ${
                      qualityMode === m.id ? "bg-[#6366F1] text-white" : "text-[#94A3B8] hover:text-[#F8FAFC]"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {qualityMode === "target-size" && (
              <>
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="target-size-slider" className="text-[11px] text-[#94A3B8]">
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
                  value={targetSizeMB}
                  onChange={(e) => setTargetSizeMB(Number(e.target.value))}
                  style={{ "--slider-progress": `${((targetSizeMB - 25) / 475) * 100}%` } as React.CSSProperties}
                  className="flux-slider"
                />
              </>
            )}

            {qualityMode === "crf" && (
              <>
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="crf-slider" className="text-[11px] text-[#94A3B8]">
                    Constant Quality (Lower = Higher Fidelity)
                  </label>
                  <span className="rounded-md border border-[#06B6D4]/30 bg-[#06B6D4]/10 px-2 py-0.5 font-mono text-xs font-semibold text-[#06B6D4]">
                    RF {crf}
                  </span>
                </div>
                <input
                  id="crf-slider"
                  type="range"
                  min={14}
                  max={38}
                  step={1}
                  value={crf}
                  onChange={(e) => setCrf(Number(e.target.value))}
                  style={{ "--slider-progress": `${((crf - 14) / 24) * 100}%` } as React.CSSProperties}
                  className="flux-slider"
                />
              </>
            )}

            {qualityMode === "bitrate" && (
              <>
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="bitrate-slider" className="text-[11px] text-[#94A3B8]">
                    Average Video Bitrate (up to 320 Mbps for 8K120)
                  </label>
                  <span className="rounded-md border border-[#06B6D4]/30 bg-[#06B6D4]/10 px-2 py-0.5 font-mono text-xs font-semibold text-[#06B6D4]">
                    {bitrateMbps} Mbps
                  </span>
                </div>
                <input
                  id="bitrate-slider"
                  type="range"
                  min={1}
                  max={320}
                  step={1}
                  value={bitrateMbps}
                  onChange={(e) => setBitrateMbps(Number(e.target.value))}
                  style={{ "--slider-progress": `${((bitrateMbps - 1) / 319) * 100}%` } as React.CSSProperties}
                  className="flux-slider"
                />
              </>
            )}
          </div>

          {/* 2x2 Core Dropdowns: Resolution, Frame Rate, Audio Bitrate, Engine */}
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-xs">
              <span className="font-medium text-[#CBD5E1]">Resolution</span>
              <select
                value={resolution}
                onChange={(e) => setResolution(e.target.value as VideoResolutionOption)}
                className="w-full rounded-lg border border-[#1F2937] bg-[#0F1624] px-3 py-2 text-xs text-[#F8FAFC] hover:border-[#263248]"
              >
                <option value="original">Original (Source)</option>
                <option value="8k">8K UHD (7680×4320)</option>
                <option value="4k">4K UHD (3840×2160)</option>
                <option value="1440p">1440p 2K (2560×1440)</option>
                <option value="1080p">1080p Full HD</option>
                <option value="720p">720p HD</option>
                <option value="480p">480p</option>
              </select>
            </label>

            <label className="space-y-1 text-xs">
              <span className="font-medium text-[#CBD5E1]">Frame Rate</span>
              <select
                value={fpsOption}
                onChange={(e) => setFpsOption(e.target.value as VideoFpsOption)}
                className="w-full rounded-lg border border-[#1F2937] bg-[#0F1624] px-3 py-2 text-xs text-[#F8FAFC] hover:border-[#263248]"
              >
                {FPS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 text-xs">
              <span className="font-medium text-[#CBD5E1]">Audio Bitrate</span>
              <select
                value={audioBitrate}
                onChange={(e) => setAudioBitrate(e.target.value as VideoAudioBitrateOption)}
                className="w-full rounded-lg border border-[#1F2937] bg-[#0F1624] px-3 py-2 text-xs text-[#F8FAFC] hover:border-[#263248]"
              >
                <option value="320">320 kbps Studio</option>
                <option value="256">256 kbps High</option>
                <option value="192">192 kbps AAC/Opus</option>
                <option value="128">128 kbps Opus</option>
                <option value="96">96 kbps</option>
                <option value="mute">Mute / Strip Audio</option>
              </select>
            </label>

            <label className="space-y-1 text-xs">
              <span className="font-medium text-[#CBD5E1]">Engine Pipeline</span>
              <select
                value={enginePreference}
                onChange={(e) => setEnginePreference(e.target.value as VideoEnginePreference)}
                className="w-full rounded-lg border border-[#1F2937] bg-[#0F1624] px-3 py-2 text-xs text-[#F8FAFC] hover:border-[#263248]"
              >
                <option value="auto">Auto (GPU Preferred)</option>
                <option value="webcodecs-hw">WebCodecs GPU Hardware</option>
                <option value="webcodecs-sw">WebCodecs Software</option>
              </select>
            </label>
          </div>

          {/* Collapsible HandBrake Advanced Filters, Geometry & Trim */}
          <details className="mt-4 rounded-xl border border-[#1F2937] bg-[#0F1624]">
            <summary className="flex cursor-pointer list-none items-center justify-between px-3.5 py-2.5 text-xs font-semibold text-[#CBD5E1]">
              <span>HandBrake Filters, Cadence &amp; Trim</span>
              <ChevronDown className="h-4 w-4 text-[#06B6D4]" aria-hidden="true" />
            </summary>
            <div className="grid grid-cols-2 gap-3 border-t border-[#1F2937] p-3.5 text-xs">
              <label className="space-y-1">
                <span className="text-[#94A3B8]">Framerate Mode</span>
                <select
                  value={fpsMode}
                  onChange={(e) => setFpsMode(e.target.value as VideoFpsMode)}
                  className="w-full rounded-lg border border-[#1F2937] bg-[#111827] px-2.5 py-1.5 text-xs text-[#F8FAFC]"
                >
                  <option value="cfr">CFR (Constant)</option>
                  <option value="vfr">VFR (Peak / Source)</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[#94A3B8]">Encoder Speed</span>
                <select
                  value={encoderPreset}
                  onChange={(e) => setEncoderPreset(e.target.value as VideoEncoderPreset)}
                  className="w-full rounded-lg border border-[#1F2937] bg-[#111827] px-2.5 py-1.5 text-xs text-[#F8FAFC]"
                >
                  <option value="ultrafast">Ultrafast</option>
                  <option value="superfast">Superfast</option>
                  <option value="veryfast">Veryfast</option>
                  <option value="fast">Fast</option>
                  <option value="medium">Medium</option>
                  <option value="slow">Slow (Best Ratio)</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[#94A3B8]">Deinterlace</span>
                <select
                  value={deinterlace}
                  onChange={(e) => setDeinterlace(e.target.value as VideoDeinterlace)}
                  className="w-full rounded-lg border border-[#1F2937] bg-[#111827] px-2.5 py-1.5 text-xs text-[#F8FAFC]"
                >
                  <option value="off">Off</option>
                  <option value="yadif">Yadif</option>
                  <option value="bwdif">Bwdif (Higher Detail)</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[#94A3B8]">Denoise (hqdn3d)</span>
                <select
                  value={denoise}
                  onChange={(e) => setDenoise(e.target.value as VideoDenoise)}
                  className="w-full rounded-lg border border-[#1F2937] bg-[#111827] px-2.5 py-1.5 text-xs text-[#F8FAFC]"
                >
                  <option value="off">Off</option>
                  <option value="light">Light</option>
                  <option value="medium">Medium</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[#94A3B8]">Rotation</span>
                <select
                  value={rotation}
                  onChange={(e) => setRotation(Number(e.target.value) as VideoRotation)}
                  className="w-full rounded-lg border border-[#1F2937] bg-[#111827] px-2.5 py-1.5 text-xs text-[#F8FAFC]"
                >
                  <option value={0}>0° (Normal)</option>
                  <option value={90}>90° Clockwise</option>
                  <option value={180}>180°</option>
                  <option value={270}>270°</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[#94A3B8]">Aspect Fit</span>
                <select
                  value={fit}
                  onChange={(e) => setFit(e.target.value as VideoFitMode)}
                  className="w-full rounded-lg border border-[#1F2937] bg-[#111827] px-2.5 py-1.5 text-xs text-[#F8FAFC]"
                >
                  <option value="contain">Contain (Letterbox)</option>
                  <option value="cover">Cover (Fill/Crop)</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[#94A3B8]">Audio Channels</span>
                <select
                  value={audioChannels}
                  onChange={(e) => setAudioChannels(e.target.value as VideoAudioChannels)}
                  className="w-full rounded-lg border border-[#1F2937] bg-[#111827] px-2.5 py-1.5 text-xs text-[#F8FAFC]"
                >
                  <option value="stereo">Stereo (2.0)</option>
                  <option value="mono">Mono (1.0)</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[#94A3B8]">Volume ({Math.round(audioVolume * 100)}%)</span>
                <input
                  type="range"
                  min={0}
                  max={2}
                  step={0.1}
                  value={audioVolume}
                  onChange={(e) => setAudioVolume(Number(e.target.value))}
                  style={{ "--slider-progress": `${(audioVolume / 2) * 100}%` } as React.CSSProperties}
                  className="flux-slider"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[#94A3B8]">Trim Start (sec)</span>
                <input
                  type="number"
                  min={0}
                  max={Math.max(0, (metadata?.duration || 0) - 0.5)}
                  step={0.5}
                  value={startTime}
                  onChange={(e) => setStartTime(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full rounded-lg border border-[#1F2937] bg-[#111827] px-2.5 py-1.5 font-mono text-xs text-[#F8FAFC]"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[#94A3B8]">Trim End (sec)</span>
                <input
                  type="number"
                  min={0}
                  max={metadata?.duration || 0}
                  step={0.5}
                  value={Number(endTime.toFixed(1))}
                  onChange={(e) => setEndTime(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full rounded-lg border border-[#1F2937] bg-[#111827] px-2.5 py-1.5 font-mono text-xs text-[#F8FAFC]"
                />
              </label>

              <label className="col-span-2 flex cursor-pointer items-center justify-between pt-1">
                <span className="text-[#CBD5E1]">Allow adaptive downscale (Target MB mode only)</span>
                <input
                  type="checkbox"
                  checked={adaptiveScale}
                  onChange={(e) => setAdaptiveScale(e.target.checked)}
                  className="h-4 w-4 accent-[#06B6D4]"
                />
              </label>

              <div className="col-span-2 flex items-center gap-4">
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[#CBD5E1]">
                  <input type="checkbox" checked={flipH} onChange={(e) => setFlipH(e.target.checked)} className="accent-[#06B6D4]" />
                  Flip Horizontal
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[#CBD5E1]">
                  <input type="checkbox" checked={flipV} onChange={(e) => setFlipV(e.target.checked)} className="accent-[#06B6D4]" />
                  Flip Vertical
                </label>
              </div>
            </div>
          </details>

          {/* Planned Output Telemetry */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#1F2937] bg-[#0F1624] px-3.5 py-2.5 font-mono text-[11px] text-[#94A3B8]">
            <span className="inline-flex items-center gap-1.5">
              <Gauge className="h-3.5 w-3.5 text-[#06B6D4]" aria-hidden="true" />
              Planned Output
            </span>
            <span className="text-[#F8FAFC]">
              {projection.plan.width}×{projection.plan.height} • {Math.round(projection.plan.fps * 100) / 100}fps{" "}
              {fpsMode.toUpperCase()} • L{activeLevel} • {(projection.plan.videoBitrateBps / 1_000_000).toFixed(1)} Mbps
            </span>
          </div>

          {/* Primary Action + Progress Bar */}
          <div className="mt-4 space-y-2.5">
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
                  onClick={() => engineRef.current?.abort()}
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
                className="btn-gradient w-full rounded-xl px-5 py-3 text-sm font-semibold"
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
                ? `Frame ${progress?.currentFrame || 0}/${progress?.totalFrames || 0} • ${progress?.fps || "0"} fps • Speed ${progress?.speed || "—"}`
                : "Ready to Compress • Pure Native WebCodecs • Zero FFmpeg • No server uploads"}
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
