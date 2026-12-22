import { getBaseName, sanitizeFilename } from "@/lib/utils";
import type {
  VideoAudioBitrateOption,
  VideoAudioChannels,
  VideoDeinterlace,
  VideoDenoise,
  VideoEncoderPreset,
  VideoFitMode,
  VideoFormatTab,
  VideoFpsMode,
  VideoFpsOption,
  VideoPresetId,
  VideoRateMode,
  VideoResolutionOption,
  VideoRotation,
} from "@/types";

export interface VideoPresetCardDef {
  id: VideoPresetId;
  name: string;
  subtitle: string;
  badge?: string;
  tier: "core" | "highres";
  formatTab: VideoFormatTab;
  resolution: VideoResolutionOption;
  fpsOption: VideoFpsOption;
  fpsMode: VideoFpsMode;
  qualityMode: VideoRateMode;
  targetSizeMB: number;
  crf: number;
  bitrateMbps: number;
  adaptiveScale: boolean;
  encoderPreset: VideoEncoderPreset;
  audioBitrateOption: VideoAudioBitrateOption;
}

export const VIDEO_PRESETS: VideoPresetCardDef[] = [
  {
    id: "fast-1080p30",
    name: "Fast 1080p30",
    subtitle: "Standard 30fps • H.264",
    tier: "core",
    formatTab: "mp4-h264",
    resolution: "1080p",
    fpsOption: "30",
    fpsMode: "cfr",
    qualityMode: "crf",
    targetSizeMB: 120,
    crf: 22,
    bitrateMbps: 6,
    adaptiveScale: false,
    encoderPreset: "veryfast",
    audioBitrateOption: "192",
  },
  {
    id: "under-100mb-web",
    name: "Under 100MB Web",
    subtitle: "Smart bitrate • WebM VP9",
    badge: "OPTIMIZED",
    tier: "core",
    formatTab: "webm-vp9",
    resolution: "1080p",
    fpsOption: "30",
    fpsMode: "cfr",
    qualityMode: "target-size",
    targetSizeMB: 98.5,
    crf: 26,
    bitrateMbps: 4,
    adaptiveScale: true,
    encoderPreset: "veryfast",
    audioBitrateOption: "128",
  },
  {
    id: "vp9-lossless-like",
    name: "VP9 Lossless-Like",
    subtitle: "Max quality • WebM VP9",
    tier: "core",
    formatTab: "webm-vp9",
    resolution: "original",
    fpsOption: "source",
    fpsMode: "vfr",
    qualityMode: "crf",
    targetSizeMB: 250,
    crf: 17,
    bitrateMbps: 24,
    adaptiveScale: false,
    encoderPreset: "medium",
    audioBitrateOption: "192",
  },
  {
    id: "discord-slack-25mb",
    name: "Discord / Slack 25MB",
    subtitle: "Target 25MB compression",
    tier: "core",
    formatTab: "mp4-h264",
    resolution: "720p",
    fpsOption: "30",
    fpsMode: "cfr",
    qualityMode: "target-size",
    targetSizeMB: 25,
    crf: 28,
    bitrateMbps: 2.5,
    adaptiveScale: true,
    encoderPreset: "veryfast",
    audioBitrateOption: "96",
  },
];

export const HIGH_RES_PRESETS: VideoPresetCardDef[] = [
  {
    id: "hb-4k-60",
    name: "4K 60fps",
    subtitle: "2160p60 CFR • L5.2",
    badge: "4K60",
    tier: "highres",
    formatTab: "mp4-h264",
    resolution: "4k",
    fpsOption: "60",
    fpsMode: "cfr",
    qualityMode: "crf",
    targetSizeMB: 300,
    crf: 20,
    bitrateMbps: 35,
    adaptiveScale: false,
    encoderPreset: "fast",
    audioBitrateOption: "192",
  },
  {
    id: "hb-4k-120",
    name: "4K 120fps",
    subtitle: "2160p120 CFR • L6.0",
    badge: "4K120",
    tier: "highres",
    formatTab: "mp4-h264",
    resolution: "4k",
    fpsOption: "120",
    fpsMode: "cfr",
    qualityMode: "crf",
    targetSizeMB: 450,
    crf: 20,
    bitrateMbps: 60,
    adaptiveScale: false,
    encoderPreset: "veryfast",
    audioBitrateOption: "256",
  },
  {
    id: "hb-8k-60",
    name: "8K 60fps",
    subtitle: "4320p60 CFR • L6.1",
    badge: "8K60",
    tier: "highres",
    formatTab: "mp4-h265",
    resolution: "8k",
    fpsOption: "60",
    fpsMode: "cfr",
    qualityMode: "crf",
    targetSizeMB: 500,
    crf: 20,
    bitrateMbps: 95,
    adaptiveScale: false,
    encoderPreset: "veryfast",
    audioBitrateOption: "256",
  },
  {
    id: "hb-8k-120",
    name: "8K 120fps",
    subtitle: "4320p120 CFR • L6.2",
    badge: "8K120",
    tier: "highres",
    formatTab: "mp4-h265",
    resolution: "8k",
    fpsOption: "120",
    fpsMode: "cfr",
    qualityMode: "crf",
    targetSizeMB: 500,
    crf: 20,
    bitrateMbps: 160,
    adaptiveScale: false,
    encoderPreset: "ultrafast",
    audioBitrateOption: "320",
  },
];

