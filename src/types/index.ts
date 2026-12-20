export type OutputFormat = "webp" | "png" | "jpeg" | "avif";

export type QueueItemStatus = "queued" | "processing" | "completed" | "failed";

export type FormatCategory = "raw" | "design" | "modern" | "standard";

export interface FormatCatalogEntry {
  ext: string;
  name: string;
  category: FormatCategory;
  categoryLabel: string;
  engine: string;
  description: string;
}

export interface ConverterSettings {
  format: OutputFormat;
  quality: number; // 1 - 100
  lossless: boolean;
  autoOptimize: boolean;
  preserveExif: boolean;
  keepOriginalIfLarger: boolean;
  // Advanced drawer settings
  maxWidth: number; // 0 = no limit
  maxHeight: number; // 0 = no limit
  maintainAspect: boolean;
  preserveIcc: boolean;
  stripGps: boolean;
  concurrency: number; // 1 - 8
  filenamePattern: string; // e.g. "{name}", "{name}_optimized", "flux-{name}"
}

export interface QueueItem {
  id: string;
  name: string;
  sourceExt: string;
  sourceCategory: FormatCategory;
  file: File;
  originalSize: number;
  originalWidth: number;
  originalHeight: number;
  originalUrl: string;
  previewBlob: Blob | null;
  previewUrl: string;
  outputBlob: Blob | null;
  outputUrl: string;
  outputSize: number;
  outputWidth: number;
  outputHeight: number;
  outputFormat: OutputFormat;
  savedBytes: number;
  savedPercent: number;
  keptOriginal: boolean;
  isCameraPreview: boolean;
  previewLabel: string | null;
  usedWorker: boolean;
  status: QueueItemStatus;
  progress: number;
  error: string | null;
  selected: boolean;
  createdAt: number;
}

export interface HistoryRecord {
  id: string;
  fileName: string;
  sourceFormat: string;
  outputFormat: OutputFormat;
  timestamp: number;
  originalSize: number;
  compressedSize: number;
  savedBytes: number;
  savedPercent: number;
  status: "completed" | "kept_original" | "failed";
}

export interface ToastMessage {
  id: string;
  message: string;
  tone: "info" | "success" | "warning" | "error";
}

export type VideoFormatTab = "webm-vp9" | "mp4-h264" | "mp4-h265";

export type VideoPresetId =
  | "fast-1080p30"
  | "under-100mb-web"
  | "vp9-lossless-like"
  | "discord-slack-25mb";

export type VideoResolutionOption = "original" | "4k" | "1080p" | "720p" | "480p";

export type VideoAudioBitrateOption = "192" | "128" | "96" | "mute";

export interface VideoMetadata {
  name: string;
  extension: string;
  size: number;
  duration: number;
  width: number;
  height: number;
  fps: number;
  codecLabel: string;
  bitrateBps: number;
  bitrateKbps: number;
  videoIndex?: number;
  audioIndex?: number | null;
  sampleAspectRatio?: number;
  previewAvailable?: boolean;
}

export interface VideoTranscodeOptions {
  format: "webm" | "mp4";
  codec: "vp9" | "h264" | "h265";
  resolution: VideoResolutionOption;
  targetSizeMB: number;
  qualityMode: "target-size" | "crf";
  crf: number;
  fps: number;
  audioBitrateOption: VideoAudioBitrateOption;
  startTime: number;
  endTime: number;
}

export interface VideoTranscodeProgress {
  progress: number;
  currentTime: number;
  currentFrame: number;
  totalFrames: number;
  fps: string;
  speed: string;
  elapsedSeconds: number;
  remainingSeconds: number;
  stage: string;
}

export interface VideoTranscodeResult {
  blob: Blob;
  url: string;
  fileName: string;
  format: "webm" | "mp4";
  codec: string;
  mimeType: string;
  width: number;
  height: number;
  originalSize: number;
  outputSize: number;
  savedBytes: number;
  savedPercent: number;
  duration: number;
  engineUsed: "ffmpeg-wasm" | "muxen-wasm" | "webcodecs" | "mediarecorder";
  fallbackNote?: string;
}
