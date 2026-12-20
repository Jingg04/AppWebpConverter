import type { VideoAudioBitrateOption, VideoFormatTab, VideoPresetId, VideoResolutionOption } from "@/types";

export interface VideoPresetCardDef {
  id: VideoPresetId;
  name: string;
  subtitle: string;
  badge?: string;
  formatTab: VideoFormatTab;
  resolution: VideoResolutionOption;
  targetSizeMB: number;
  qualityMode: "target-size" | "crf";
  crf: number;
  fps: number;
  audioBitrateOption: VideoAudioBitrateOption;
}

export const VIDEO_PRESETS: VideoPresetCardDef[] = [
  {
    id: "fast-1080p30",
    name: "Fast 1080p30",
    subtitle: "Standard 30fps • H.264",
    formatTab: "mp4-h264",
    resolution: "1080p",
    targetSizeMB: 120,
    qualityMode: "crf",
    crf: 22,
    fps: 30,
    audioBitrateOption: "192",
  },
  {
    id: "under-100mb-web",
    name: "Under 100MB Web",
    subtitle: "Smart bitrate • WebM VP9",
    badge: "OPTIMIZED",
    formatTab: "webm-vp9",
    resolution: "1080p",
    targetSizeMB: 98.5,
    qualityMode: "target-size",
    crf: 26,
    fps: 30,
    audioBitrateOption: "128",
  },
  {
    id: "vp9-lossless-like",
    name: "VP9 Lossless-Like",
    subtitle: "Max quality • WebM VP9",
    formatTab: "webm-vp9",
    resolution: "original",
    targetSizeMB: 250,
    qualityMode: "crf",
    crf: 17,
    fps: 60,
    audioBitrateOption: "192",
  },
  {
    id: "discord-slack-25mb",
    name: "Discord / Slack 25MB",
    subtitle: "Target 25MB compression",
    formatTab: "mp4-h264",
    resolution: "720p",
    targetSizeMB: 25,
    qualityMode: "target-size",
    crf: 28,
    fps: 30,
    audioBitrateOption: "96",
  },
];

export const RESOLUTION_MAP: Record<Exclude<VideoResolutionOption, "original">, [number, number]> = {
  "4k": [3840, 2160],
  "1080p": [1920, 1080],
  "720p": [1280, 720],
  "480p": [854, 480],
};

export interface CompressionPlan {
  width: number;
  height: number;
  fps: number;
  videoBitrateBps: number;
  audioBitrateBps: number;
  muteAudio: boolean;
  projectedBytes: number;
}

export function resolveVideoDimensions(
  srcW: number,
  srcH: number,
  resolution: VideoResolutionOption
): { width: number; height: number } {
  const safeW = Math.max(2, srcW || 1920);
  const safeH = Math.max(2, srcH || 1080);

  if (resolution === "original") {
    return {
      width: Math.max(2, Math.round(safeW / 2) * 2),
      height: Math.max(2, Math.round(safeH / 2) * 2),
    };
  }

  let [outW, outH] = RESOLUTION_MAP[resolution];
  if (safeH > safeW && outW > outH) {
    [outW, outH] = [outH, outW];
  }
  const srcRatio = safeW / safeH;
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
  duration: number;
  resolution: VideoResolutionOption;
  fps: number;
  qualityMode: "target-size" | "crf";
  targetSizeMB: number;
  crf: number;
  audioBitrateOption: VideoAudioBitrateOption;
  codec: "vp9" | "h264" | "h265";
}): CompressionPlan {
  const dur = Math.max(0.25, params.duration || 60);
  const muteAudio = params.audioBitrateOption === "mute";
  let audioBitrateBps = muteAudio ? 0 : Number(params.audioBitrateOption) * 1000;
  let { width, height } = resolveVideoDimensions(params.srcWidth, params.srcHeight, params.resolution);
  let fps = Math.max(15, params.fps || 30);
  let videoBitrateBps = 2_800_000;

  if (params.qualityMode === "target-size" && params.targetSizeMB > 0) {
    const safetyMargin = 0.94;
    const totalBits = params.targetSizeMB * 1024 * 1024 * 8 * safetyMargin;
    const totalBps = totalBits / dur;

    if (!muteAudio) {
      const maxAudioShare = Math.floor(totalBps * 0.22);
      if (maxAudioShare < audioBitrateBps) {
        if (maxAudioShare >= 96000) audioBitrateBps = 96000;
        else if (maxAudioShare >= 64000) audioBitrateBps = 64000;
        else if (maxAudioShare >= 48000) audioBitrateBps = 48000;
        else audioBitrateBps = Math.max(24000, maxAudioShare);
      }
    }

    const remainingBps = Math.floor(totalBps - audioBitrateBps);
    const pixels = width * height;
    const pixelFactor = Math.max(0.25, pixels / (1920 * 1080));
    const fpsFactor = Math.max(0.6, fps / 30);
    const perceptualMaxBps = Math.round(6_000_000 * pixelFactor * fpsFactor);
    const sourceCapBps =
      params.sourceBitrateBps > 0 ? Math.max(600_000, Math.round(params.sourceBitrateBps * 0.9)) : perceptualMaxBps;
    const ceilingBps = Math.min(50_000_000, perceptualMaxBps, sourceCapBps);
    videoBitrateBps = Math.min(Math.max(remainingBps, 45_000), ceilingBps);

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
    if (videoBitrateBps < 140_000 && fps > 15) fps = 15;
    else if (videoBitrateBps < 320_000 && fps > 24) fps = 24;
  } else {
    const codecEfficiency = params.codec === "vp9" ? 0.78 : params.codec === "h265" ? 0.72 : 1.0;
    const pixels = width * height;
    const base1080pKbps = 3200 * Math.pow(0.85, params.crf - 24) * codecEfficiency;
    const pixelRatio = Math.max(pixels / (1920 * 1080), 0.2);
    const fpsFactor = Math.max(0.65, Math.min(2.0, Math.pow(fps / 30, 0.75)));
    videoBitrateBps = Math.min(Math.max(Math.round(base1080pKbps * pixelRatio * fpsFactor), 180), 50000) * 1000;
  }

  const projectedBytes = Math.round(((videoBitrateBps + audioBitrateBps) * dur) / 8);

  return {
    width,
    height,
    fps,
    videoBitrateBps,
    audioBitrateBps,
    muteAudio,
    projectedBytes,
  };
}
