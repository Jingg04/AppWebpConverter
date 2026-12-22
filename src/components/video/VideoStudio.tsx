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
  Image as ImageIcon,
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
import Link from "next/link";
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
  VideoMotionMode,
  VideoPresetId,
  VideoRateMode,
  VideoResolutionOption,
  VideoRotation,
  VideoTranscodeProgress,
  VideoTranscodeResult,
} from "@/types";

function formatFps(fps: number): string {
  return String(Math.round(fps * 1000) / 1000);
}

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
  const timelineWrapRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const presetInputRef = useRef<HTMLInputElement | null>(null);
  const isScrubbingRef = useRef(false);
  const wasPlayingRef = useRef(false);

  const [metadata, setMetadata] = useState<VideoMetadata | null>(null);
  const [sourcePreviewUrl, setSourcePreviewUrl] = useState<string>("");
  const [result, setResult] = useState<VideoTranscodeResult | null>(null);
  const [previewingResult, setPreviewingResult] = useState(false);

  // HandBrake core + high-res controls
  const [activePresetId, setActivePresetId] = useState<VideoPresetId | null>("under-100mb-web");
  const [formatTab, setFormatTab] = useState<VideoFormatTab>("webm-vp9");
  const [qualityMode, setQualityMode] = useState<VideoRateMode>("target-size");
  const [targetSizeMB, setTargetSizeMB] = useState<number>(98.5);
  const [crf, setCrf] = useState<number>(26);
  const [bitrateMbps, setBitrateMbps] = useState<number>(35);
  const [adaptiveScale, setAdaptiveScale] = useState<boolean>(true);
  const [resolution, setResolution] = useState<VideoResolutionOption>("1080p");
  const [fpsOption, setFpsOption] = useState<VideoFpsOption>("30");
  const [fpsMode, setFpsMode] = useState<VideoFpsMode>("cfr");
  const [motionMode, setMotionMode] = useState<VideoMotionMode>("cadence");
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
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverPct, setHoverPct] = useState<number>(0);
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
          `Loaded "${file.name}" (${loaded.metadata.width}×${loaded.metadata.height} • ${formatFps(loaded.metadata.fps)} FPS).`,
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

  // Run live codec capability probe using the ACTUAL planned bitrate, rate mode, speed preset, and engine preference
  useEffect(() => {
    let cancelled = false;
    void probeVideoCapabilities(
      projection.plan.width,
      projection.plan.height,
      projection.plan.fps,
      activeFormatSpec.codec,
      {
        videoBps: projection.plan.videoBitrateBps,
        bitrateMode: qualityMode === "crf" ? "variable" : "constant",
        encoderPreset,
        preference: enginePreference,
      }
    ).then((report) => {
      if (!cancelled) setCapability(report);
    });
    return () => {
      cancelled = true;
    };
  }, [
    projection.plan.width,
    projection.plan.height,
    projection.plan.fps,
    projection.plan.videoBitrateBps,
    activeFormatSpec.codec,
    qualityMode,
    encoderPreset,
    enginePreference,
  ]);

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
      presetName: `Lucky Convertor - ${label}`,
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
          motionMode,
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
      setCurrentTime(0);
      setIsPlaying(false);
      setDuration(encoded.duration);
      setProgress(null);
      if (encoded.fallbackNote) notify(encoded.fallbackNote, "info");
      notify(
        `Encoded ${encoded.width}×${encoded.height} @ ${formatFps(encoded.fps)}fps (${encoded.frameCount || 0} frames, ${encoded.droppedFrames || 0
        } dropped) → ${formatBytes(encoded.outputSize)}.`,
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
  const effectiveDuration = useMemo(() => {
    if (Number.isFinite(duration) && duration > 0) return duration;
    if (previewingResult && result && Number.isFinite(result.duration) && result.duration > 0) return result.duration;
    if (metadata && Number.isFinite(metadata.duration) && metadata.duration > 0) return metadata.duration;
    return 0;
  }, [duration, previewingResult, result, metadata]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v || !activePlayerSrc) return;
    isScrubbingRef.current = false;
    wasPlayingRef.current = false;
    v.pause();
    v.currentTime = 0;
    setCurrentTime(0);
    setIsPlaying(false);
    setDuration(
      previewingResult && result?.duration
        ? result.duration
        : metadata?.duration || 0
    );
    v.load();
  }, [activePlayerSrc, previewingResult, result?.duration, metadata?.duration]);

  const seekVideoTo = useCallback(
    (rawSeconds: number, fast = false) => {
      const maxDur = effectiveDuration;
      if (!Number.isFinite(maxDur) || maxDur <= 0) return;
      const clamped = Math.max(0, Math.min(maxDur, rawSeconds));
      setCurrentTime(clamped);
      const v = videoRef.current as (HTMLVideoElement & { fastSeek?: (t: number) => void }) | null;
      if (!v) return;
      try {
        if (fast && maxDur > 30 && typeof v.fastSeek === "function") {
          v.fastSeek(clamped);
        } else {
          v.currentTime = clamped;
        }
      } catch {
        // Ignore seek errors before media metadata settles
      }
    },
    [effectiveDuration]
  );

  const handleTimelinePointerDown = () => {
    const v = videoRef.current;
    if (!v || !activePlayerSrc) return;
    isScrubbingRef.current = true;
    wasPlayingRef.current = !v.paused;
    if (!v.paused) v.pause();
  };

  const handleTimelinePointerEnd = (finalVal: number) => {
    if (!isScrubbingRef.current) return;
    isScrubbingRef.current = false;
    // Land on exact frame timestamp upon releasing drag
    seekVideoTo(finalVal, false);
    if (wasPlayingRef.current && videoRef.current) {
      wasPlayingRef.current = false;
      void videoRef.current.play().catch(() => { });
    }
  };

  const handleTimelineHover = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activePlayerSrc || effectiveDuration <= 0 || !timelineWrapRef.current) {
      setHoverTime(null);
      return;
    }
    const rect = timelineWrapRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    setHoverPct(ratio * 100);
    setHoverTime(ratio * effectiveDuration);
  };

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
    ? `${metadata.height >= 4320 ? "8K " : metadata.height >= 2160 ? "4K " : ""}${metadata.height}p • ${formatFps(metadata.fps)} FPS`
    : `${projection.plan.height >= 4320 ? "8K " : projection.plan.height >= 2160 ? "4K " : ""}${projection.plan.height}p • ${Math.round(projection.plan.fps)} FPS`;

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Mode Switcher matching Converter page */}
      <div className="flex items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Choose converter mode"
          className="inline-flex rounded-2xl border border-border-subtle bg-surface-2 p-1"
        >
          <Link
            href="/"
            role="tab"
            aria-selected="false"
            className="inline-flex min-h-10 items-center gap-2 rounded-xl px-4 py-1.5 text-sm font-medium text-text-secondary transition hover:text-text-primary"
          >
            <ImageIcon className="h-4 w-4" aria-hidden="true" />
            Photos
          </Link>
          <span
            role="tab"
            aria-selected="true"
            className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-surface px-4 py-1.5 text-sm font-semibold text-text-primary shadow-sm"
          >
            <Film className="h-4 w-4 text-cyan-accent" aria-hidden="true" />
            Videos
          </span>
        </div>

        <span className="emerald-badge hidden items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium sm:inline-flex">
          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
          100% On-Device
        </span>
      </div>

      {/* Clean Everyday Header */}
      <section className="surface-card relative overflow-hidden rounded-3xl px-5 py-4 sm:px-6 sm:py-5">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 h-52 w-52 rounded-full bg-cyan-accent/10 blur-3xl"
        />
        <div className="relative flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-emerald-accent/30 bg-gradient-to-br from-emerald-accent/18 via-cyan-accent/15 to-indigo-accent/18 text-cyan-accent">
              <Film className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-text-primary sm:text-xl">
                Video Convertor
              </h1>
              <p className="text-xs text-text-secondary sm:text-[13px]">
                Shrink, convert, or upscale up to 8K 120fps privately — zero uploads.
              </p>
            </div>
          </div>

          <span className="inline-flex w-fit rounded-full border border-cyan-accent/30 bg-cyan-accent/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-cyan-accent">
            480p → 8K • 120 FPS
          </span>
        </div>
      </section>

      {/* 2. Two-Column Studio Workspace */}
      <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-12">
        {/* Left Column — Preview, Drop Bar & Export */}
        <section className="flex flex-col gap-3.5 lg:col-span-7">
          {/* Top Metric Pills (shown when a video is loaded to keep screen calm) */}
          {metadata && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-surface px-3 py-1.5 font-mono text-xs text-text-strong">
                <span className="text-text-muted">Now:</span>
                <span className="font-semibold text-text-primary">{formatBytes(metadata.size)}</span>
                <span className="text-text-muted">•</span>
                <span>{projection.srcResLabel}</span>
              </div>

              <div className="emerald-badge inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-mono text-xs font-semibold">
                <span>Est:</span>
                <span>{formatBytes(projection.estBytes)}</span>
                <span className="hidden sm:inline">• {activeFormatSpec.label}</span>
                {projection.reductionPct > 0 && <span>(-{projection.reductionPct}%)</span>}
              </div>
            </div>
          )}

          {/* 16:9 Dark Video Preview Player */}
          <div
            ref={playerContainerRef}
            tabIndex={activePlayerSrc ? 0 : -1}
            onKeyDown={(e) => {
              if (!activePlayerSrc || effectiveDuration <= 0) return;
              const tag = (e.target as HTMLElement)?.tagName;
              if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
              if (e.key === "ArrowRight") {
                e.preventDefault();
                seekVideoTo(currentTime + (e.shiftKey ? 30 : 5), false);
              } else if (e.key === "ArrowLeft") {
                e.preventDefault();
                seekVideoTo(currentTime - (e.shiftKey ? 30 : 5), false);
              } else if (e.key === "Home") {
                e.preventDefault();
                seekVideoTo(0, false);
              } else if (e.key === "End") {
                e.preventDefault();
                seekVideoTo(effectiveDuration, false);
              } else if (e.key === " " && tag !== "BUTTON") {
                e.preventDefault();
                togglePlay();
              }
            }}
            style={{ colorScheme: "dark" }}
            className="overflow-hidden rounded-2xl border border-border-subtle bg-[#060911]"
          >
            <div className="relative aspect-video w-full bg-[#060911]">
              <span className="absolute right-3 top-3 z-20 rounded-md border border-white/15 bg-[#0B0F19]/80 px-2.5 py-1 font-mono text-[11px] font-semibold text-[#F8FAFC] backdrop-blur-md">
                {resBadgeText}
              </span>

              {result && (
                <div className="absolute left-3 top-3 z-20 inline-flex rounded-lg border border-border-subtle bg-[#0B0F19]/85 p-0.5 text-[11px] font-medium backdrop-blur-md">
                  <button
                    type="button"
                    onClick={() => setPreviewingResult(false)}
                    className={`rounded-md px-2.5 py-1 transition ${!previewingResult ? "bg-[#6366F1] text-white" : "text-[#CBD5E1]"
                      }`}
                  >
                    Source
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewingResult(true)}
                    className={`rounded-md px-2.5 py-1 transition ${previewingResult ? "bg-[#06B6D4] font-semibold text-[#041016]" : "text-[#CBD5E1]"
                      }`}
                  >
                    Encoded ({result.width}×{result.height} @ {formatFps(result.fps)}fps)
                  </button>
                </div>
              )}

              {activePlayerSrc ? (
                <video
                  ref={videoRef}
                  src={activePlayerSrc}
                  preload="auto"
                  playsInline
                  onClick={togglePlay}
                  onTimeUpdate={(e) => {
                    if (!isScrubbingRef.current) setCurrentTime(e.currentTarget.currentTime);
                  }}
                  onSeeked={(e) => {
                    if (!isScrubbingRef.current) setCurrentTime(e.currentTarget.currentTime);
                  }}
                  onLoadedMetadata={(e) => {
                    const d = e.currentTarget.duration;
                    if (Number.isFinite(d) && d > 0) setDuration(d);
                  }}
                  onDurationChange={(e) => {
                    const d = e.currentTarget.duration;
                    if (Number.isFinite(d) && d > 0) setDuration(d);
                  }}
                  onPlay={() => setIsPlaying(true)}
                  onPause={() => setIsPlaying(false)}
                  onEnded={() => setIsPlaying(false)}
                  className="h-full w-full cursor-pointer object-contain"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center px-6 text-center text-[#F8FAFC]">
                  <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#263248] bg-[#111827] text-[#22D3EE]">
                    <Film className="h-7 w-7" aria-hidden="true" />
                  </div>
                  <p className="text-sm font-semibold text-[#F8FAFC]">No Source Video Loaded</p>
                  <p className="mt-1 max-w-sm text-xs text-[#94A3B8]">
                    Drop any 480p, 1080p, 4K, or 8K clip (30/60/120 FPS) below — or generate a 60 FPS demo clip.
                  </p>
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="rounded-xl bg-indigo-accent px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#5558E8]"
                    >
                      Select Video
                    </button>
                    <button
                      type="button"
                      disabled={isGeneratingSample}
                      onClick={handleLoadSampleVideo}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#263248] bg-[#111827] px-4 py-2 text-xs font-medium text-[#22D3EE] transition hover:border-[#06B6D4]/60 disabled:opacity-50"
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
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#263248] bg-[#111827] text-[#F8FAFC] transition hover:border-[#06B6D4]/50 disabled:opacity-40"
              >
                {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              </button>
              <span className="shrink-0 font-mono text-[11px] tabular-nums text-[#CBD5E1]">
                {formatDuration(currentTime)}
              </span>
              <div
                ref={timelineWrapRef}
                onPointerMove={handleTimelineHover}
                onPointerLeave={() => setHoverTime(null)}
                className="relative flex min-w-0 flex-1 items-center"
              >
                {hoverTime !== null && activePlayerSrc && effectiveDuration > 0 && (
                  <span
                    aria-hidden="true"
                    style={{ left: `${Math.max(4, Math.min(96, hoverPct))}%` }}
                    className="pointer-events-none absolute -top-7 z-30 -translate-x-1/2 rounded border border-white/15 bg-[#0B0F19]/95 px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-[#22D3EE] shadow-lg"
                  >
                    {formatDuration(hoverTime)}
                  </span>
                )}
                <input
                  type="range"
                  min={0}
                  max={Math.max(0.1, effectiveDuration)}
                  step={effectiveDuration > 0 ? Math.max(0.01, Math.min(0.25, effectiveDuration / 2000)) : 0.05}
                  value={Math.min(currentTime, Math.max(0, effectiveDuration))}
                  disabled={!activePlayerSrc || effectiveDuration <= 0}
                  aria-label="Video playback timeline"
                  aria-valuetext={`${formatDuration(currentTime)} of ${formatDuration(effectiveDuration)}`}
                  onPointerDown={handleTimelinePointerDown}
                  onPointerUp={(e) => handleTimelinePointerEnd(Number(e.currentTarget.value))}
                  onPointerCancel={(e) => handleTimelinePointerEnd(Number(e.currentTarget.value))}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    seekVideoTo(val, isScrubbingRef.current);
                  }}
                  style={
                    {
                      "--slider-progress": `${effectiveDuration > 0 ? Math.min(100, (currentTime / effectiveDuration) * 100) : 0
                        }%`,
                    } as React.CSSProperties
                  }
                  className="flux-slider min-w-0 flex-1"
                />
              </div>
              <span className="shrink-0 font-mono text-[11px] tabular-nums text-[#94A3B8]">
                {formatDuration(effectiveDuration)}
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
                className="flux-slider hidden !w-20 shrink-0 sm:block"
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
            className={`flex cursor-pointer items-center justify-center gap-2.5 rounded-xl border border-dashed px-4 py-3 text-xs transition ${isDragging
                ? "dropzone-active border-cyan-accent bg-surface-2 text-text-primary"
                : "border-border-hover bg-surface text-text-secondary hover:border-indigo-accent/60 hover:text-text-primary"
              }`}
          >
            <UploadCloud className="h-4 w-4 text-cyan-accent" aria-hidden="true" />
            <span>
              {metadata
                ? "Tap or drop to load another video • Max 4GB MP4, MKV, MOV, WebM"
                : "Tap or drop a video here • Max 4GB MP4, MKV, MOV, WebM"}
            </span>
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
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 font-mono text-[11px] text-text-muted">
            <span className="truncate text-text-secondary">{metadata ? metadata.name : "Awaiting video source"}</span>
            <span aria-hidden="true">•</span>
            <span>{metadata ? `${metadata.width}×${metadata.height}` : "—"}</span>
            <span aria-hidden="true">•</span>
            <span>
              {metadata
                ? `${Math.round(metadata.fps * 100) / 100} FPS${metadata.isVfr ? " (VFR)" : " (CFR)"}`
                : "—"}
            </span>
            <span aria-hidden="true">•</span>
            <span>
              {metadata
                ? metadata.videoCodecString
                  ? `${metadata.codecLabel} (${metadata.videoCodecString})`
                  : metadata.codecLabel
                : "—"}
            </span>
            {metadata?.frameCount ? (
              <>
                <span aria-hidden="true">•</span>
                <span>{metadata.frameCount.toLocaleString()} frames</span>
              </>
            ) : null}
            {metadata?.hasAudio !== undefined ? (
              <>
                <span aria-hidden="true">•</span>
                <span>
                  {metadata.hasAudio
                    ? `${metadata.audioCodecLabel || "Audio"}${metadata.audioSampleRate ? ` ${Math.round(metadata.audioSampleRate / 1000)}kHz` : ""}`
                    : "No Audio"}
                </span>
              </>
            ) : null}
            <span aria-hidden="true">•</span>
            <span>{metadata ? formatDuration(metadata.duration) : "00:00"}</span>
          </div>

          {/* Live Hardware Probe & HandBrake Desktop Sync (collapsible for clean daily view) */}
          <details className="surface-card rounded-2xl">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-4 py-2.5 text-xs font-semibold text-text-strong">
              <span className="inline-flex min-w-0 items-center gap-2">
                <Cpu className="h-4 w-4 shrink-0 text-cyan-accent" aria-hidden="true" />
                <span className="truncate">
                  {capability ? capability.summary : "Compatibility & Desktop HandBrake Export"}
                </span>
              </span>
              <ChevronDown className="h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
            </summary>
            <div className="space-y-3 border-t border-border-subtle p-4 text-xs">
              {capability && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-text-secondary">
                    <span>Codec Levels</span>
                    <span>
                      H.264 L{capability.h264Level} • VP9 L{capability.vp9Level} • HEVC L{capability.hevcLevel}
                    </span>
                  </div>
                  {capability.warning && (
                    <p className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-text">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-text" aria-hidden="true" />
                      <span>{capability.warning}</span>
                    </p>
                  )}
                </div>
              )}

              <div className="rounded-xl border border-border-subtle bg-surface-2 p-3.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-text-primary">
                  <Terminal className="h-3.5 w-3.5 text-cyan-accent" aria-hidden="true" />
                  HandBrake 1.11 Exact Preset &amp; CLI Sync
                </div>
                <p className="mt-1 text-[11px] text-text-muted">
                  Export these exact settings for multi-core desktop speed on huge 8K files.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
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
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border-hover bg-surface px-3 py-1.5 text-[11px] font-medium text-text-primary transition hover:border-cyan-accent/50"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Import Preset
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyCli}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border-hover bg-surface px-3 py-1.5 text-[11px] font-medium text-text-primary transition hover:border-cyan-accent/50"
                  >
                    {copiedCli ? <Check className="h-3.5 w-3.5 text-emerald-accent" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedCli ? "Copied CLI" : "Copy CLI"}
                  </button>
                  <button
                    type="button"
                    onClick={handleExportPresetJson}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border-hover bg-surface px-3 py-1.5 text-[11px] font-medium text-cyan-accent transition hover:border-cyan-accent/50"
                  >
                    <FileJson className="h-3.5 w-3.5" />
                    Export Preset
                  </button>
                </div>
              </div>
            </div>
          </details>

          {/* Encoded Output Download Banner */}
          {result && (
            <div className="flex flex-col gap-3 rounded-2xl border border-emerald-accent/35 bg-emerald-accent/10 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-accent" aria-hidden="true" />
                <div>
                  <div className="text-sm font-semibold text-text-primary">
                    Encoded {result.width}×{result.height} @ {formatFps(result.fps)}fps (
                    {result.engineUsed === "webcodecs-gpu"
                      ? "WebCodecs GPU"
                      : result.engineUsed === "webcodecs-sw"
                        ? "WebCodecs Software"
                        : "MediaRecorder"}{" "}
                    • {result.pipeline === "webcodecs-demux"
                      ? "Offline Exact"
                      : result.pipeline === "webcodecs-seek"
                        ? "Seek Exact"
                        : "Live Capture"}{" "}
                    • L{result.level})
                  </div>
                  <div className="mt-0.5 font-mono text-xs text-text-strong">
                    {formatBytes(result.originalSize)} → {formatBytes(result.outputSize)}{" "}
                    {result.savedPercent > 0 && (
                      <span className="text-emerald-accent">
                        (-{result.savedPercent}% • {formatBytes(result.savedBytes)} saved)
                      </span>
                    )}
                    {result.frameCount ? (
                      <span className="ml-2 text-text-secondary">
                        • {result.frameCount.toLocaleString()} frames
                        {result.droppedFrames === 0 ? " • 0 dropped" : result.droppedFrames ? ` • ${result.droppedFrames} dropped` : ""}
                        {result.fpsMode ? ` (${result.fpsMode.toUpperCase()})` : ""}
                      </span>
                    ) : null}
                  </div>
                  {result.fallbackNote && <p className="mt-1 text-[11px] text-text-secondary">{result.fallbackNote}</p>}
                </div>
              </div>
              <button
                type="button"
                onClick={() => triggerBlobDownload(result.blob, result.fileName)}
                className="btn-gradient inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Download {result.format.toUpperCase()}
              </button>
            </div>
          )}
        </section>

        {/* Right Column — Simple Everyday Presets & Controls */}
        <aside className="surface-card rounded-3xl p-4 sm:p-5 lg:col-span-5">
          <div className="mb-3.5 flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-text-primary">
              <SlidersHorizontal className="h-4 w-4 text-cyan-accent" aria-hidden="true" />
              Quick Presets
            </div>
            <span className="font-mono text-[11px] text-text-muted">
              {activePresetId ? `L${activeLevel}` : `Custom • L${activeLevel}`}
            </span>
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
                  className={`rounded-xl border p-3 text-left transition ${active
                      ? "border-cyan-accent/70 bg-gradient-to-br from-indigo-accent/20 to-cyan-accent/15 shadow-[0_0_24px_-6px_rgba(6,182,212,0.5)]"
                      : "border-border-subtle bg-surface-2 hover:border-border-hover"
                    }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-text-primary">{preset.name}</span>
                    {preset.badge && (
                      <span className="rounded border border-cyan-accent/40 bg-cyan-accent/15 px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-wider text-cyan-accent">
                        {preset.badge}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 font-mono text-[10px] text-text-secondary">{preset.subtitle}</div>
                </button>
              );
            })}
          </div>

          {/* High-Resolution / High-FPS Quick Strip (4K60, 4K120, 8K60, 8K120) */}
          <div className="mt-3">
            <div className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-text-muted">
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
                    className={`min-h-11 rounded-xl border px-2 py-2 text-center font-mono text-[11px] font-semibold transition ${active
                        ? "border-cyan-accent bg-cyan-accent/20 text-text-primary"
                        : "border-border-subtle bg-surface-2 text-text-secondary hover:border-border-hover hover:text-text-primary"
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
            <span className="block text-xs font-medium text-text-strong">Output Format &amp; Codec</span>
            <div
              role="radiogroup"
              aria-label="Video output format"
              className="grid grid-cols-4 gap-1 rounded-xl border border-border-subtle bg-surface-2 p-1"
            >
              {FORMAT_TABS.map((tab) => {
                const active = formatTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      setActivePresetId(null);
                      setFormatTab(tab.id);
                    }}
                    className={`min-h-11 rounded-xl px-1.5 py-1.5 font-mono text-[11px] font-semibold transition ${active
                        ? "bg-gradient-to-r from-indigo-accent to-cyan-accent text-white"
                        : "text-text-secondary hover:text-text-primary"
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
              <span className="text-xs font-medium text-text-strong">Rate Control</span>
              <div className="inline-flex rounded-lg border border-border-subtle bg-surface-2 p-0.5 font-mono text-[10px]">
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
                    className={`rounded-md px-2 py-1 transition ${qualityMode === m.id ? "bg-indigo-accent text-white" : "text-text-secondary hover:text-text-primary"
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
                  <label htmlFor="target-size-slider" className="text-[11px] text-text-secondary">
                    Target File Size (Max Budget)
                  </label>
                  <span className="rounded-md border border-cyan-accent/30 bg-cyan-accent/10 px-2 py-0.5 font-mono text-xs font-semibold text-cyan-accent">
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
                  <label htmlFor="crf-slider" className="text-[11px] text-text-secondary">
                    Constant Quality (Lower = Higher Fidelity)
                  </label>
                  <span className="rounded-md border border-cyan-accent/30 bg-cyan-accent/10 px-2 py-0.5 font-mono text-xs font-semibold text-cyan-accent">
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
                  <label htmlFor="bitrate-slider" className="text-[11px] text-text-secondary">
                    Average Video Bitrate (up to 320 Mbps for 8K120)
                  </label>
                  <span className="rounded-md border border-cyan-accent/30 bg-cyan-accent/10 px-2 py-0.5 font-mono text-xs font-semibold text-cyan-accent">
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
              <span className="font-medium text-text-strong">Resolution</span>
              <select
                value={resolution}
                onChange={(e) => {
                  setActivePresetId(null);
                  setResolution(e.target.value as VideoResolutionOption);
                }}
                className="min-h-11 w-full rounded-xl border border-border-subtle bg-surface-2 px-3 py-2 text-xs text-text-primary hover:border-border-hover"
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
              <span className="font-medium text-text-strong">Frame Rate</span>
              <select
                value={fpsOption}
                onChange={(e) => {
                  setActivePresetId(null);
                  setFpsOption(e.target.value as VideoFpsOption);
                }}
                className="min-h-11 w-full rounded-xl border border-border-subtle bg-surface-2 px-3 py-2 text-xs text-text-primary hover:border-border-hover"
              >
                {FPS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 text-xs">
              <span className="font-medium text-text-strong">Audio Bitrate</span>
              <select
                value={audioBitrate}
                onChange={(e) => setAudioBitrate(e.target.value as VideoAudioBitrateOption)}
                className="min-h-11 w-full rounded-xl border border-border-subtle bg-surface-2 px-3 py-2 text-xs text-text-primary hover:border-border-hover"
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
              <span className="font-medium text-text-strong">Engine Pipeline</span>
              <select
                value={enginePreference}
                onChange={(e) => setEnginePreference(e.target.value as VideoEnginePreference)}
                className="min-h-11 w-full rounded-xl border border-border-subtle bg-surface-2 px-3 py-2 text-xs text-text-primary hover:border-border-hover"
              >
                <option value="auto">Auto (GPU Preferred)</option>
                <option value="webcodecs-hw">WebCodecs GPU Hardware</option>
                <option value="webcodecs-sw">WebCodecs Software</option>
              </select>
            </label>
          </div>

          {/* Collapsible HandBrake Advanced Filters, Geometry & Trim */}
          <details className="mt-4 rounded-xl border border-border-subtle bg-surface-2">
            <summary className="flex cursor-pointer list-none items-center justify-between px-3.5 py-2.5 text-xs font-semibold text-text-strong">
              <span>HandBrake Filters, Cadence &amp; Trim</span>
              <ChevronDown className="h-4 w-4 text-cyan-accent" aria-hidden="true" />
            </summary>
            <div className="grid grid-cols-2 gap-3 border-t border-border-subtle p-3.5 text-xs">
              <label className="space-y-1">
                <span className="text-text-secondary">Framerate Mode</span>
                <select
                  value={fpsMode}
                  onChange={(e) => setFpsMode(e.target.value as VideoFpsMode)}
                  className="w-full rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-text-primary"
                >
                  <option value="cfr">CFR (Constant Exact)</option>
                  <option value="vfr">VFR (Peak / Source)</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-text-secondary">Motion Upsampling</span>
                <select
                  value={motionMode}
                  onChange={(e) => setMotionMode(e.target.value as VideoMotionMode)}
                  className="w-full rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-text-primary"
                >
                  <option value="cadence">Crisp Exact Cadence</option>
                  <option value="blend">Smooth Frame Blend</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-text-secondary">Encoder Speed</span>
                <select
                  value={encoderPreset}
                  onChange={(e) => setEncoderPreset(e.target.value as VideoEncoderPreset)}
                  className="w-full rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-text-primary"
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
                <span className="text-text-secondary">Deinterlace</span>
                <select
                  value={deinterlace}
                  onChange={(e) => setDeinterlace(e.target.value as VideoDeinterlace)}
                  className="w-full rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-text-primary"
                >
                  <option value="off">Off</option>
                  <option value="yadif">Yadif</option>
                  <option value="bwdif">Bwdif (Higher Detail)</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-text-secondary">Denoise (hqdn3d)</span>
                <select
                  value={denoise}
                  onChange={(e) => setDenoise(e.target.value as VideoDenoise)}
                  className="w-full rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-text-primary"
                >
                  <option value="off">Off</option>
                  <option value="light">Light</option>
                  <option value="medium">Medium</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-text-secondary">Rotation</span>
                <select
                  value={rotation}
                  onChange={(e) => setRotation(Number(e.target.value) as VideoRotation)}
                  className="w-full rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-text-primary"
                >
                  <option value={0}>0° (Normal)</option>
                  <option value={90}>90° Clockwise</option>
                  <option value={180}>180°</option>
                  <option value={270}>270°</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-text-secondary">Aspect Fit</span>
                <select
                  value={fit}
                  onChange={(e) => setFit(e.target.value as VideoFitMode)}
                  className="w-full rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-text-primary"
                >
                  <option value="contain">Contain (Letterbox)</option>
                  <option value="cover">Cover (Fill/Crop)</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-text-secondary">Audio Channels</span>
                <select
                  value={audioChannels}
                  onChange={(e) => setAudioChannels(e.target.value as VideoAudioChannels)}
                  className="w-full rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-text-primary"
                >
                  <option value="stereo">Stereo (2.0)</option>
                  <option value="mono">Mono (1.0)</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-text-secondary">Volume ({Math.round(audioVolume * 100)}%)</span>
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
                <span className="text-text-secondary">Trim Start (sec)</span>
                <input
                  type="number"
                  min={0}
                  max={Math.max(0, (metadata?.duration || 0) - 0.5)}
                  step={0.5}
                  value={startTime}
                  onChange={(e) => setStartTime(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 font-mono text-xs text-text-primary"
                />
              </label>

              <label className="space-y-1">
                <span className="text-text-secondary">Trim End (sec)</span>
                <input
                  type="number"
                  min={0}
                  max={metadata?.duration || 0}
                  step={0.5}
                  value={Number(endTime.toFixed(1))}
                  onChange={(e) => setEndTime(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 font-mono text-xs text-text-primary"
                />
              </label>

              <label className="col-span-2 flex cursor-pointer items-center justify-between pt-1">
                <span className="text-text-strong">Allow adaptive downscale (Target MB mode only)</span>
                <input
                  type="checkbox"
                  checked={adaptiveScale}
                  onChange={(e) => setAdaptiveScale(e.target.checked)}
                  className="h-4 w-4 accent-cyan-accent"
                />
              </label>

              <div className="col-span-2 flex items-center gap-4">
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-text-strong">
                  <input type="checkbox" checked={flipH} onChange={(e) => setFlipH(e.target.checked)} className="accent-cyan-accent" />
                  Flip Horizontal
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-text-strong">
                  <input type="checkbox" checked={flipV} onChange={(e) => setFlipV(e.target.checked)} className="accent-cyan-accent" />
                  Flip Vertical
                </label>
              </div>
            </div>
          </details>

          {/* Planned Output Telemetry */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-subtle bg-surface-2 px-3.5 py-2.5 font-mono text-[11px] text-text-secondary">
            <span className="inline-flex items-center gap-1.5">
              <Gauge className="h-3.5 w-3.5 text-cyan-accent" aria-hidden="true" />
              Planned Output
            </span>
            <span className="text-text-primary">
              {projection.plan.width}×{projection.plan.height} • {Math.round(projection.plan.fps * 100) / 100}fps{" "}
              {fpsMode.toUpperCase()} • L{activeLevel} • {(projection.plan.videoBitrateBps / 1_000_000).toFixed(1)} Mbps
            </span>
          </div>
          {metadata && projection.plan.fps > metadata.fps * 1.15 && motionMode === "cadence" && (
            <p className="mt-2 rounded-lg border border-cyan-accent/25 bg-cyan-accent/10 px-3 py-1.5 text-[11px] text-text-strong">
              Source is {Math.round(metadata.fps * 100) / 100} FPS → {Math.round(projection.plan.fps * 100) / 100} FPS. For smoother intermediate motion when upsampling, select{" "}
              <button
                type="button"
                onClick={() => setMotionMode("blend")}
                className="font-semibold text-cyan-accent underline decoration-cyan-accent/50 underline-offset-2"
              >
                Smooth Frame Blend
              </button>{" "}
              in HandBrake Filters.
            </p>
          )}

          {/* Primary Action + Progress Bar */}
          <div className="mt-4 space-y-2.5">
            {isEncoding ? (
              <div className="flex gap-2">
                <div className="relative flex-1 overflow-hidden rounded-xl border border-cyan-accent/45 bg-surface-2 px-4 py-3">
                  <div
                    className="absolute inset-y-0 left-0 bg-gradient-to-r from-indigo-accent/40 to-cyan-accent/40 transition-[width] duration-200"
                    style={{ width: `${progress?.progress || 4}%` }}
                  />
                  <div className="relative flex items-center justify-between font-mono text-xs font-semibold text-text-primary">
                    <span className="truncate">{progress?.stage || "Encoding…"}</span>
                    <span className="text-cyan-accent">{progress?.progress || 0}%</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => engineRef.current?.abort()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 text-xs font-semibold text-rose-text hover:bg-rose-500/25"
                >
                  <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  Stop
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleStartCompression}
                className="btn-gradient min-h-12 w-full rounded-2xl px-5 py-3 text-sm font-semibold"
              >
                Convert Video
              </button>
            )}

            <div className="h-1.5 w-full overflow-hidden rounded-full bg-border-subtle">
              <div
                className="h-full rounded-full bg-gradient-to-r from-indigo-accent to-cyan-accent transition-[width] duration-300"
                style={{ width: `${isEncoding ? progress?.progress || 6 : result ? 100 : 0}%` }}
              />
            </div>

            <p className="text-center font-mono text-[11px] text-text-muted">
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