export const ALL_VIDEO_PRESETS: VideoPresetCardDef[] = [...VIDEO_PRESETS, ...HIGH_RES_PRESETS];

export const RESOLUTION_MAP: Record<Exclude<VideoResolutionOption, "original">, [number, number]> = {
  "8k": [7680, 4320],
  "4k": [3840, 2160],
  "1440p": [2560, 1440],
  "1080p": [1920, 1080],
  "720p": [1280, 720],
  "480p": [854, 480],
};

export const FPS_OPTIONS: Array<{ value: VideoFpsOption; label: string }> = [
  { value: "source", label: "Same as source" },
  { value: "23.976", label: "23.976 FPS (Cinema)" },
  { value: "24", label: "24 FPS" },
  { value: "25", label: "25 FPS (PAL)" },
  { value: "29.97", label: "29.97 FPS (NTSC)" },
  { value: "30", label: "30 FPS" },
  { value: "48", label: "48 FPS" },
  { value: "50", label: "50 FPS" },
  { value: "59.94", label: "59.94 FPS" },
  { value: "60", label: "60 FPS" },
  { value: "120", label: "120 FPS (HFR)" },
];

export interface CodecLevelInfo {
  h264: string;
  h264Codec: string;
  vp9: string;
  vp9Codec: string;
  hevc: string;
  hevcCodec: string;
  av1: string;
  av1Codec: string;
}

export interface FpsRational {
  num: number;
  den: number;
  fps: number;
}

/**
 * Returns an exact rational frame rate (e.g. 24000/1001 for 23.976, 60000/1001 for 59.94)
 * so CFR frame timestamps never drift over long clips.
 */
export function resolveFpsRational(fpsOption: VideoFpsOption, sourceFps: number): FpsRational {
  switch (fpsOption) {
    case "23.976":
      return { num: 24000, den: 1001, fps: 24000 / 1001 };
    case "29.97":
      return { num: 30000, den: 1001, fps: 30000 / 1001 };
    case "59.94":
      return { num: 60000, den: 1001, fps: 60000 / 1001 };
    case "24":
    case "25":
    case "30":
    case "48":
    case "50":
    case "60":
    case "120": {
      const n = Number(fpsOption);
      return { num: n, den: 1, fps: n };
    }
    case "source":
    default: {
      const s = Math.max(1, Number(sourceFps) || 30);
      const ntscCandidates: Array<{ num: number; den: number; fps: number }> = [
        { num: 24000, den: 1001, fps: 24000 / 1001 },
        { num: 24, den: 1, fps: 24 },
        { num: 25, den: 1, fps: 25 },
        { num: 30000, den: 1001, fps: 30000 / 1001 },
        { num: 30, den: 1, fps: 30 },
        { num: 48, den: 1, fps: 48 },
        { num: 50, den: 1, fps: 50 },
        { num: 60000, den: 1001, fps: 60000 / 1001 },
        { num: 60, den: 1, fps: 60 },
        { num: 120000, den: 1001, fps: 120000 / 1001 },
        { num: 120, den: 1, fps: 120 },
      ];
      let best: FpsRational | null = null;
      let bestErr = 0.015;
      for (const c of ntscCandidates) {
        const err = Math.abs(s - c.fps) / c.fps;
        if (err < bestErr) {
          bestErr = err;
          best = c;
        }
      }
      if (best) return best;
      const rounded = Math.round(s);
      if (Math.abs(s - rounded) < 0.15) return { num: Math.max(1, rounded), den: 1, fps: Math.max(1, rounded) };
      const num = Math.max(1, Math.round(s * 1000));
      return { num, den: 1000, fps: num / 1000 };
    }
  }
}

