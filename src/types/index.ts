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
  maxWidth: number; // 0 = no limit
  maxHeight: number; // 0 = no limit
  maintainAspect: boolean;
  preserveIcc: boolean;
  stripGps: boolean;
  concurrency: number; // 1 - 8
  filenamePattern: string;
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

export type VideoFormatTab = "webm-vp9" | "mp4-h264" | "mp4-h265" | "webm-av1";

export type VideoPresetId =
  | "fast-1080p30"
  | "under-100mb-web"
  | "vp9-lossless-like"
  | "discord-slack-25mb"
  | "hb-4k-60"
  | "hb-4k-120"
  | "hb-8k-60"
  | "hb-8k-120";

export type VideoResolutionOption = "original" | "8k" | "4k" | "1440p" | "1080p" | "720p" | "480p";

export type VideoFpsOption = "source" | "23.976" | "24" | "25" | "29.97" | "30" | "48" | "50" | "59.94" | "60" | "120";

export type VideoFpsMode = "cfr" | "vfr";

export type VideoMotionMode = "cadence" | "blend";

export type VideoRateMode = "target-size" | "crf" | "bitrate";

export type VideoEncoderPreset = "ultrafast" | "superfast" | "veryfast" | "fast" | "medium" | "slow";

export type VideoFitMode = "contain" | "cover";

export type VideoRotation = 0 | 90 | 180 | 270;

export type VideoDeinterlace = "off" | "yadif" | "bwdif";

export type VideoDenoise = "off" | "light" | "medium";

export type VideoAudioBitrateOption = "320" | "256" | "192" | "128" | "96" | "mute";

export type VideoAudioChannels = "stereo" | "mono";

export type VideoEnginePreference = "auto" | "webcodecs-hw" | "webcodecs-sw";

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
  videoStartTime?: number;
  audioStartTime?: number;
  sampleAspectRatio?: number;
  previewAvailable?: boolean;
  videoCodecString?: string;
  audioCodecLabel?: string;
  audioSampleRate?: number;
  audioChannels?: number;
  hasAudio?: boolean;
  rotation?: VideoRotation;
  frameCount?: number;
  isVfr?: boolean;
  container?: "mp4" | "webm" | "other";
  demuxable?: boolean;
}

export interface VideoCapabilityReport {
  h264Level: string;
  vp9Level: string;
  hevcLevel: string;
  av1Level: string;
  webCodecsHardware: boolean;
  webCodecsSoftware: boolean;
  mediaRecorderSupported: boolean;
  summary: string;
  warning?: string;
  resolvedCodec?: string;
  resolvedFormat?: "webm" | "mp4";
  resolvedEngine?: "webcodecs-gpu" | "webcodecs-sw" | "mediarecorder";
  willFallback?: boolean;
  fallbackReason?: string;
}

export interface VideoTranscodeOptions {
  format: "webm" | "mp4";
  codec: "vp9" | "h264" | "h265" | "av1";
  resolution: VideoResolutionOption;
  fpsOption: VideoFpsOption;
  fpsMode: VideoFpsMode;
  motionMode?: VideoMotionMode;
  qualityMode: VideoRateMode;
  targetSizeMB: number;
  crf: number;
  bitrateMbps: number;
  adaptiveScale: boolean;
  encoderPreset: VideoEncoderPreset;
  fit: VideoFitMode;
  rotation: VideoRotation;
  flipH: boolean;
  flipV: boolean;
  deinterlace: VideoDeinterlace;
  denoise: VideoDenoise;
  audioBitrateOption: VideoAudioBitrateOption;
  audioChannels: VideoAudioChannels;
  audioVolume: number; // 0 - 2
  startTime: number;
  endTime: number;
  enginePreference: VideoEnginePreference;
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
  level: string;
  mimeType: string;
  width: number;
  height: number;
  fps: number;
  originalSize: number;
  outputSize: number;
  savedBytes: number;
  savedPercent: number;
  duration: number;
  engineUsed: "webcodecs-gpu" | "webcodecs-sw" | "mediarecorder";
  pipeline?: "webcodecs-demux" | "webcodecs-seek" | "mediarecorder";
  frameCount?: number;
  droppedFrames?: number;
  fpsMode?: VideoFpsMode;
  fallbackNote?: string;
}