/**
 * Computes standards-compliant codec level identifiers covering 480p through 8K 120 FPS.
 * Macroblock rate (MB/s) = ceil(w/16) * ceil(h/16) * fps.
 * Luma sample rate (samples/s) = w * h * fps (used by VP9, HEVC, and AV1 tables).
 */
export function resolveCodecLevels(width: number, height: number, fps: number): CodecLevelInfo {
  const safeW = Math.max(2, width);
  const safeH = Math.max(2, height);
  const safeFps = Math.max(1, fps);
  const pixels = Math.max(1, safeW * safeH);
  const maxDim = Math.max(safeW, safeH);
  const mbPerSec = Math.ceil(safeW / 16) * Math.ceil(safeH / 16) * safeFps;
  const sampleRate = pixels * safeFps;

  // H.264 / AVC levels (ITU-T H.264 Table A-1 exact MaxMBPS & MaxFS ceilings)
  // 4.0: 245760, 4.2: 522240, 5.1: 983040, 5.2: 2073600, 6.0: 4177920, 6.1: 8355840, 6.2: 16711680
  let h264 = "4.0";
  let h264Codec = "avc1.640028";
  if (pixels > 3840 * 2176 || mbPerSec > 2_073_600 || maxDim > 4096) {
    if (mbPerSec > 8_355_840) {
      h264 = "6.2";
      h264Codec = "avc1.64003E"; // Up to 8K 120fps (16,711,680 MB/s)
    } else if (mbPerSec > 4_177_920) {
      h264 = "6.1";
      h264Codec = "avc1.64003D"; // Up to 8K 60fps (8,355,840 MB/s)
    } else {
      h264 = "6.0";
      h264Codec = "avc1.64003C"; // Up to 8K 30fps / 4K 120fps (4,177,920 MB/s)
    }
  } else if (pixels > 1920 * 1088 || mbPerSec > 522_240) {
    if (mbPerSec > 983_040) {
      h264 = "5.2";
      h264Codec = "avc1.640034"; // 4K 60fps / 1440p 120fps
    } else {
      h264 = "5.1";
      h264Codec = "avc1.640033"; // 4K 30fps / 1440p 60fps / 1080p 120fps
    }
  } else if (pixels > 1280 * 720 || mbPerSec > 245_760) {
    if (mbPerSec > 245_760) {
      h264 = "4.2";
      h264Codec = "avc1.64002A"; // 1080p 60fps / 720p 120fps
    }
  } else if (mbPerSec <= 108_000) {
    h264 = "3.1";
    h264Codec = "avc1.4D401F"; // Up to 720p 30fps
  } else if (mbPerSec <= 216_000) {
    h264 = "3.2";
    h264Codec = "avc1.640020"; // Up to 720p 60fps
  }

  // VP9 levels (exact MaxLumaSR: 3.1=108M, 4.0=125M, 4.1=133M, 5.0=267M, 5.1=534M, 5.2=1069M, 6.0=1069M, 6.1=2139M, 6.2=4278M)
  let vp9 = "4.1";
  let vp9Codec = "vp09.00.41.08";
  if (pixels > 3840 * 2176 || sampleRate > 1_069_547_520) {
    if (sampleRate > 2_139_095_040) {
      vp9 = "6.2";
      vp9Codec = "vp09.00.62.08";
    } else if (sampleRate > 1_069_547_520) {
      vp9 = "6.1";
      vp9Codec = "vp09.00.61.08";
    } else {
      vp9 = "6.0";
      vp9Codec = "vp09.00.60.08";
    }
  } else if (pixels > 1920 * 1088 || sampleRate > 133_693_440) {
    if (sampleRate > 534_773_760) {
      vp9 = "5.2";
      vp9Codec = "vp09.00.52.08"; // 4K 120fps
    } else if (sampleRate > 267_386_880) {
      vp9 = "5.1";
      vp9Codec = "vp09.00.51.08"; // 4K 60fps / 1440p 120fps
    } else {
      vp9 = "5.0";
      vp9Codec = "vp09.00.50.08"; // 4K 30fps / 1080p 120fps
    }
  } else if (pixels <= 1280 * 720 && sampleRate <= 33_423_360) {
    vp9 = "3.1";
    vp9Codec = "vp09.00.31.08";
  } else if (pixels <= 1280 * 720 && sampleRate <= 66_846_720) {
    vp9 = "4.0";
    vp9Codec = "vp09.00.40.08";
  }

  // HEVC / H.265 levels (general_level_idc = level * 30; MaxLumaSR matches VP9)
  let hevc = "4.1";
  let hevcCodec = "hvc1.1.6.L123.B0";
  if (pixels > 3840 * 2176 || sampleRate > 1_069_547_520) {
    if (sampleRate > 2_139_095_040) {
      hevc = "6.2";
      hevcCodec = "hvc1.1.6.L186.B0";
    } else if (sampleRate > 1_069_547_520) {
      hevc = "6.1";
      hevcCodec = "hvc1.1.6.L183.B0";
    } else {
      hevc = "6.0";
      hevcCodec = "hvc1.1.6.L180.B0";
    }
  } else if (pixels > 1920 * 1088 || sampleRate > 133_693_440) {
    if (sampleRate > 534_773_760) {
      hevc = "5.2";
      hevcCodec = "hvc1.1.6.L156.B0"; // 4K 120fps
    } else if (sampleRate > 267_386_880) {
      hevc = "5.1";
      hevcCodec = "hvc1.1.6.L153.B0"; // 4K 60fps / 1440p 120fps
    } else {
      hevc = "5.0";
      hevcCodec = "hvc1.1.6.L150.B0"; // 4K 30fps / 1080p 120fps
    }
  } else if (pixels <= 1280 * 720 && sampleRate <= 33_423_360) {
    hevc = "3.1";
    hevcCodec = "hvc1.1.6.L93.B0";
  } else if (pixels <= 1280 * 720 && sampleRate <= 66_846_720) {
    hevc = "4.0";
    hevcCodec = "hvc1.1.6.L120.B0";
  }

  // AV1 levels (seq_level_idx DECIMAL in codec string: 08=4.0, 11=4.3, 12=5.0, 13=5.1, 14=5.2, 16=6.0, 17=6.1, 18=6.2)
  let av1 = "4.0";
  let av1Codec = "av01.0.08M.08";
  if (pixels > 3840 * 2176 || sampleRate > 1_069_547_520) {
    if (sampleRate > 2_139_095_040) {
      av1 = "6.2";
      av1Codec = "av01.0.18M.08";
    } else if (sampleRate > 1_069_547_520) {
      av1 = "6.1";
      av1Codec = "av01.0.17M.08";
    } else {
      av1 = "6.0";
      av1Codec = "av01.0.16M.08";
    }
  } else if (pixels > 1920 * 1088 || sampleRate > 133_693_440) {
    if (sampleRate > 534_773_760) {
      av1 = "5.2";
      av1Codec = "av01.0.14M.08"; // 4K 120fps
    } else if (sampleRate > 267_386_880) {
      av1 = "5.1";
      av1Codec = "av01.0.13M.08"; // 4K 60fps / 1440p 120fps
    } else {
      av1 = "5.0";
      av1Codec = "av01.0.12M.08"; // 4K 30fps / 1080p 120fps
    }
  } else if (sampleRate > 133_693_440) {
    av1 = "4.3";
    av1Codec = "av01.0.11M.08";
  }

  return { h264, h264Codec, vp9, vp9Codec, hevc, hevcCodec, av1, av1Codec };
}

export interface CompressionPlan {
  width: number;
  height: number;
  fps: number;
  fpsNum: number;
  fpsDen: number;
  videoBitrateBps: number;
  audioBitrateBps: number;
  muteAudio: boolean;
  projectedBytes: number;
  levels: CodecLevelInfo;
}

export function resolveNumericFps(fpsOption: VideoFpsOption, sourceFps: number): number {
  return resolveFpsRational(fpsOption, sourceFps).fps;
}

export function resolveVideoDimensions(
  srcW: number,
  srcH: number,
  resolution: VideoResolutionOption,
  rotation: VideoRotation = 0
): { width: number; height: number } {
  const isQuarter = rotation === 90 || rotation === 270;
  const effW = Math.max(2, isQuarter ? srcH || 1080 : srcW || 1920);
  const effH = Math.max(2, isQuarter ? srcW || 1920 : srcH || 1080);

  if (resolution === "original") {
    return {
      width: Math.max(2, Math.round(effW / 2) * 2),
      height: Math.max(2, Math.round(effH / 2) * 2),
    };
  }

  let [outW, outH] = RESOLUTION_MAP[resolution];
  if (effH > effW && outW > outH) {
    [outW, outH] = [outH, outW];
  }
  const srcRatio = effW / effH;
  if (outW / outH > srcRatio) {
    outW = Math.round(outH * srcRatio);
  } else {
    outH = Math.round(outW / srcRatio);
  }
  return {
    width: Math.max(2, Math.round(outW / 2) * 2),
    height: Math.max(2, Math.round(outH / 2) * 2),
  };
}

export function calculateCompressionPlan(params: {
  srcWidth: number;
  srcHeight: number;
  sourceBitrateBps: number;
  sourceFps?: number;
  duration: number;
  resolution: VideoResolutionOption;
  fpsOption: VideoFpsOption;
  qualityMode: VideoRateMode;
  targetSizeMB: number;
  crf: number;
  bitrateMbps: number;
  adaptiveScale: boolean;
  rotation?: VideoRotation;
  audioBitrateOption: VideoAudioBitrateOption;
  codec: "vp9" | "h264" | "h265" | "av1";
}): CompressionPlan {
  const dur = Math.max(0.25, params.duration || 60);
  const muteAudio = params.audioBitrateOption === "mute";
  let audioBitrateBps = muteAudio ? 0 : Number(params.audioBitrateOption) * 1000;
  let { width, height } = resolveVideoDimensions(
    params.srcWidth,
    params.srcHeight,
    params.resolution,
    params.rotation || 0
  );
  const fpsRat = resolveFpsRational(params.fpsOption, params.sourceFps || 30);
  let fps = fpsRat.fps;
  let fpsNum = fpsRat.num;
  let fpsDen = fpsRat.den;
  let videoBitrateBps = 4_000_000;

  // Resolution-scaled ceiling up to 320 Mbps for 8K 120fps
  const pixels = width * height;
  const maxAllowedBps =
    pixels > 3840 * 2176
      ? fps > 60
        ? 320_000_000
        : 220_000_000
      : pixels > 1920 * 1088
        ? fps > 60
          ? 160_000_000
          : 100_000_000
        : pixels > 1280 * 720
          ? 60_000_000
          : 25_000_000;

  if (params.qualityMode === "target-size" && params.targetSizeMB > 0) {
    const safetyMargin = 0.94;
    const totalBits = params.targetSizeMB * 1024 * 1024 * 8 * safetyMargin;
    const totalBps = totalBits / dur;

    if (!muteAudio) {
      const maxAudioShare = Math.floor(totalBps * 0.22);
      if (maxAudioShare < audioBitrateBps) {
        if (maxAudioShare >= 128000) audioBitrateBps = 128000;
        else if (maxAudioShare >= 96000) audioBitrateBps = 96000;
        else if (maxAudioShare >= 64000) audioBitrateBps = 64000;
        else audioBitrateBps = Math.max(24000, maxAudioShare);
      }
    }

    const remainingBps = Math.floor(totalBps - audioBitrateBps);
    const pixelFactor = Math.max(0.25, pixels / (1920 * 1080));
    const fpsFactor = Math.max(0.6, Math.pow(fps / 30, 0.72));
    const perceptualMaxBps = Math.round(6_500_000 * pixelFactor * fpsFactor);
    const srcPixels = Math.max(1, (params.srcWidth || width) * (params.srcHeight || height));
    const srcFpsVal = Math.max(1, params.sourceFps || fps);
    const isUpscaling = pixels * fps > srcPixels * srcFpsVal * 1.1;
    // Never throttle bitrate down to source bitrate when the user is upscaling resolution or FPS!
    const sourceCapBps =
      !isUpscaling && params.sourceBitrateBps > 0
        ? Math.max(600_000, Math.round(params.sourceBitrateBps * 0.95))
        : perceptualMaxBps;
    const ceilingBps = Math.min(maxAllowedBps, perceptualMaxBps, sourceCapBps);
    videoBitrateBps = Math.min(Math.max(remainingBps, 45_000), ceilingBps);

    // NEVER secretly downscale resolution or FPS unless adaptiveScale is explicitly enabled!
    if (params.adaptiveScale) {
      const longEdge = Math.max(width, height);
      let targetLongEdge = longEdge;
      if (videoBitrateBps < 110_000 && longEdge > 480) targetLongEdge = 480;
      else if (videoBitrateBps < 220_000 && longEdge > 640) targetLongEdge = 640;
      else if (videoBitrateBps < 450_000 && longEdge > 854) targetLongEdge = 854;
      else if (videoBitrateBps < 800_000 && longEdge > 960) targetLongEdge = 960;
      else if (videoBitrateBps < 1_800_000 && longEdge > 1280) targetLongEdge = 1280;

      if (targetLongEdge < longEdge) {
        const scale = targetLongEdge / longEdge;
        width = Math.max(2, Math.round((width * scale) / 2) * 2);
        height = Math.max(2, Math.round((height * scale) / 2) * 2);
      }
      if (videoBitrateBps < 140_000 && fps > 15) {
        fps = 15;
        fpsNum = 15;
        fpsDen = 1;
      } else if (videoBitrateBps < 320_000 && fps > 24) {
        fps = 24;
        fpsNum = 24;
        fpsDen = 1;
      }
    }
  } else if (params.qualityMode === "bitrate") {
    videoBitrateBps = Math.min(maxAllowedBps, Math.max(200_000, Math.round(params.bitrateMbps * 1_000_000)));
  } else {
    // HandBrake-calibrated CRF bitrate estimation (supports 480p through 8K 120fps)
    const codecEfficiency =
      params.codec === "av1" ? 0.62 : params.codec === "h265" ? 0.72 : params.codec === "vp9" ? 0.78 : 1.0;
    const base1080pKbps = 4500 * Math.pow(0.85, params.crf - 22) * codecEfficiency;
    const pixelRatio = Math.max(pixels / (1920 * 1080), 0.2);
    const fpsFactor = Math.max(0.65, Math.pow(fps / 30, 0.72));
    videoBitrateBps = Math.min(maxAllowedBps, Math.max(200_000, Math.round(base1080pKbps * pixelRatio * fpsFactor * 1000)));
  }

  const projectedBytes = Math.round(((videoBitrateBps + audioBitrateBps) * dur) / 8);
  const levels = resolveCodecLevels(width, height, fps);

  return {
    width,
    height,
    fps,
    fpsNum,
    fpsDen,
    videoBitrateBps,
    audioBitrateBps,
    muteAudio,
    projectedBytes,
    levels,
  };
}

/**
 * Generates an exact HandBrakeCLI 1.11 command mirroring all in-browser settings
 * for power users who want multi-core desktop/GPU execution on massive 8K120 files.
 */
export function buildHandBrakeCliCommand(params: {
  sourceName: string;
  format: "webm" | "mp4";
  codec: "vp9" | "h264" | "h265" | "av1";
  plan: CompressionPlan;
  fpsOption: VideoFpsOption;
  fpsMode: VideoFpsMode;
  qualityMode: VideoRateMode;
  crf: number;
  encoderPreset: VideoEncoderPreset;
  fit: VideoFitMode;
  rotation: VideoRotation;
  deinterlace: VideoDeinterlace;
  denoise: VideoDenoise;
  audioBitrateOption: VideoAudioBitrateOption;
  audioChannels: VideoAudioChannels;
  startTime: number;
  endTime: number;
  duration: number;
}): string {
  const base = sanitizeFilename(getBaseName(params.sourceName || "input.mp4"));
  const outName = `${base}_${params.plan.width}x${params.plan.height}_${Math.round(params.plan.fps)}fps.${params.format}`;
  const encoderMap: Record<typeof params.codec, string> = {
    h264: "x264",
    h265: "x265",
    vp9: "VP9",
    av1: "svt_av1",
  };
  const parts: string[] = [
    "HandBrakeCLI",
    `-i "${params.sourceName || "input.mp4"}"`,
    `-o "${outName}"`,
    `-f av_${params.format}`,
    `-e ${encoderMap[params.codec]}`,
    `--encoder-preset ${params.encoderPreset}`,
    `-w ${params.plan.width}`,
    `-l ${params.plan.height}`,
  ];

  if (params.fpsOption !== "source") {
    parts.push(`-r ${params.fpsOption}`);
  }
  parts.push(params.fpsMode === "cfr" ? "--cfr" : "--vfr");

  if (params.codec === "h264") parts.push(`--encoder-level ${params.plan.levels.h264}`);
  if (params.codec === "h265") parts.push(`--encoder-level ${params.plan.levels.hevc}`);

  if (params.qualityMode === "crf") {
    parts.push(`-q ${params.crf}`);
  } else {
    parts.push(`-b ${Math.round(params.plan.videoBitrateBps / 1000)}`);
    if (params.qualityMode === "target-size") parts.push("--multi-pass");
  }

  if (params.format === "mp4") parts.push("--optimize");
  if (params.fit === "cover") parts.push("--crop-mode none");
  if (params.rotation !== 0) parts.push(`--rotate angle=${params.rotation}`);
  if (params.deinterlace === "yadif") parts.push("--deinterlace default");
  if (params.deinterlace === "bwdif") parts.push("--bwdif default");
  if (params.denoise !== "off") parts.push(`--hqdn3d=${params.denoise === "light" ? "light" : "medium"}`);

  if (params.audioBitrateOption === "mute") {
    parts.push("--audio-lang-list und --all-audio=0");
  } else {
    parts.push(
      `-E ${params.format === "mp4" ? "av_aac" : "opus"}`,
      `-B ${Math.round(params.plan.audioBitrateBps / 1000)}`,
      `--mixdown ${params.audioChannels === "mono" ? "mono" : "stereo"}`
    );
  }

  if (params.startTime > 0) parts.push(`--start-at seconds:${params.startTime.toFixed(2)}`);
  if (params.endTime > params.startTime && params.endTime < params.duration - 0.1) {
    parts.push(`--stop-at seconds:${(params.endTime - params.startTime).toFixed(2)}`);
  }

  return parts.join(" ");
}

/**
 * Generates a HandBrake 1.11-compatible JSON preset export that can be imported directly
 * into the HandBrake desktop app (Presets -> Import from File).
 */
export function buildHandBrakePresetJson(params: {
  presetName: string;
  format: "webm" | "mp4";
  codec: "vp9" | "h264" | "h265" | "av1";
  plan: CompressionPlan;
  fpsOption: VideoFpsOption;
  fpsMode: VideoFpsMode;
  qualityMode: VideoRateMode;
  crf: number;
  encoderPreset: VideoEncoderPreset;
  audioBitrateOption: VideoAudioBitrateOption;
  audioChannels: VideoAudioChannels;
}): string {
  const encoderMap: Record<typeof params.codec, string> = {
    h264: "x264",
    h265: "x265",
    vp9: "VP9",
    av1: "svt_av1",
  };
  const payload = {
    PresetList: [
      {
        PresetName: params.presetName,
        PresetDescription: `Exported from Lucky Convertor (${params.plan.width}x${params.plan.height} @ ${params.plan.fps}fps ${params.fpsMode.toUpperCase()})`,
        FileFormat: params.format === "mp4" ? "av_mp4" : "av_webm",
        Mp4HttpOptimize: params.format === "mp4",
        PictureWidth: params.plan.width,
        PictureHeight: params.plan.height,
        PictureKeepRatio: true,
        PictureAllowUpscaling: true,
        VideoEncoder: encoderMap[params.codec],
        VideoFramerate: params.fpsOption === "source" ? "auto" : params.fpsOption,
        VideoFramerateMode: params.fpsMode,
        VideoPreset: params.encoderPreset,
        VideoLevel: params.codec === "h264" ? params.plan.levels.h264 : params.codec === "h265" ? params.plan.levels.hevc : "auto",
        VideoQualityType: params.qualityMode === "crf" ? 2 : 1,
        VideoQualitySlider: params.crf,
        VideoAvgBitrate: Math.round(params.plan.videoBitrateBps / 1000),
        VideoMultiPass: params.qualityMode === "target-size",
        AudioList:
          params.audioBitrateOption === "mute"
            ? []
            : [
              {
                AudioEncoder: params.format === "mp4" ? "av_aac" : "opus",
                AudioBitrate: Math.round(params.plan.audioBitrateBps / 1000),
                AudioMixdown: params.audioChannels === "mono" ? "mono" : "stereo",
                AudioSamplerate: "48",
              },
            ],
      },
    ],
    VersionMajor: 55,
    VersionMinor: 0,
    VersionMicro: 0,
  };
  return JSON.stringify(payload, null, 2);
}

export interface ImportedHandBrakePreset {
  name: string;
  formatTab: VideoFormatTab;
  resolution: VideoResolutionOption;
  fpsOption: VideoFpsOption;
  fpsMode: VideoFpsMode;
  qualityMode: VideoRateMode;
  crf: number;
  bitrateMbps: number;
  encoderPreset: VideoEncoderPreset;
  audioBitrateOption: VideoAudioBitrateOption;
  audioChannels: VideoAudioChannels;
}

/**
 * Parses a HandBrake 1.x exported JSON preset file and maps its encoding settings
 * directly into Lucky Convertor's live Video Studio controls.
 */
export function parseHandBrakePresetJson(rawJson: string): ImportedHandBrakePreset {
  const data = JSON.parse(rawJson) as {
    PresetList?: Array<Record<string, unknown>>;
  };
  const preset = Array.isArray(data?.PresetList) && data.PresetList.length > 0
    ? data.PresetList[0]
    : (data as Record<string, unknown>);

  if (!preset || typeof preset !== "object") {
    throw new Error("Invalid HandBrake preset JSON (missing PresetList).");
  }

  const encoder = String(preset.VideoEncoder || "x264").toLowerCase();
  const fileFormat = String(preset.FileFormat || "av_mp4").toLowerCase();
  let formatTab: VideoFormatTab = "mp4-h264";
  if (encoder.includes("av1")) formatTab = "webm-av1";
  else if (encoder.includes("vp9") || fileFormat.includes("webm")) formatTab = "webm-vp9";
  else if (encoder.includes("265") || encoder.includes("hevc")) formatTab = "mp4-h265";

  const w = Number(preset.PictureWidth) || 0;
  const h = Number(preset.PictureHeight) || 0;
  const longEdge = Math.max(w, h);
  let resolution: VideoResolutionOption = "original";
  if (longEdge >= 7000) resolution = "8k";
  else if (longEdge >= 3200) resolution = "4k";
  else if (longEdge >= 2200) resolution = "1440p";
  else if (longEdge >= 1600) resolution = "1080p";
  else if (longEdge >= 1000) resolution = "720p";
  else if (longEdge > 0) resolution = "480p";

  const rawFps = String(preset.VideoFramerate || "auto").toLowerCase();
  const validFps: VideoFpsOption[] = ["23.976", "24", "25", "29.97", "30", "48", "50", "59.94", "60", "120"];
  const fpsOption: VideoFpsOption = validFps.includes(rawFps as VideoFpsOption)
    ? (rawFps as VideoFpsOption)
    : "source";

  const fpsMode: VideoFpsMode = String(preset.VideoFramerateMode || "cfr").toLowerCase() === "vfr" ? "vfr" : "cfr";
  const qualityType = Number(preset.VideoQualityType);
  const qualityMode: VideoRateMode = qualityType === 1 ? "bitrate" : "crf";
  const crf = Math.max(14, Math.min(38, Math.round(Number(preset.VideoQualitySlider) || 22)));
  const bitrateMbps = Math.max(1, Math.min(320, Math.round((Number(preset.VideoAvgBitrate) || 6000) / 1000)));

  const rawSpeed = String(preset.VideoPreset || "veryfast").toLowerCase();
  const allowedSpeeds: VideoEncoderPreset[] = ["ultrafast", "superfast", "veryfast", "fast", "medium", "slow"];
  const encoderPreset: VideoEncoderPreset = allowedSpeeds.includes(rawSpeed as VideoEncoderPreset)
    ? (rawSpeed as VideoEncoderPreset)
    : "veryfast";

  const audioList = Array.isArray(preset.AudioList) ? (preset.AudioList as Array<Record<string, unknown>>) : [];
  let audioBitrateOption: VideoAudioBitrateOption = "mute";
  let audioChannels: VideoAudioChannels = "stereo";
  if (audioList.length > 0) {
    const ab = Number(audioList[0].AudioBitrate) || 128;
    if (ab >= 288) audioBitrateOption = "320";
    else if (ab >= 224) audioBitrateOption = "256";
    else if (ab >= 160) audioBitrateOption = "192";
    else if (ab >= 112) audioBitrateOption = "128";
    else audioBitrateOption = "96";
    audioChannels = String(audioList[0].AudioMixdown || "").toLowerCase().includes("mono") ? "mono" : "stereo";
  }

  return {
    name: String(preset.PresetName || "Imported HandBrake Preset"),
    formatTab,
    resolution,
    fpsOption,
    fpsMode,
    qualityMode,
    crf,
    bitrateMbps,
    encoderPreset,
    audioBitrateOption,
    audioChannels,
  };
}

