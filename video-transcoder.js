/**
 * FluxWebP Pro — HandBrake Web Video Transcoder & MP4 / WebM Encoding System
 *
 * Client-side file processing
 * - FFmpeg WebAssembly for H.264/AAC MP4 and source inspection
 * - Muxen for VP9/VP8 WebM, with WebCodecs for AV1 when available
 * - Zero Server Uploads • 100% Private On-Device Processing
 */

(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.FluxVideoTranscoder = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const FileVideo = typeof module === "object" && module.exports
    ? require("./video-ffmpeg.js") : globalThis.FluxVideoFFmpeg;

  // --- HandBrake Preset Categories ---
  const HANDBRAKE_PRESET_CATEGORIES = [
    { id: "all", label: "All Presets" },
    { id: "100mb", label: "⚡ 1–2GB Compressor" },
    { id: "general", label: "General (HandBrake Core)" },
    { id: "web", label: "Web & Streaming" },
    { id: "devices", label: "Devices (Apple & Android)" }
  ];

  // --- HandBrake Presets Registry ---
  const HANDBRAKE_PRESETS = {
    // ⚡ 1–2GB Video Compressor (MP4 under 100MB without visual loss)
    "mp4-100mb": {
      id: "mp4-100mb",
      name: "MP4 Compressor: 1–2GB → Under 100MB",
      category: "100mb",
      badge: "Under 100MB",
      description: "Compresses large 1GB–2GB+ videos to under 100MB without perceptible visual loss using smart bitrate allocation and H.264/AAC.",
      format: "mp4",
      codec: "h264",
      resolution: "1080p",
      width: 1920,
      height: 1080,
      fps: 30,
      qualityMode: "target-size",
      targetSizeMB: 95.0,
      crf: 23,
      bitrateKbps: 4200,
      audioCodec: "aac",
      audioBitrateKbps: 128,
      volume: 1.0,
      fit: "contain",
      adaptiveScale: true
    },
    "mp4-50mb": {
      id: "mp4-50mb",
      name: "MP4: Social Share (Under 50MB)",
      category: "100mb",
      badge: "50MB Target",
      description: "Reduces large video files to under 50MB for Discord Nitro, Telegram, and WhatsApp.",
      format: "mp4",
      codec: "h264",
      resolution: "720p",
      width: 1280,
      height: 720,
      fps: 30,
      qualityMode: "target-size",
      targetSizeMB: 48.0,
      crf: 26,
      bitrateKbps: 2200,
      audioCodec: "aac",
      audioBitrateKbps: 128,
      volume: 1.0,
      fit: "contain",
      adaptiveScale: true
    },
    "mp4-25mb": {
      id: "mp4-25mb",
      name: "MP4: Discord Free (Under 25MB)",
      category: "100mb",
      badge: "25MB Target",
      description: "Compresses video to fit inside Discord's 25MB free tier upload limit with crystal-clear audio.",
      format: "mp4",
      codec: "h264",
      resolution: "720p",
      width: 1280,
      height: 720,
      fps: 30,
      qualityMode: "target-size",
      targetSizeMB: 24.0,
      crf: 28,
      bitrateKbps: 1800,
      audioCodec: "aac",
      audioBitrateKbps: 96,
      volume: 1.0,
      fit: "contain",
      adaptiveScale: true
    },

    // General (HandBrake Core Presets from official HandBrake engine)
    "hb-fast-1080p": {
      id: "hb-fast-1080p",
      name: "HandBrake Fast 1080p30 (Default)",
      category: "general",
      badge: "Standard",
      description: "HandBrake's official standard preset for fast, high-quality H.264 MP4 encoding with universal playback.",
      format: "mp4",
      codec: "h264",
      resolution: "1080p",
      width: 1920,
      height: 1080,
      fps: 30,
      qualityMode: "crf",
      crf: 22,
      bitrateKbps: 4500,
      audioCodec: "aac",
      audioBitrateKbps: 160,
      volume: 1.0,
      fit: "contain"
    },
    "hb-hq-1080p": {
      id: "hb-hq-1080p",
      name: "HandBrake HQ 1080p30 Surround",
      category: "general",
      badge: "HQ",
      description: "Official HandBrake High Quality 1080p preset with RF 20 for rich clarity and premium detail.",
      format: "mp4",
      codec: "h264",
      resolution: "1080p",
      width: 1920,
      height: 1080,
      fps: 30,
      qualityMode: "crf",
      crf: 20,
      bitrateKbps: 5500,
      audioCodec: "aac",
      audioBitrateKbps: 192,
      volume: 1.0,
      fit: "contain"
    },
    "hb-super-hq-1080p": {
      id: "hb-super-hq-1080p",
      name: "HandBrake Super HQ 1080p30",
      category: "general",
      badge: "Archival",
      description: "Official HandBrake Super HQ preset with RF 18 for pristine, near-lossless archival preservation.",
      format: "mp4",
      codec: "h264",
      resolution: "1080p",
      width: 1920,
      height: 1080,
      fps: 30,
      qualityMode: "crf",
      crf: 18,
      bitrateKbps: 8000,
      audioCodec: "aac",
      audioBitrateKbps: 256,
      volume: 1.0,
      fit: "contain"
    },
    "hb-very-fast-1080p": {
      id: "hb-very-fast-1080p",
      name: "HandBrake Very Fast 1080p30",
      category: "general",
      badge: "Fastest",
      description: "High speed H.264 encode for rapid previews, drafts, and quick sharing.",
      format: "mp4",
      codec: "h264",
      resolution: "1080p",
      width: 1920,
      height: 1080,
      fps: 30,
      qualityMode: "crf",
      crf: 24,
      bitrateKbps: 3200,
      audioCodec: "aac",
      audioBitrateKbps: 128,
      volume: 1.0,
      fit: "contain"
    },
    "hb-4k-hq": {
      id: "hb-4k-hq",
      name: "HandBrake HQ 4K UHD (2160p30)",
      category: "general",
      badge: "4K MP4",
      description: "Ultra HD 4K (3840×2160) H.264/AAC MP4 preset with RF 20 for crisp cinema clarity and universal 4K playback.",
      format: "mp4",
      codec: "h264",
      resolution: "4k",
      width: 3840,
      height: 2160,
      fps: 30,
      qualityMode: "crf",
      crf: 20,
      bitrateKbps: 22000,
      audioCodec: "aac",
      audioBitrateKbps: 192,
      volume: 1.0,
      fit: "contain"
    },
    "mp4-1080p-hq": {
      id: "mp4-1080p-hq",
      name: "MP4: High Quality 1080p (H.264 / AAC)",
      category: "general",
      badge: "Universal MP4",
      description: "Standard MP4 video with H.264 video and AAC audio for maximum compatibility with iPhone, Windows, Android, and social media.",
      format: "mp4",
      codec: "h264",
      resolution: "1080p",
      width: 1920,
      height: 1080,
      fps: 30,
      qualityMode: "crf",
      crf: 22,
      bitrateKbps: 4800,
      audioCodec: "aac",
      audioBitrateKbps: 160,
      volume: 1.0,
      fit: "contain"
    },

    // Web & Streaming (WebM VP9/VP8 and HandBrake Creator)
    "web-4k": {
      id: "web-4k",
      name: "Web: 4K UHD 2160p30 (VP9 WebM)",
      category: "web",
      badge: "4K WebM",
      description: "Crisp 4K UHD (3840×2160) WebM using Google VP9 codec and Opus audio for high-efficiency 4K web streaming.",
      format: "webm",
      codec: "vp9",
      resolution: "4k",
      width: 3840,
      height: 2160,
      fps: 30,
      qualityMode: "crf",
      crf: 22,
      bitrateKbps: 16000,
      audioCodec: "opus",
      audioBitrateKbps: 160,
      volume: 1.0,
      fit: "contain"
    },
    "hb-4k-60fps": {
      id: "hb-4k-60fps",
      name: "4K60 Ultra HD Creator (MP4)",
      category: "web",
      badge: "4K 60FPS",
      description: "Smooth 4K 60fps (3840×2160) H.264/AAC MP4 for YouTube 4K60 gaming, sports, and flagship camera footage.",
      format: "mp4",
      codec: "h264",
      resolution: "4k",
      width: 3840,
      height: 2160,
      fps: 60,
      qualityMode: "crf",
      crf: 21,
      bitrateKbps: 35000,
      audioCodec: "aac",
      audioBitrateKbps: 256,
      volume: 1.0,
      fit: "contain"
    },
    "hb-8k-hq": {
      id: "hb-8k-hq",
      name: "8K UHD (AV1 WebM)",
      category: "web",
      badge: "8K UHD",
      description: "7680×4320 AV1 WebM at 30 FPS. Tries supported hardware and software encoders; software may be much slower.",
      format: "webm",
      codec: "av1",
      resolution: "8k",
      width: 7680,
      height: 4320,
      fps: 30,
      qualityMode: "crf",
      crf: 26,
      bitrateKbps: 100000,
      audioCodec: "opus",
      audioBitrateKbps: 192,
      volume: 1.0,
      fit: "contain"
    },
    "hb-120fps": {
      id: "hb-120fps",
      name: "1080p120 High Frame Rate (AV1)",
      category: "web",
      badge: "120 FPS",
      description: "1920×1080 AV1 WebM at 120 FPS. Tries supported hardware and software encoders; lower-rate source frames are duplicated.",
      format: "webm",
      codec: "av1",
      resolution: "1080p",
      width: 1920,
      height: 1080,
      fps: 120,
      qualityMode: "crf",
      crf: 24,
      bitrateKbps: 12000,
      audioCodec: "opus",
      audioBitrateKbps: 192,
      volume: 1.0,
      fit: "contain"
    },
    "web-1080p": {
      id: "web-1080p",
      name: "Web: HQ 1080p30 (VP9 WebM)",
      category: "web",
      badge: "Recommended",
      description: "Crisp 1080p WebM using Google VP9 codec and Opus audio. Optimal for YouTube, web embeds, and portfolio sites.",
      format: "webm",
      codec: "vp9",
      resolution: "1080p",
      width: 1920,
      height: 1080,
      fps: 30,
      qualityMode: "crf",
      crf: 24,
      bitrateKbps: 3500,
      audioCodec: "opus",
      audioBitrateKbps: 128,
      volume: 1.0,
      fit: "contain"
    },
    "web-720p": {
      id: "web-720p",
      name: "Web: Fast 720p30 (VP8/VP9 WebM)",
      category: "web",
      badge: "Fast",
      description: "Standard 720p HD WebM. Quick encoding with an optimal balance of visual clarity and compact file weight.",
      format: "webm",
      codec: "vp9",
      resolution: "720p",
      width: 1280,
      height: 720,
      fps: 30,
      qualityMode: "crf",
      crf: 28,
      bitrateKbps: 2000,
      audioCodec: "opus",
      audioBitrateKbps: 128,
      volume: 1.0,
      fit: "contain"
    },
    "hb-creator-1080p60": {
      id: "hb-creator-1080p60",
      name: "HandBrake Creator 1080p60",
      category: "web",
      badge: "60 FPS Gaming",
      description: "HandBrake's official Creator preset for 60fps YouTube gaming, fast-motion sports, and screencasts.",
      format: "mp4",
      codec: "h264",
      resolution: "1080p",
      width: 1920,
      height: 1080,
      fps: 60,
      qualityMode: "crf",
      crf: 21,
      bitrateKbps: 6500,
      audioCodec: "aac",
      audioBitrateKbps: 192,
      volume: 1.0,
      fit: "contain"
    },
    "discord-25mb": {
      id: "discord-25mb",
      name: "Discord & Social (Fit in 25MB)",
      category: "web",
      badge: "Smart Size",
      description: "Calculates the exact video bitrate so your output WebM fits under Discord's 25MB file upload limit.",
      format: "webm",
      codec: "vp9",
      resolution: "720p",
      width: 1280,
      height: 720,
      fps: 30,
      qualityMode: "target-size",
      targetSizeMB: 24.0,
      crf: 28,
      bitrateKbps: 2200,
      audioCodec: "opus",
      audioBitrateKbps: 96,
      volume: 1.0,
      fit: "contain"
    },
    "mobile-480p": {
      id: "mobile-480p",
      name: "Mobile Data Saver 480p",
      category: "web",
      badge: "Smallest",
      description: "Ultra-compact 480p WebM for mobile chat apps, low-bandwidth connections, and email attachments.",
      format: "webm",
      codec: "vp8",
      resolution: "480p",
      width: 854,
      height: 480,
      fps: 24,
      qualityMode: "crf",
      crf: 32,
      bitrateKbps: 900,
      audioCodec: "opus",
      audioBitrateKbps: 64,
      volume: 1.0,
      fit: "contain"
    },
    "hq-60fps": {
      id: "hq-60fps",
      name: "Smooth 60 FPS HQ (WebM)",
      category: "web",
      badge: "60 FPS",
      description: "High frame rate 60 FPS for gameplay highlights, sports, UI animations, and screencasts.",
      format: "webm",
      codec: "vp9",
      resolution: "1080p",
      width: 1920,
      height: 1080,
      fps: 60,
      qualityMode: "crf",
      crf: 22,
      bitrateKbps: 5500,
      audioCodec: "opus",
      audioBitrateKbps: 160,
      volume: 1.0,
      fit: "contain"
    },
    "lossless-archival": {
      id: "lossless-archival",
      name: "Production / Near-Lossless (CRF 16)",
      category: "web",
      badge: "Master",
      description: "Pristine visual fidelity with minimal compression artifacts for archival, masters, and editing clips.",
      format: "webm",
      codec: "vp9",
      resolution: "source",
      width: 0,
      height: 0,
      fps: 30,
      qualityMode: "crf",
      crf: 16,
      bitrateKbps: 9500,
      audioCodec: "opus",
      audioBitrateKbps: 256,
      volume: 1.0,
      fit: "contain"
    },
    "muted-web": {
      id: "muted-web",
      name: "Silent Background Video (Muted)",
      category: "web",
      badge: "No Audio",
      description: "Strips all audio channels for zero-overhead website background loops and muted hero videos.",
      format: "webm",
      codec: "vp9",
      resolution: "1080p",
      width: 1920,
      height: 1080,
      fps: 30,
      qualityMode: "crf",
      crf: 26,
      bitrateKbps: 2200,
      audioCodec: "mute",
      audioBitrateKbps: 0,
      volume: 0,
      fit: "contain"
    },
    "audio-only": {
      id: "audio-only",
      name: "Audio Only (Opus Extractor)",
      category: "web",
      badge: "Opus Audio",
      description: "Extract the audio track from video files and encode to high-fidelity standalone Opus WebM audio.",
      format: "webm",
      codec: "audio-only",
      resolution: "none",
      width: 0,
      height: 0,
      fps: 0,
      qualityMode: "bitrate",
      crf: 28,
      bitrateKbps: 0,
      audioCodec: "opus",
      audioBitrateKbps: 160,
      volume: 1.0,
      fit: "contain"
    },

    // Devices (Official HandBrake Device Presets)
    "hb-apple-1080p": {
      id: "hb-apple-1080p",
      name: "HandBrake Apple 1080p Universal",
      category: "devices",
      badge: "Apple",
      description: "Optimized for iPhone, iPad, Apple TV, and QuickTime Player with full hardware acceleration.",
      format: "mp4",
      codec: "h264",
      resolution: "1080p",
      width: 1920,
      height: 1080,
      fps: 30,
      qualityMode: "crf",
      crf: 22,
      bitrateKbps: 4500,
      audioCodec: "aac",
      audioBitrateKbps: 160,
      volume: 1.0,
      fit: "contain"
    },
    "hb-android-1080p": {
      id: "hb-android-1080p",
      name: "HandBrake Android 1080p Universal",
      category: "devices",
      badge: "Android",
      description: "Universal compatibility with Android phones, tablets, and Google TV devices.",
      format: "mp4",
      codec: "h264",
      resolution: "1080p",
      width: 1920,
      height: 1080,
      fps: 30,
      qualityMode: "crf",
      crf: 22,
      bitrateKbps: 4200,
      audioCodec: "aac",
      audioBitrateKbps: 128,
      volume: 1.0,
      fit: "contain"
    }
  };

  // Supported input video extensions
  const VIDEO_EXTENSIONS = ["mp4", "m4v", "webm", "mov", "mkv", "avi", "flv", "wmv", "ts", "3gp", "ogv"];

  function isAcceptedVideo(file) {
    if (!file) return false;
    const name = file.name || "";
    const ext = name.split(".").pop().toLowerCase();
    const type = file.type || "";
    return type.startsWith("video/") || VIDEO_EXTENSIONS.includes(ext);
  }

  function formatBytes(bytes, decimals = 2) {
    if (!bytes || bytes === 0) return "0 B";
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ["B", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + " " + sizes[i];
  }

  function formatTime(seconds) {
    if (!seconds || isNaN(seconds) || !isFinite(seconds) || seconds < 0) return "00:00";
    const s = Math.floor(seconds);
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = s % 60;
    const ms = Math.floor((seconds % 1) * 10);
    if (hrs > 0) {
      return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${ms}`;
    }
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${ms}`;
  }

  function formatTimeShort(seconds) {
    if (!seconds || isNaN(seconds) || !isFinite(seconds) || seconds < 0) return "00:00";
    const s = Math.floor(seconds);
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = s % 60;
    if (hrs > 0) {
      return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    }
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }

  // --- EBML VINT Helpers for WebM ---
  function readEbmlVint(view, offset, maxBytes) {
    if (offset >= maxBytes) return null;
    const first = view.getUint8(offset);
    if (first === 0) return null;
    let width = 1;
    let mask = 0x80;
    while (width <= 8 && (first & mask) === 0) {
      width++;
      mask >>= 1;
    }
    if (width > 8 || offset + width > maxBytes) return null;
    let value = first & ~mask;
    let allOnes = value === (mask - 1);
    for (let i = 1; i < width; i++) {
      const b = view.getUint8(offset + i);
      if (b !== 0xff) allOnes = false;
      value = value * 256 + b;
    }
    return { value, width, isUnknown: allOnes };
  }

  function encodeEbmlVint(value, fixedWidth = 0) {
    let width = fixedWidth;
    if (!width) {
      width = 1;
      while (width < 8 && value >= Math.pow(2, 7 * width) - 1) {
        width++;
      }
    }
    const out = new Uint8Array(width);
    let v = BigInt(value);
    for (let i = width - 1; i >= 0; i--) {
      out[i] = Number(v & 0xffn);
      v >>= 8n;
    }
    out[0] |= 1 << (8 - width);
    return out;
  }

  /**
   * EBML WebM Duration Patcher
   * Properly updates Duration and parent Info/Segment VINT sizes so WebM headers remain 100% valid.
   */
  async function fixWebmDuration(blob, durationSeconds) {
    if (!blob || !durationSeconds || !isFinite(durationSeconds) || durationSeconds <= 0) return blob;
    try {
      const buffer = await blob.arrayBuffer();
      const view = new DataView(buffer);

      // Find Segment (0x18538067) and Segment Info (0x1549A966)
      let segmentOffset = -1;
      let infoOffset = -1;
      const maxScan = Math.min(buffer.byteLength - 16, 16384);
      for (let i = 0; i < maxScan; i++) {
        if (
          segmentOffset === -1 &&
          view.getUint8(i) === 0x18 &&
          view.getUint8(i + 1) === 0x53 &&
          view.getUint8(i + 2) === 0x80 &&
          view.getUint8(i + 3) === 0x67
        ) {
          segmentOffset = i;
        }
        if (
          view.getUint8(i) === 0x15 &&
          view.getUint8(i + 1) === 0x49 &&
          view.getUint8(i + 2) === 0xa9 &&
          view.getUint8(i + 3) === 0x66
        ) {
          infoOffset = i;
          break;
        }
      }

      if (infoOffset === -1) return blob;

      const infoVint = readEbmlVint(view, infoOffset + 4, buffer.byteLength);
      if (!infoVint) return blob;

      const infoPayloadStart = infoOffset + 4 + infoVint.width;
      const infoEnd = infoVint.isUnknown
        ? Math.min(infoPayloadStart + 512, buffer.byteLength)
        : Math.min(infoPayloadStart + infoVint.value, buffer.byteLength);

      let timecodeScale = 1000000;
      let durationOffset = -1;
      let durationLength = 0;

      for (let j = infoPayloadStart; j + 3 <= infoEnd; j++) {
        // TimecodeScale ID: 0x2AD7B1
        if (
          j + 4 < infoEnd &&
          view.getUint8(j) === 0x2a &&
          view.getUint8(j + 1) === 0xd7 &&
          view.getUint8(j + 2) === 0xb1
        ) {
          const vint = readEbmlVint(view, j + 3, infoEnd);
          if (vint && !vint.isUnknown && j + 3 + vint.width + vint.value <= infoEnd) {
            let scale = 0;
            for (let k = 0; k < vint.value; k++) {
              scale = scale * 256 + view.getUint8(j + 3 + vint.width + k);
            }
            if (scale > 0) timecodeScale = scale;
          }
        }

        // Duration ID: 0x4489
        if (view.getUint8(j) === 0x44 && view.getUint8(j + 1) === 0x89) {
          const vint = readEbmlVint(view, j + 2, infoEnd);
          if (vint && (vint.value === 4 || vint.value === 8)) {
            durationOffset = j + 2 + vint.width;
            durationLength = vint.value;
            break;
          }
        }
      }

      const scaledDuration = (durationSeconds * 1000000000) / timecodeScale;

      if (durationOffset !== -1 && durationOffset + durationLength <= buffer.byteLength) {
        if (durationLength === 8) {
          view.setFloat64(durationOffset, scaledDuration, false);
        } else {
          view.setFloat32(durationOffset, scaledDuration, false);
        }
        return new Blob([buffer], { type: blob.type || "video/webm" });
      }

      // Duration element not present inside Info — insert Duration tag and update Info (and finite Segment) VINT sizes
      const durationTag = new Uint8Array(11);
      durationTag[0] = 0x44;
      durationTag[1] = 0x89;
      durationTag[2] = 0x88; // 8-byte Float64
      new DataView(durationTag.buffer).setFloat64(3, scaledDuration, false);

      const u8 = new Uint8Array(buffer);
      let newInfoVintBytes = null;
      let extraInfoBytes = 0;

      if (!infoVint.isUnknown) {
        const newInfoSize = infoVint.value + durationTag.byteLength;
        const maxForCurrentWidth = Math.pow(2, 7 * infoVint.width) - 2;
        if (newInfoSize <= maxForCurrentWidth) {
          newInfoVintBytes = encodeEbmlVint(newInfoSize, infoVint.width);
        } else {
          newInfoVintBytes = encodeEbmlVint(newInfoSize);
          extraInfoBytes = newInfoVintBytes.byteLength - infoVint.width;
        }
      }

      // If Segment size is finite, update it too
      let segPatch = null;
      if (segmentOffset !== -1 && segmentOffset < infoOffset) {
        const segVint = readEbmlVint(view, segmentOffset + 4, infoOffset);
        if (segVint && !segVint.isUnknown) {
          const newSegSize = segVint.value + durationTag.byteLength + extraInfoBytes;
          const maxForSegWidth = Math.pow(2, 7 * segVint.width) - 2;
          if (newSegSize <= maxForSegWidth) {
            segPatch = { offset: segmentOffset + 4, bytes: encodeEbmlVint(newSegSize, segVint.width) };
          }
        }
      }

      const outView = u8.slice();
      if (segPatch) {
        outView.set(segPatch.bytes, segPatch.offset);
      }

      if (newInfoVintBytes && extraInfoBytes === 0) {
        outView.set(newInfoVintBytes, infoOffset + 4);
        return new Blob(
          [outView.subarray(0, infoPayloadStart), durationTag, outView.subarray(infoPayloadStart)],
          { type: blob.type || "video/webm" }
        );
      } else if (newInfoVintBytes) {
        return new Blob(
          [outView.subarray(0, infoOffset + 4), newInfoVintBytes, durationTag, outView.subarray(infoPayloadStart)],
          { type: blob.type || "video/webm" }
        );
      }

      return new Blob(
        [outView.subarray(0, infoPayloadStart), durationTag, outView.subarray(infoPayloadStart)],
        { type: blob.type || "video/webm" }
      );
    } catch (err) {
      console.warn("fixWebmDuration fallback to original blob:", err);
      return blob;
    }
  }

  // =========================================================================
  // PURE-JS FASTSTART ISO-BMFF MP4 MUXER (ftyp -> moov -> mdat)
  // Produces 100% standards-compliant H.264 (avc1) + AAC-LC (mp4a.40.2) MP4
  // playable across Chrome, Edge, Firefox, Safari, iOS, Android, QuickTime, WMP
  // =========================================================================
  function binaryPartSize(part) {
    return Math.max(0, Number(part?.size ?? part?.byteLength) || 0);
  }

  class FastStartMp4Muxer {
    constructor({ width = 0, height = 0, fps = 30, audioSampleRate = 48000, audioChannels = 2, audioBitrate = 128000, audioOnly = false }) {
      this.width = width;
      this.height = height;
      this.fps = fps || 30;
      this.audioSampleRate = audioSampleRate || 48000;
      this.audioChannels = audioChannels || 2;
      this.audioBitrate = audioBitrate || 128000;
      this.audioOnly = audioOnly;
      this.avcDescription = null;
      this.audioDescription = null;
      this.videoSamples = []; // { data, tsUs, durUs, key }
      this.audioSamples = []; // { data, tsUs, durUs }
    }

    addVideoChunk(chunk, meta) {
      if (meta?.decoderConfig?.description && !this.avcDescription) {
        const desc = meta.decoderConfig.description;
        this.avcDescription = desc instanceof Uint8Array ? new Uint8Array(desc) : new Uint8Array(desc);
      }
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      this.videoSamples.push({
        data: new Blob([data]),
        tsUs: chunk.timestamp,
        durUs: chunk.duration || Math.round(1_000_000 / this.fps),
        key: chunk.type === "key"
      });
    }

    addAudioChunk(chunk, meta) {
      if (meta?.decoderConfig?.description && !this.audioDescription) {
        const desc = meta.decoderConfig.description;
        this.audioDescription = desc instanceof Uint8Array ? new Uint8Array(desc) : new Uint8Array(desc);
      }
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      this.audioSamples.push({
        data: new Blob([data]),
        tsUs: chunk.timestamp,
        durUs: chunk.duration || Math.round((1024 * 1_000_000) / this.audioSampleRate)
      });
    }

    static u32(n) {
      const b = new Uint8Array(4);
      new DataView(b.buffer).setUint32(0, n >>> 0);
      return b;
    }

    static u16(n) {
      const b = new Uint8Array(2);
      new DataView(b.buffer).setUint16(0, n & 0xffff);
      return b;
    }

    static str(s) {
      const b = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
      return b;
    }

    static concat(...arrays) {
      let len = 0;
      for (const a of arrays) len += a.byteLength;
      const out = new Uint8Array(len);
      let off = 0;
      for (const a of arrays) {
        out.set(a, off);
        off += a.byteLength;
      }
      return out;
    }

    static box(type, ...children) {
      const body = FastStartMp4Muxer.concat(...children);
      return FastStartMp4Muxer.concat(FastStartMp4Muxer.u32(8 + body.byteLength), FastStartMp4Muxer.str(type), body);
    }

    static fullBox(type, version, flags, ...children) {
      const hdr = new Uint8Array(4);
      hdr[0] = version & 0xff;
      hdr[1] = (flags >> 16) & 0xff;
      hdr[2] = (flags >> 8) & 0xff;
      hdr[3] = flags & 0xff;
      return FastStartMp4Muxer.box(type, hdr, ...children);
    }

    finalize() {
      const { u32, u16, str, concat, box, fullBox } = FastStartMp4Muxer;
      const hasVideo = !this.audioOnly && this.videoSamples.length > 0 && this.avcDescription;
      const hasAudio = this.audioSamples.length > 0 && this.audioDescription;

      if (!hasVideo && !hasAudio) {
        throw new Error("MP4 muxer received zero encoded video or audio samples.");
      }

      // Compute video timing in 90kHz timescale (handles monotonic DTS + optional ctts if B-frames ever occur)
      const vTimescale = 90000;
      const vDeltas = [];
      let vTotalTicks = 0;
      let cttsOffsets = null;

      if (hasVideo) {
        const sortedPts = this.videoSamples.map((s) => s.tsUs).sort((a, b) => a - b);
        let hasOutOfOrder = false;
        for (let i = 0; i < this.videoSamples.length; i++) {
          if (this.videoSamples[i].tsUs !== sortedPts[i]) {
            hasOutOfOrder = true;
            break;
          }
        }
        const dtsUsList = hasOutOfOrder ? sortedPts : this.videoSamples.map((s) => s.tsUs);

        for (let i = 0; i < this.videoSamples.length; i++) {
          let delta;
          if (i + 1 < this.videoSamples.length) {
            const dtUs = Math.max(1000, dtsUsList[i + 1] - dtsUsList[i]);
            delta = Math.max(1, Math.round((dtUs * vTimescale) / 1_000_000));
          } else {
            delta = Math.max(1, Math.round(((this.videoSamples[i].durUs || (1_000_000 / this.fps)) * vTimescale) / 1_000_000));
          }
          vDeltas.push(delta);
          vTotalTicks += delta;
        }

        if (hasOutOfOrder) {
          cttsOffsets = this.videoSamples.map((s, i) => Math.round(((s.tsUs - dtsUsList[i]) * vTimescale) / 1_000_000));
        }
      }
      const vDurMs = hasVideo ? Math.round((vTotalTicks / vTimescale) * 1000) : 0;

      // Compute audio timing in audioSampleRate timescale
      const aTimescale = this.audioSampleRate;
      const aDeltas = [];
      let aTotalTicks = 0;
      if (hasAudio) {
        for (let i = 0; i < this.audioSamples.length; i++) {
          const durUs = this.audioSamples[i].durUs || (1024 * 1_000_000) / aTimescale;
          const delta = Math.max(1, Math.round((durUs * aTimescale) / 1_000_000));
          aDeltas.push(delta);
          aTotalTicks += delta;
        }
      }
      const aDurMs = hasAudio ? Math.round((aTotalTicks / aTimescale) * 1000) : 0;
      const movieDurMs = Math.max(vDurMs, aDurMs, 1);

      // Interleave samples in mdat by timestamp
      const mdatItems = [];
      let vi = 0;
      let ai = 0;
      while ((hasVideo && vi < this.videoSamples.length) || (hasAudio && ai < this.audioSamples.length)) {
        const takeVideo =
          hasVideo &&
          vi < this.videoSamples.length &&
          (!hasAudio || ai >= this.audioSamples.length || this.videoSamples[vi].tsUs <= this.audioSamples[ai].tsUs);
        if (takeVideo) {
          mdatItems.push({ track: "v", idx: vi, data: this.videoSamples[vi].data });
          vi++;
        } else {
          mdatItems.push({ track: "a", idx: ai, data: this.audioSamples[ai].data });
          ai++;
        }
      }

      const vOffsets = new Float64Array(hasVideo ? this.videoSamples.length : 0);
      const aOffsets = new Float64Array(hasAudio ? this.audioSamples.length : 0);
      let relOffset = 0;
      for (const item of mdatItems) {
        if (item.track === "v") vOffsets[item.idx] = relOffset;
        else aOffsets[item.idx] = relOffset;
        relOffset += binaryPartSize(item.data);
      }

      function buildStts(deltas) {
        const runs = [];
        for (const d of deltas) {
          if (runs.length && runs[runs.length - 1].delta === d) runs[runs.length - 1].count++;
          else runs.push({ count: 1, delta: d });
        }
        const buf = new Uint8Array(4 + runs.length * 8);
        const dv = new DataView(buf.buffer);
        dv.setUint32(0, runs.length);
        for (let i = 0; i < runs.length; i++) {
          dv.setUint32(4 + i * 8, runs[i].count);
          dv.setUint32(8 + i * 8, runs[i].delta);
        }
        return fullBox("stts", 0, 0, buf);
      }

      function buildCtts(offsets) {
        const runs = [];
        for (const off of offsets) {
          if (runs.length && runs[runs.length - 1].off === off) runs[runs.length - 1].count++;
          else runs.push({ count: 1, off });
        }
        const buf = new Uint8Array(4 + runs.length * 8);
        const dv = new DataView(buf.buffer);
        dv.setUint32(0, runs.length);
        for (let i = 0; i < runs.length; i++) {
          dv.setUint32(4 + i * 8, runs[i].count);
          dv.setInt32(8 + i * 8, runs[i].off);
        }
        return fullBox("ctts", 1, 0, buf);
      }

      function buildStsz(samples) {
        const buf = new Uint8Array(8 + samples.length * 4);
        const dv = new DataView(buf.buffer);
        dv.setUint32(0, 0);
        dv.setUint32(4, samples.length);
        for (let i = 0; i < samples.length; i++) {
          dv.setUint32(8 + i * 4, binaryPartSize(samples[i].data));
        }
        return fullBox("stsz", 0, 0, buf);
      }

      function buildChunkOffsets(offsets, baseOffset, useCo64) {
        if (!useCo64) {
          const buf = new Uint8Array(4 + offsets.length * 4);
          const dv = new DataView(buf.buffer);
          dv.setUint32(0, offsets.length);
          for (let i = 0; i < offsets.length; i++) {
            dv.setUint32(4 + i * 4, offsets[i] + baseOffset);
          }
          return fullBox("stco", 0, 0, buf);
        }
        const buf = new Uint8Array(4 + offsets.length * 8);
        const dv = new DataView(buf.buffer);
        dv.setUint32(0, offsets.length);
        for (let i = 0; i < offsets.length; i++) {
          dv.setBigUint64(4 + i * 8, BigInt(offsets[i] + baseOffset));
        }
        return fullBox("co64", 0, 0, buf);
      }

      function buildStscSingle() {
        return fullBox("stsc", 0, 0, u32(1), u32(1), u32(1), u32(1));
      }

      function buildStss(samples) {
        const keys = [];
        for (let i = 0; i < samples.length; i++) {
          if (samples[i].key) keys.push(i + 1);
        }
        if (keys.length === 0) keys.push(1);
        const buf = new Uint8Array(4 + keys.length * 4);
        const dv = new DataView(buf.buffer);
        dv.setUint32(0, keys.length);
        for (let i = 0; i < keys.length; i++) {
          dv.setUint32(4 + i * 4, keys[i]);
        }
        return fullBox("stss", 0, 0, buf);
      }

      const matrix = concat(
        u32(0x00010000), u32(0), u32(0),
        u32(0), u32(0x00010000), u32(0),
        u32(0), u32(0), u32(0x40000000)
      );

      const useCo64 = relOffset > 0xf0000000;
      const nextTrackId = (hasVideo ? 1 : 0) + (hasAudio ? 1 : 0) + 1;
      const self = this;

      const buildMoov = (mdatPayloadBase) => {
        const mvhd = fullBox(
          "mvhd",
          0,
          0,
          u32(0),
          u32(0),
          u32(1000),
          u32(movieDurMs),
          u32(0x00010000),
          u16(0x0100),
          u16(0),
          u32(0),
          u32(0),
          matrix,
          new Uint8Array(24),
          u32(nextTrackId)
        );

        const tracks = [];
        let trackIdCounter = 1;

        if (hasVideo) {
          const tid = trackIdCounter++;
          const vTkhd = fullBox(
            "tkhd",
            0,
            3,
            u32(0),
            u32(0),
            u32(tid),
            u32(0),
            u32(vDurMs),
            u32(0),
            u32(0),
            u16(0),
            u16(0),
            u16(0),
            u16(0),
            matrix,
            u32(self.width << 16),
            u32(self.height << 16)
          );
          const vMdhd = fullBox("mdhd", 0, 0, u32(0), u32(0), u32(vTimescale), u32(vTotalTicks), u16(0x55c4), u16(0));
          const vHdlr = fullBox("hdlr", 0, 0, u32(0), str("vide"), u32(0), u32(0), u32(0), str("VideoHandler\0"));
          const vmhd = fullBox("vmhd", 0, 1, u16(0), u16(0), u16(0), u16(0));
          const dinf = box("dinf", fullBox("dref", 0, 0, u32(1), fullBox("url ", 0, 1)));

          const avcC = box("avcC", self.avcDescription);
          const pasp = box("pasp", u32(1), u32(1));
          const compressorName = new Uint8Array(32);
          const avc1 = box(
            "avc1",
            new Uint8Array(6),
            u16(1),
            u16(0),
            u16(0),
            u32(0),
            u32(0),
            u32(0),
            u16(self.width),
            u16(self.height),
            u32(0x00480000),
            u32(0x00480000),
            u32(0),
            u16(1),
            compressorName,
            u16(0x0018),
            u16(0xffff),
            avcC,
            pasp
          );
          const vStsd = fullBox("stsd", 0, 0, u32(1), avc1);
          const stblChildren = [vStsd, buildStts(vDeltas)];
          if (cttsOffsets) stblChildren.push(buildCtts(cttsOffsets));
          stblChildren.push(
            buildStss(self.videoSamples),
            buildStscSingle(),
            buildStsz(self.videoSamples),
            buildChunkOffsets(vOffsets, mdatPayloadBase, useCo64)
          );
          const vStbl = box("stbl", ...stblChildren);
          tracks.push(box("trak", vTkhd, box("mdia", vMdhd, vHdlr, box("minf", vmhd, dinf, vStbl))));
        }

        if (hasAudio) {
          const tid = trackIdCounter++;
          const aTkhd = fullBox(
            "tkhd",
            0,
            3,
            u32(0),
            u32(0),
            u32(tid),
            u32(0),
            u32(aDurMs),
            u32(0),
            u32(0),
            u16(0),
            u16(0),
            u16(0x0100),
            u16(0),
            matrix,
            u32(0),
            u32(0)
          );
          const aMdhd = fullBox("mdhd", 0, 0, u32(0), u32(0), u32(aTimescale), u32(aTotalTicks), u16(0x55c4), u16(0));
          const aHdlr = fullBox("hdlr", 0, 0, u32(0), str("soun"), u32(0), u32(0), u32(0), str("SoundHandler\0"));
          const smhd = fullBox("smhd", 0, 0, u16(0), u16(0));
          const aDinf = box("dinf", fullBox("dref", 0, 0, u32(1), fullBox("url ", 0, 1)));

          const asc = self.audioDescription;
          const decSpecific = concat(new Uint8Array([0x05, asc.byteLength]), asc);
          const decConfig = concat(
            new Uint8Array([0x04, 13 + decSpecific.byteLength, 0x40, 0x15, 0, 0, 0]),
            u32(self.audioBitrate),
            u32(self.audioBitrate),
            decSpecific
          );
          const slConfig = new Uint8Array([0x06, 0x01, 0x02]);
          const esDescr = concat(
            new Uint8Array([0x03, 3 + decConfig.byteLength + slConfig.byteLength, 0x00, tid & 0xff, 0x00]),
            decConfig,
            slConfig
          );
          const esds = fullBox("esds", 0, 0, esDescr);
          const mp4a = box(
            "mp4a",
            new Uint8Array(6),
            u16(1),
            u32(0),
            u32(0),
            u16(self.audioChannels),
            u16(16),
            u16(0),
            u16(0),
            u32(self.audioSampleRate << 16),
            esds
          );
          const aStsd = fullBox("stsd", 0, 0, u32(1), mp4a);
          const aStbl = box(
            "stbl",
            aStsd,
            buildStts(aDeltas),
            buildStscSingle(),
            buildStsz(self.audioSamples),
            buildChunkOffsets(aOffsets, mdatPayloadBase, useCo64)
          );
          tracks.push(box("trak", aTkhd, box("mdia", aMdhd, aHdlr, box("minf", smhd, aDinf, aStbl))));
        }

        return box("moov", mvhd, ...tracks);
      };

      const ftyp = box("ftyp", str("isom"), u32(512), str("isom"), str("iso2"), str("avc1"), str("mp41"));
      const dummyMoov = buildMoov(0);
      const mdatHdrSize = relOffset + 8 > 0xffffffff ? 16 : 8;
      const mdatPayloadBase = ftyp.byteLength + dummyMoov.byteLength + mdatHdrSize;
      const moov = buildMoov(mdatPayloadBase);

      let mdatHdr;
      if (mdatHdrSize === 8) {
        mdatHdr = concat(u32(8 + relOffset), str("mdat"));
      } else {
        const b = new Uint8Array(16);
        const dv = new DataView(b.buffer);
        dv.setUint32(0, 1);
        b.set(str("mdat"), 4);
        dv.setBigUint64(8, BigInt(16 + relOffset));
        mdatHdr = b;
      }

      const parts = [ftyp, moov, mdatHdr];
      for (const item of mdatItems) {
        parts.push(item.data);
      }
      const output = new Blob(parts, { type: hasVideo ? "video/mp4" : "audio/mp4" });
      this.videoSamples.length = 0;
      this.audioSamples.length = 0;
      return output;
    }
  }

  // =========================================================================
  // PURE-JS WEBM MUXER (EBML + Segment + Info + Tracks + Clusters + Cues)
  // Produces 100% valid, seekable WebM for VP9 / VP8 / AV1 + Opus
  // =========================================================================
  class WebmMuxer {
    constructor({ width = 0, height = 0, videoCodec = "vp9", audioSampleRate = 48000, audioChannels = 2, audioOnly = false }) {
      this.width = width;
      this.height = height;
      this.videoCodec = videoCodec;
      this.audioSampleRate = audioSampleRate || 48000;
      this.audioChannels = audioChannels || 2;
      this.audioOnly = audioOnly;
      this.videoDescription = null;
      this.audioDescription = null;
      this.videoChunks = [];
      this.audioChunks = [];
    }

    addVideoChunk(chunk, meta) {
      if (meta?.decoderConfig?.description && !this.videoDescription) {
        this.videoDescription = new Uint8Array(meta.decoderConfig.description);
      }
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      this.videoChunks.push({
        track: 1,
        data: new Blob([data]),
        tsMs: Math.max(0, Math.round(chunk.timestamp / 1000)),
        durMs: Math.max(1, Math.round((chunk.duration || 33333) / 1000)),
        key: chunk.type === "key"
      });
    }

    addAudioChunk(chunk, meta) {
      if (meta?.decoderConfig?.description && !this.audioDescription) {
        this.audioDescription = new Uint8Array(meta.decoderConfig.description);
      }
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      this.audioChunks.push({
        track: 2,
        data: new Blob([data]),
        tsMs: Math.max(0, Math.round(chunk.timestamp / 1000)),
        durMs: Math.max(1, Math.round((chunk.duration || 20000) / 1000)),
        key: true
      });
    }

    static idBytes(id) {
      if (id <= 0xff) return new Uint8Array([id]);
      if (id <= 0xffff) return new Uint8Array([(id >> 8) & 0xff, id & 0xff]);
      if (id <= 0xffffff) return new Uint8Array([(id >> 16) & 0xff, (id >> 8) & 0xff, id & 0xff]);
      return new Uint8Array([(id >>> 24) & 0xff, (id >> 16) & 0xff, (id >> 8) & 0xff, id & 0xff]);
    }

    static uintBytes(val) {
      let n = BigInt(val);
      if (n === 0n) return new Uint8Array([0]);
      const bytes = [];
      while (n > 0n) {
        bytes.unshift(Number(n & 0xffn));
        n >>= 8n;
      }
      return new Uint8Array(bytes);
    }

    static f64Bytes(val) {
      const b = new Uint8Array(8);
      new DataView(b.buffer).setFloat64(0, val, false);
      return b;
    }

    static strBytes(s) {
      const b = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
      return b;
    }

    static concat(...arrays) {
      let len = 0;
      for (const a of arrays) len += a.byteLength;
      const out = new Uint8Array(len);
      let off = 0;
      for (const a of arrays) {
        out.set(a, off);
        off += a.byteLength;
      }
      return out;
    }

    static el(id, ...parts) {
      const body = parts.length === 1 ? parts[0] : WebmMuxer.concat(...parts);
      return WebmMuxer.concat(WebmMuxer.idBytes(id), encodeEbmlVint(body.byteLength), body);
    }

    finalize() {
      const { uintBytes, f64Bytes, strBytes, concat, el } = WebmMuxer;
      const hasVideo = !this.audioOnly && this.videoChunks.length > 0;
      const hasAudio = this.audioChunks.length > 0;

      if (!hasVideo && !hasAudio) {
        throw new Error("WebM muxer received zero encoded video or audio samples.");
      }

      const lastV = hasVideo ? this.videoChunks[this.videoChunks.length - 1] : null;
      const lastA = hasAudio ? this.audioChunks[this.audioChunks.length - 1] : null;
      const totalDurMs = Math.max(
        lastV ? lastV.tsMs + lastV.durMs : 0,
        lastA ? lastA.tsMs + lastA.durMs : 0,
        1
      );

      // EBML Header
      const ebmlHeader = el(
        0x1a45dfa3,
        el(0x4286, uintBytes(1)),
        el(0x42f7, uintBytes(1)),
        el(0x42f2, uintBytes(4)),
        el(0x42f3, uintBytes(8)),
        el(0x4282, strBytes("webm")),
        el(0x4287, uintBytes(4)),
        el(0x4285, uintBytes(2))
      );

      // Info
      const info = el(
        0x1549a966,
        el(0x2ad7b1, uintBytes(1000000)),
        el(0x4d80, strBytes("FluxWebP")),
        el(0x5741, strBytes("FluxWebP-WebCodecs")),
        el(0x4489, f64Bytes(totalDurMs))
      );

      // Tracks
      const trackEntries = [];
      if (hasVideo) {
        const codecMap = { vp9: "V_VP9", vp8: "V_VP8", av1: "V_AV1" };
        const codecId = codecMap[this.videoCodec] || "V_VP9";
        const vParts = [
          el(0xd7, uintBytes(1)),
          el(0x73c5, uintBytes(1)),
          el(0x83, uintBytes(1)),
          el(0x86, strBytes(codecId)),
          el(0xe0, el(0xb0, uintBytes(this.width)), el(0xba, uintBytes(this.height)))
        ];
        if (this.videoDescription && this.videoDescription.byteLength > 0) {
          vParts.push(el(0x63a2, this.videoDescription));
        }
        trackEntries.push(el(0xae, ...vParts));
      }

      if (hasAudio) {
        const opusHead =
          this.audioDescription && this.audioDescription.byteLength >= 19
            ? this.audioDescription
            : new Uint8Array([
              79, 112, 117, 115, 72, 101, 97, 100, // "OpusHead"
              1, this.audioChannels, 56, 1, 128, 187, 0, 0, 0, 0, 0
            ]);
        const audioTrackNum = hasVideo ? 2 : 1;
        this.audioChunks.forEach((c) => {
          c.track = audioTrackNum;
        });
        trackEntries.push(
          el(
            0xae,
            el(0xd7, uintBytes(audioTrackNum)),
            el(0x73c5, uintBytes(audioTrackNum)),
            el(0x83, uintBytes(2)),
            el(0x86, strBytes("A_OPUS")),
            el(0x63a2, opusHead),
            el(0x56aa, uintBytes(6500000)),
            el(0x56bb, uintBytes(80000000)),
            el(0xe1, el(0xb5, f64Bytes(this.audioSampleRate)), el(0x9f, uintBytes(this.audioChannels)))
          )
        );
      }

      const tracks = el(0x1654ae6b, ...trackEntries);

      // Merge chunks in timestamp order
      const allChunks = [];
      let vi = 0;
      let ai = 0;
      while ((hasVideo && vi < this.videoChunks.length) || (hasAudio && ai < this.audioChunks.length)) {
        const takeVideo =
          hasVideo &&
          vi < this.videoChunks.length &&
          (!hasAudio || ai >= this.audioChunks.length || this.videoChunks[vi].tsMs <= this.audioChunks[ai].tsMs);
        if (takeVideo) allChunks.push(this.videoChunks[vi++]);
        else allChunks.push(this.audioChunks[ai++]);
      }

      // Build Clusters & Cues
      const clusterParts = [];
      const cueEntries = [];
      let segPayloadOffset = info.byteLength + tracks.byteLength;
      let curClusterTime = 0;
      let curClusterBlocks = [];

      const flushCluster = () => {
        if (curClusterBlocks.length === 0) return;
        const clusterTime = el(0xe7, uintBytes(curClusterTime));
        const clusterPayloadSize = clusterTime.byteLength + curClusterBlocks.reduce((sum, part) => sum + binaryPartSize(part), 0);
        const clusterHeader = concat(WebmMuxer.idBytes(0x1f43b675), encodeEbmlVint(clusterPayloadSize));
        const clusterEl = new Blob([clusterHeader, clusterTime, ...curClusterBlocks]);
        clusterParts.push(clusterEl);
        segPayloadOffset += clusterEl.size;
        curClusterBlocks = [];
      };

      for (const ch of allChunks) {
        const needNewCluster =
          curClusterBlocks.length === 0 ||
          (hasVideo && ch.track === 1 && ch.key && ch.tsMs - curClusterTime >= 1000) ||
          (!hasVideo && ch.tsMs - curClusterTime >= 4000) ||
          ch.tsMs - curClusterTime > 25000;

        if (needNewCluster) {
          flushCluster();
          curClusterTime = ch.tsMs;
          if (!hasVideo || (ch.track === 1 && ch.key)) {
            cueEntries.push(
              el(0xbb, el(0xb3, uintBytes(curClusterTime)), el(0xb7, el(0xf7, uintBytes(ch.track)), el(0xf1, uintBytes(segPayloadOffset))))
            );
          }
        }

        const relTime = Math.max(-32768, Math.min(32767, ch.tsMs - curClusterTime));
        const sbHeader = new Uint8Array(4);
        sbHeader[0] = 0x80 | ch.track;
        new DataView(sbHeader.buffer).setInt16(1, relTime, false);
        sbHeader[3] = ch.key ? 0x80 : 0x00;
        const blockPayloadSize = sbHeader.byteLength + binaryPartSize(ch.data);
        const blockHeader = concat(WebmMuxer.idBytes(0xa3), encodeEbmlVint(blockPayloadSize));
        curClusterBlocks.push(new Blob([blockHeader, sbHeader, ch.data]));
      }
      flushCluster();

      const cues = cueEntries.length > 0 ? el(0x1c53bb6b, ...cueEntries) : new Uint8Array(0);
      const segmentBodyLen = info.byteLength + tracks.byteLength + clusterParts.reduce((s, p) => s + p.size, 0) + cues.byteLength;
      const segmentHeader = concat(WebmMuxer.idBytes(0x18538067), encodeEbmlVint(segmentBodyLen, 8));

      const output = new Blob([ebmlHeader, segmentHeader, info, tracks, ...clusterParts, cues], {
        type: hasVideo ? "video/webm" : "audio/webm"
      });
      this.videoChunks.length = 0;
      this.audioChunks.length = 0;
      return output;
    }
  }

  /**
   * Helper: Check supported MIME types for MediaRecorder fallback
   */
  function getBestSupportedVideoMime(requestedCodec, requestedFormat = "webm") {
    if (typeof MediaRecorder === "undefined") {
      return requestedFormat === "mp4" ? "video/mp4" : "video/webm";
    }

    if (requestedCodec === "audio-only") {
      const audioCandidates =
        requestedFormat === "mp4"
          ? ["audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/webm;codecs=opus", "audio/webm"]
          : ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"];
      for (const mime of audioCandidates) {
        if (MediaRecorder.isTypeSupported(mime)) return mime;
      }
      return "audio/webm";
    }

    if (requestedFormat === "mp4" || requestedCodec === "h264") {
      const mp4Candidates = [
        "video/mp4;codecs=avc1,opus",
        "video/mp4;codecs=avc1",
        "video/mp4"
      ];
      for (const mime of mp4Candidates) {
        if (MediaRecorder.isTypeSupported(mime)) return mime;
      }
      console.warn("Browser does not support native video/mp4 MediaRecorder; falling back to video/webm.");
    }

    const map = {
      vp9: ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp9", "video/webm;codecs=vp8,opus", "video/webm;codecs=vp8", "video/webm"],
      vp8: ["video/webm;codecs=vp8,opus", "video/webm;codecs=vp8", "video/webm;codecs=vp9,opus", "video/webm"],
      av1: ["video/webm;codecs=av01.0.05M.08,opus", "video/webm;codecs=av1,opus", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"],
      h264: ["video/mp4;codecs=avc1,opus", "video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm"]
    };

    const candidates = map[requestedCodec] || map.vp9;
    for (const mime of candidates) {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    }

    return "video/webm";
  }

  const RESOLUTION_PRESETS = {
    "8k": [7680, 4320],
    "4k": [3840, 2160],
    "2160p": [3840, 2160],
    "1440p": [2560, 1440],
    "1080p": [1920, 1080],
    "720p": [1280, 720],
    "480p": [854, 480],
    "360p": [640, 360]
  };

  /**
   * Resolve output dimensions for a preset/resolution while preserving orientation & aspect ratio
   */
  function resolveOutputDimensions(meta, options = {}) {
    if (options.codec === "audio-only" || options.resolution === "none") {
      return { width: 0, height: 0 };
    }

    const srcW = Number(meta?.width) || 0;
    const srcH = Number(meta?.height) || 0;
    let outWidth = Number(options.width) || srcW || 1920;
    let outHeight = Number(options.height) || srcH || 1080;

    if (options.resolution && RESOLUTION_PRESETS[options.resolution]) {
      [outWidth, outHeight] = RESOLUTION_PRESETS[options.resolution];
    } else if (options.resolution === "source" && srcW && srcH) {
      outWidth = srcW;
      outHeight = srcH;
    }

    const rot = Number(options.rotation) || 0;
    const isQuarterTurn = rot === 90 || rot === 270;
    const effMetaW = srcW && srcH ? (isQuarterTurn ? srcH : srcW) : 0;
    const effMetaH = srcW && srcH ? (isQuarterTurn ? srcW : srcH) : 0;
    if (options.resolution === "source" && effMetaW && effMetaH) {
      outWidth = effMetaW;
      outHeight = effMetaH;
    }

    // Match portrait/vertical framing for named resolution presets (e.g. 4K vertical -> 2160x3840)
    if (
      effMetaW &&
      effMetaH &&
      options.resolution &&
      options.resolution !== "custom" &&
      options.resolution !== "source" &&
      effMetaH > effMetaW &&
      outWidth > outHeight &&
      (isQuarterTurn || options.maintainAspect !== false)
    ) {
      const tmp = outWidth;
      outWidth = outHeight;
      outHeight = tmp;
    }

    if (options.maintainAspect !== false && effMetaW && effMetaH) {
      const srcRatio = effMetaW / effMetaH;
      if (outWidth / outHeight > srcRatio) {
        outWidth = Math.round(outHeight * srcRatio);
      } else {
        outHeight = Math.round(outWidth / srcRatio);
      }
    }

    return {
      width: Math.max(2, Math.round(outWidth / 2) * 2),
      height: Math.max(2, Math.round(outHeight / 2) * 2)
    };
  }

  /**
   * Compute full compression plan (bitrates, adaptive dimensions & FPS) for any video size & duration
   */
  function calculateCompressionPlan(settings, clipDuration) {
    const dur = Math.max(0.25, Number(clipDuration) || 1);
    const muteAudio = settings.audioCodec === "mute" || settings.volume === 0;
    const isAudioOnly = settings.codec === "audio-only";
    let width = Math.max(2, Math.round((Number(settings.width) || 1280) / 2) * 2);
    let height = Math.max(2, Math.round((Number(settings.height) || 720) / 2) * 2);
    let fps = Number(settings.fps) || 30;
    let audioBitrateBps = muteAudio ? 0 : (Number(settings.audioBitrateKbps) || 128) * 1000;
    let videoBitrateBps = 2500000;

    if (settings.qualityMode === "target-size" && settings.targetSizeMB > 0) {
      // 6% headroom for MP4/WebM container tables + encoder VBR burst so output stays strictly under target MB
      const safetyMargin = 0.94;
      const totalBits = Number(settings.targetSizeMB) * 1024 * 1024 * 8 * safetyMargin;
      const totalBps = totalBits / dur;

      if (isAudioOnly) {
        audioBitrateBps = muteAudio ? 0 : Math.min(audioBitrateBps || 160000, Math.max(24000, Math.floor(totalBps)));
        videoBitrateBps = 0;
      } else {
        if (!muteAudio) {
          // Dynamically trim audio bitrate if duration is long or target size is tight so audio never overflows ceiling
          const maxAudioShare = Math.floor(totalBps * 0.22);
          if (maxAudioShare < audioBitrateBps) {
            if (maxAudioShare >= 96000) audioBitrateBps = 96000;
            else if (maxAudioShare >= 64000) audioBitrateBps = 64000;
            else if (maxAudioShare >= 48000) audioBitrateBps = 48000;
            else if (maxAudioShare >= 32000) audioBitrateBps = 32000;
            else audioBitrateBps = Math.max(16000, maxAudioShare);
          }
        }
        const remainingBps = Math.floor(totalBps - audioBitrateBps);
        // Cap target-size video bitrate to a crisp perceptual ceiling so short/compact clips are never inflated
        const pixels = width * height;
        const pixelFactor = Math.max(0.25, pixels / (1920 * 1080));
        const fpsFactor = Math.max(0.6, fps / 30);
        const perceptualMaxBps = Math.round(6000000 * pixelFactor * fpsFactor);
        const sourceCapBps = settings.sourceBitrateBps > 0 ? Math.max(600000, Math.round(settings.sourceBitrateBps * 0.9)) : perceptualMaxBps;
        const ceilingBps = Math.min(250000000, perceptualMaxBps, sourceCapBps);
        videoBitrateBps = Math.min(Math.max(remainingBps, 35000), ceilingBps);

        // Portrait + Landscape aware adaptive downscaling & FPS tuning to prevent macroblocking at low bitrates
        if (settings.adaptiveScale !== false) {
          const longEdge = Math.max(width, height);
          let targetLongEdge = longEdge;
          if (videoBitrateBps < 110000 && longEdge > 480) targetLongEdge = 480;
          else if (videoBitrateBps < 220000 && longEdge > 640) targetLongEdge = 640;
          else if (videoBitrateBps < 450000 && longEdge > 854) targetLongEdge = 854;
          else if (videoBitrateBps < 800000 && longEdge > 960) targetLongEdge = 960;
          else if (videoBitrateBps < 1800000 && longEdge > 1280) targetLongEdge = 1280;

          if (targetLongEdge < longEdge) {
            const scale = targetLongEdge / longEdge;
            width = Math.max(2, Math.round((width * scale) / 2) * 2);
            height = Math.max(2, Math.round((height * scale) / 2) * 2);
          }

          if (videoBitrateBps < 140000 && fps > 15) fps = 15;
          else if (videoBitrateBps < 320000 && fps > 24) fps = 24;
        }
      }
    } else if (settings.qualityMode === "bitrate" && settings.bitrateKbps) {
      videoBitrateBps = isAudioOnly ? 0 : Math.min(Math.max(Number(settings.bitrateKbps) * 1000, 40000), 250000000);
    } else if (!isAudioOnly) {
      const crf = Number(settings.crf) || 24;
      const pixels = width * height;
      const base1080pKbps = 3200 * Math.pow(0.85, crf - 24);
      const pixelRatio = Math.max(pixels / (1920 * 1080), 0.2);
      const fpsFactor = Math.max(0.65, Math.min(4.0, Math.pow(fps / 30, 0.75)));
      const targetKbps = Math.round(base1080pKbps * pixelRatio * fpsFactor);
      videoBitrateBps = Math.min(Math.max(targetKbps, 150), 250000) * 1000;
    }

    return {
      width,
      height,
      fps,
      videoBitrateBps,
      audioBitrateBps,
      muteAudio,
      isAudioOnly
    };
  }

  function estimateOutputBytes(plan, duration, targetSizeMB = 0) {
    const target = Number(targetSizeMB);
    if (target > 0) return Math.ceil(target * 1024 * 1024);
    const totalBps = Math.max(0, Number(plan?.videoBitrateBps) || 0) + Math.max(0, Number(plan?.audioBitrateBps) || 0);
    return Math.ceil((totalBps * Math.max(0, Number(duration) || 0) / 8) * 1.12);
  }

  function shouldUseAutoLongVideoMode({ encodingMode, isAudioOnly, clipDuration, estimatedOutputBytes, width, height, fps, qualityMode }) {
    const compactTargetOutput = qualityMode === "target-size" && estimatedOutputBytes <= 128 * 1024 * 1024;
    return encodingMode === "auto" && !isAudioOnly &&
      (clipDuration >= 300 || estimatedOutputBytes >= 512 * 1024 * 1024) &&
      Math.max(width, height) <= 4096 && fps <= 60 &&
      !compactTargetOutput;
  }

  function calculateTargetBitrate(settings, clipDuration) {
    return calculateCompressionPlan(settings, clipDuration).videoBitrateBps;
  }

  /**
   * 1-Click Synthetic Sample Video Generator
   */
  async function createSyntheticSampleVideo() {
    return new Promise((resolve, reject) => {
      try {
        const width = 1280;
        const height = 720;
        const fps = 30;
        const durationSeconds = 5.0;
        const totalFrames = durationSeconds * fps;

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");

        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        let audioCtx = null;
        let dest = null;
        let osc = null;
        if (AudioContextClass) {
          try {
            audioCtx = new AudioContextClass();
            dest = audioCtx.createMediaStreamDestination();
            osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            osc.type = "sine";
            osc.frequency.setValueAtTime(440, audioCtx.currentTime);
            gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
            osc.connect(gain);
            gain.connect(dest);
            osc.start();
          } catch (e) {
            console.warn("AudioContext tone warning:", e);
          }
        }

        const stream = canvas.captureStream(fps);
        if (dest && dest.stream.getAudioTracks().length > 0) {
          stream.addTrack(dest.stream.getAudioTracks()[0]);
        }

        const mime = getBestSupportedVideoMime("vp9", "webm");
        const recorder = new MediaRecorder(stream, {
          mimeType: mime,
          videoBitsPerSecond: 3000000
        });

        const chunks = [];
        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) chunks.push(e.data);
        };

        recorder.onstop = async () => {
          if (osc) {
            try { osc.stop(); } catch (_) { }
          }
          if (audioCtx) {
            try { audioCtx.close(); } catch (_) { }
          }
          const rawBlob = new Blob(chunks, { type: "video/webm" });
          const fixedBlob = await fixWebmDuration(rawBlob, durationSeconds);
          const sampleFile = new File([fixedBlob], "sample-handbrake-source.webm", {
            type: "video/webm",
            lastModified: Date.now()
          });
          resolve(sampleFile);
        };

        recorder.start();

        let currentFrame = 0;
        const interval = setInterval(() => {
          currentFrame++;
          const progress = currentFrame / totalFrames;
          const time = (currentFrame / fps).toFixed(2);

          const grad = ctx.createLinearGradient(0, 0, width, height);
          grad.addColorStop(0, "#0F172A");
          grad.addColorStop(0.5, "#1E293B");
          grad.addColorStop(1, "#0B0F19");
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, width, height);

          ctx.strokeStyle = "rgba(59, 130, 246, 0.15)";
          ctx.lineWidth = 1;
          for (let x = 0; x < width; x += 80) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, height);
            ctx.stroke();
          }
          for (let y = 0; y < height; y += 80) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(width, y);
            ctx.stroke();
          }

          const cx = width / 2;
          const cy = height / 2;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(progress * Math.PI * 4);
          ctx.strokeStyle = "#3B82F6";
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.arc(0, 0, 160, 0, Math.PI * 1.5);
          ctx.stroke();

          ctx.rotate(-progress * Math.PI * 6);
          ctx.strokeStyle = "#F97316";
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(0, 0, 190, 0, Math.PI);
          ctx.stroke();
          ctx.restore();

          ctx.fillStyle = "#1E293B";
          ctx.beginPath();
          ctx.arc(cx, cy, 120, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = "#475569";
          ctx.lineWidth = 2;
          ctx.stroke();

          ctx.fillStyle = "#F8FAFC";
          ctx.font = "bold 34px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText("FluxWebP Transcoder", cx, cy - 30);

          ctx.fillStyle = "#F97316";
          ctx.font = "bold 48px monospace";
          const countdown = Math.max(0, durationSeconds - currentFrame / fps).toFixed(1);
          ctx.fillText(`${countdown}s`, cx, cy + 30);

          ctx.fillStyle = "#94A3B8";
          ctx.font = "600 18px monospace";
          ctx.fillText(`Frame ${currentFrame} / ${totalFrames} • 720p30`, cx, cy + 70);

          ctx.fillStyle = "rgba(15, 23, 42, 0.75)";
          ctx.fillRect(0, 0, width, 50);
          ctx.fillStyle = "#38BDF8";
          ctx.font = "bold 16px -apple-system, sans-serif";
          ctx.textAlign = "left";
          ctx.fillText("● HANDBRAKE TEST PATTERN (VP9/WEBM SOURCE)", 30, 32);
          ctx.textAlign = "right";
          ctx.fillText(`TC: 00:0${Math.floor(time)}:${Math.floor((currentFrame % 30) * 3.33).toString().padStart(2, "0")}`, width - 30, 32);

          ctx.fillStyle = "rgba(255, 255, 255, 0.1)";
          ctx.fillRect(0, height - 12, width, 12);
          ctx.fillStyle = "#2563EB";
          ctx.fillRect(0, height - 12, width * progress, 12);

          if (currentFrame >= totalFrames) {
            clearInterval(interval);
            recorder.stop();
          }
        }, 1000 / fps);
      } catch (err) {
        reject(err);
      }
    });
  }

  // --- Shared Frame Transformation Renderer ---
  function drawTransformedFrame(ctx, video, srcWidth, srcHeight, outWidth, outHeight, options) {
    ctx.save();
    ctx.fillStyle = options.bgColor || "#000000";
    ctx.fillRect(0, 0, outWidth, outHeight);

    const rot = Number(options.rotation) || 0;
    const rotRad = (rot * Math.PI) / 180;
    const isQuarterTurn = rot === 90 || rot === 270;
    const effSrcW = isQuarterTurn ? srcHeight : srcWidth;
    const effSrcH = isQuarterTurn ? srcWidth : srcHeight;
    const srcAspect = effSrcW / Math.max(1, effSrcH);
    const dstAspect = outWidth / Math.max(1, outHeight);

    if (rot !== 0 || options.flipH || options.flipV) {
      let drawW = outWidth;
      let drawH = outHeight;
      if (options.fit === "cover") {
        if (srcAspect > dstAspect) {
          drawH = outHeight;
          drawW = outHeight * srcAspect;
        } else {
          drawW = outWidth;
          drawH = outWidth / srcAspect;
        }
      } else {
        if (srcAspect > dstAspect) {
          drawW = outWidth;
          drawH = outWidth / srcAspect;
        } else {
          drawH = outHeight;
          drawW = outHeight * srcAspect;
        }
      }
      const unrotW = isQuarterTurn ? drawH : drawW;
      const unrotH = isQuarterTurn ? drawW : drawH;

      ctx.translate(outWidth / 2, outHeight / 2);
      if (rot !== 0) ctx.rotate(rotRad);
      if (options.flipH || options.flipV) {
        ctx.scale(options.flipH ? -1 : 1, options.flipV ? -1 : 1);
      }
      ctx.drawImage(video, -unrotW / 2, -unrotH / 2, unrotW, unrotH);
    } else if (options.fit === "cover") {
      let sx = 0, sy = 0, sw = srcWidth, sh = srcHeight;
      if (srcAspect > dstAspect) {
        sw = srcHeight * dstAspect;
        sx = (srcWidth - sw) / 2;
      } else {
        sh = srcWidth / dstAspect;
        sy = (srcHeight - sh) / 2;
      }
      ctx.drawImage(video, sx, sy, sw, sh, 0, 0, outWidth, outHeight);
    } else {
      let dx = 0, dy = 0, dw = outWidth, dh = outHeight;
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
    ctx.restore();
  }

  // --- WebCodecs Codec Config Selector ---
  async function selectWebCodecsConfig({ format, codec, width, height, videoBps, fps, bitrateMode, wantAudio, audioBps, audioSampleRate, audioChannels, forceSoftware = false, fast = false }) {
    if (typeof VideoEncoder === "undefined" || (wantAudio && typeof AudioEncoder === "undefined")) {
      return null;
    }

    let videoConfig = null;
    if (codec !== "audio-only") {
      const pixels = width * height;
      const mbPerSec = Math.ceil(width / 16) * Math.ceil(height / 16) * (fps || 30);
      let candidates;
      if (format === "mp4" || codec === "h264") {
        // Probe higher H.264 levels first for 4K high-frame-rate and 8K outputs.
        if (pixels > 3840 * 2176 || mbPerSec > 2073600) {
          candidates = ["avc1.64003E", "avc1.4D403E", "avc1.64003C", "avc1.4D403C", "avc1.640034", "avc1.4D4034"];
        } else if (pixels > 1920 * 1088 && mbPerSec > 983040) {
          candidates = ["avc1.640034", "avc1.4D4034", "avc1.42E034", "avc1.640033", "avc1.4D4033", "avc1.64003C"];
        } else if (pixels > 1920 * 1088) {
          candidates = ["avc1.640033", "avc1.4D4033", "avc1.42E033", "avc1.640034", "avc1.640032", "avc1.4D4032"];
        } else if (pixels > 1280 * 720) {
          candidates = ["avc1.640028", "avc1.4D4028", "avc1.64002A", "avc1.640033", "avc1.4D4033"];
        } else {
          candidates = ["avc1.4D401F", "avc1.42E01F", "avc1.640028", "avc1.4D4028", "avc1.42E01E"];
        }
      } else if (codec === "vp8") {
        candidates = ["vp8"];
      } else if (codec === "av1") {
        if (pixels > 3840 * 2160) {
          candidates = fps > 60
            ? ["av01.0.19M.08", "av01.0.18M.08", "av01.0.17M.08", "av01.0.16M.08"]
            : fps > 30
              ? ["av01.0.18M.08", "av01.0.17M.08", "av01.0.16M.08", "av01.0.15M.08"]
              : ["av01.0.16M.08", "av01.0.17M.08", "av01.0.15M.08", "av01.0.14M.08"];
        } else if (pixels > 1920 * 1088) {
          candidates = fps > 60
            ? ["av01.0.15M.08", "av01.0.14M.08", "av01.0.13M.08", "av01.0.12M.08", "av01.0.11M.08"]
            : fps > 30
              ? ["av01.0.13M.08", "av01.0.14M.08", "av01.0.12M.08", "av01.0.11M.08", "av01.0.10M.08"]
              : ["av01.0.12M.08", "av01.0.13M.08", "av01.0.11M.08", "av01.0.10M.08", "av01.0.08M.08"];
        } else {
          candidates = fps > 60
            ? ["av01.0.11M.08", "av01.0.10M.08", "av01.0.09M.08", "av01.0.08M.08"]
            : ["av01.0.08M.08", "av01.0.09M.08", "av01.0.10M.08"];
        }
      } else {
        if (pixels > 3840 * 2160) {
          candidates = fps > 60
            ? ["vp09.00.63.08", "vp09.00.62.08", "vp09.00.61.08", "vp09.00.60.08", "vp09.00.51.08"]
            : fps > 30
              ? ["vp09.00.62.08", "vp09.00.61.08", "vp09.00.60.08", "vp09.00.51.08"]
              : ["vp09.00.60.08", "vp09.00.61.08", "vp09.00.51.08"];
        } else if (pixels > 1920 * 1088) {
          candidates = fps > 60
            ? ["vp09.00.52.08", "vp09.00.51.08", "vp09.00.50.08", "vp09.00.41.08", "vp8"]
            : fps > 30
              ? ["vp09.00.51.08", "vp09.00.52.08", "vp09.00.50.08", "vp09.00.41.08", "vp8"]
              : ["vp09.00.50.08", "vp09.00.51.08", "vp09.00.41.08", "vp09.00.10.08", "vp8"];
        } else if (pixels > 1280 * 720) {
          candidates = ["vp09.00.41.08", "vp09.00.40.08", "vp09.00.31.08", "vp09.00.10.08", "vp8"];
        } else {
          candidates = ["vp09.00.31.08", "vp09.00.10.08", "vp09.00.41.08", "vp8"];
        }
      }

      const highLoad = pixels > 3840 * 2160 || fps > 60;
      const hwModes = forceSoftware ? ["prefer-software", "no-preference"] : highLoad ? ["prefer-hardware", "no-preference"] : ["prefer-hardware", "no-preference", "prefer-software"];
      const bmModes = bitrateMode === "constant" ? ["constant", "variable"] : ["variable", "constant"];

      outer:
      for (const c of candidates) {
        for (const bm of bmModes) {
          for (const hw of hwModes) {
            const cfg = {
              codec: c,
              width,
              height,
              bitrate: videoBps,
              framerate: fps,
              bitrateMode: bm,
              latencyMode: highLoad || fast ? "realtime" : "quality",
              hardwareAcceleration: hw
            };
            if (c.startsWith("avc1")) {
              cfg.avc = { format: "avc" };
            }
            try {
              const sup = await VideoEncoder.isConfigSupported(cfg);
              if (sup && sup.supported) {
                videoConfig = sup.config || cfg;
                break outer;
              }
            } catch (_) { }
          }
        }
      }

      if (!videoConfig) return null;
    }

    let audioConfig = null;
    if (wantAudio) {
      const aCodec = format === "mp4" ? "mp4a.40.2" : "opus";
      const cfg = {
        codec: aCodec,
        sampleRate: audioSampleRate || 48000,
        numberOfChannels: audioChannels || 2,
        bitrate: Math.max(24000, audioBps || 128000)
      };
      try {
        const sup = await AudioEncoder.isConfigSupported(cfg);
        if (sup && sup.supported) {
          audioConfig = sup.config || cfg;
        }
      } catch (_) { }

      if (!audioConfig && format === "mp4") {
        // Fallback if AAC-LC encoder isn't supported in WebCodecs on this platform
        return null;
      }
    }

    return { videoConfig, audioConfig };
  }

  /**
   * Video Transcoder Engine Class
   */
  class VideoTranscoderEngine {
    constructor() {
      this.sourceFile = null;
      this.sourceVideo = null;
      this.sourceUrl = null;
      this.metadata = null;
      this.isAborted = false;
      this.lastResult = null;
      this.fileAbortController = null;
    }

    async loadVideo(file) {
      if (!file) throw new Error("No file provided");
      if (!FileVideo) throw new Error("The video converter could not be loaded. Refresh the page and try again.");
      this.reset();
      this.sourceFile = file;
      const controller = new AbortController();
      this.fileAbortController = controller;
      try {
        const meta = await FileVideo.probeFile(file, controller.signal);
        if (controller.signal.aborted) throw new Error("Video loading was canceled.");
        this.sourceUrl = URL.createObjectURL(file);
        const video = document.createElement("video");
        video.preload = "metadata";
        video.playsInline = true;
        video.muted = true;
        video.style.cssText = "position:fixed;top:0;left:0;width:2px;height:2px;opacity:0.001;pointer-events:none;z-index:-1;";
        document.body.appendChild(video);
        this.sourceVideo = video;
        meta.previewAvailable = await new Promise((resolve, reject) => {
          const finish = (value) => {
            clearTimeout(timer);
            video.onloadedmetadata = null;
            video.onerror = null;
            controller.signal.removeEventListener("abort", cancel);
            resolve(value);
          };
          const cancel = () => {
            finish(false);
            reject(new Error("Video loading was canceled."));
          };
          const timer = setTimeout(() => finish(false), 8000);
          video.onloadedmetadata = () => finish(true);
          video.onerror = () => finish(false);
          controller.signal.addEventListener("abort", cancel, { once: true });
          video.src = this.sourceUrl;
        });
        if (controller.signal.aborted) throw new Error("Video loading was canceled.");
        if (!meta.previewAvailable) {
          this._cleanupDecodeVideo(video);
          this.sourceVideo = null;
        }
        meta.aspectRatio = (meta.width / meta.height).toFixed(2);
        meta.aspectRatioText = this.getAspectRatioText(meta.width, meta.height);
        this.metadata = meta;
        return meta;
      } catch (error) {
        if (this.fileAbortController === controller) this.reset();
        throw error;
      } finally {
        if (this.fileAbortController === controller) this.fileAbortController = null;
      }
    }

    getAspectRatioText(w, h) {
      const gcd = (a, b) => (b === 0 ? a : gcd(b, a % b));
      const divisor = gcd(w, h);
      const ratioW = Math.round(w / divisor);
      const ratioH = Math.round(h / divisor);
      if (ratioW === 16 && ratioH === 9) return "16:9 (Widescreen)";
      if (ratioW === 9 && ratioH === 16) return "9:16 (Vertical / Short)";
      if (ratioW === 4 && ratioH === 3) return "4:3 (Standard)";
      if (ratioW === 1 && ratioH === 1) return "1:1 (Square)";
      if (ratioW === 21 && ratioH === 9) return "21:9 (Ultrawide)";
      return `${(w / h).toFixed(2)}:1`;
    }

    async transcode(options = {}, onProgress = () => { }) {
      if (!this.sourceFile || !this.metadata) {
        throw new Error("No source video loaded. Please select a video file first.");
      }
      this.isAborted = false;
      const meta = this.metadata;
      const startTime = Math.max(0, Number(options.startTime) || 0);
      const rawEnd = Number(options.endTime);
      const endTime = rawEnd > 0 ? Math.min(meta.duration, rawEnd) : meta.duration;
      if (startTime >= endTime) throw new Error("The end time must be after the start time.");
      const result = await this._transcodeWithFileFFmpeg(options, meta, startTime, endTime, onProgress);
      this.lastResult = result;
      return result;
    }

    async _transcodeWithFileFFmpeg(options, meta, startTime, endTime, onProgress) {
      const duration = endTime - startTime;
      const format = options.codec === "h264" || options.format === "mp4" ? "mp4" : "webm";
      const settings = {
        ...options,
        format,
        codec: options.codec === "audio-only" ? "audio-only" : format === "mp4" ? "h264" : options.codec || "vp9"
      };
      const dimensions = resolveOutputDimensions(meta, settings);
      const plan = calculateCompressionPlan({
        ...settings,
        ...dimensions,
        fps: settings.fps === "source" ? meta.fps : Number(settings.fps) || 30,
        audioCodec: meta.audioIndex === null ? "mute" : settings.audioCodec,
        sourceBitrateBps: meta.bitrateBps
      }, duration);
      const requestedWidth = dimensions.width;
      const requestedHeight = dimensions.height;
      const controller = new AbortController();
      this.fileAbortController = controller;
      const started = performance.now();
      const targetBytes = settings.qualityMode === "target-size" && Number(settings.targetSizeMB) > 0
        ? Math.floor(Number(settings.targetSizeMB) * 1024 * 1024) : 0;
      let lastProgressAt = 0;
      const report = (event = {}) => {
        const now = performance.now();
        if (event.type === "progress" && now - lastProgressAt < 100) return;
        if (event.type === "progress") lastProgressAt = now;
        const elapsed = (now - started) / 1000;
        const passCount = event.passCount || (targetBytes && !plan.isAudioOnly ? 2 : 1);
        const passIndex = event.passIndex || 0;
        const seconds = Math.max(0, Math.min(duration, (Number(event.time) || 0) / 1000000));
        const fraction = event.type === "progress" ? seconds / duration : 0;
        const progress = Math.min(99, Math.round(((passIndex + fraction) / passCount) * 100));
        onProgress({
          progress,
          currentFrame: Math.round(seconds * plan.fps),
          totalFrames: Math.max(1, Math.ceil(duration * plan.fps)),
          fps: plan.isAudioOnly ? "Audio" : plan.fps,
          speed: passCount > 1 ? `Pass ${passIndex + 1} of ${passCount}` : event.encoder || (format === "webm" ? "WebM" : "FFmpeg"),
          elapsedSeconds: elapsed,
          remainingSeconds: progress > 1 ? Math.max(0, elapsed * (100 / progress - 1)) : 0,
          status: event.type === "fallback" ? "Fast encoder unavailable. Switching to software encoding." :
            event.type === "size-fallback" ? "Size target exceeded. Switching to software encoding." :
            event.type === "ready" ? "Preparing encoder" : "Encoding"
        });
      };
      try {
        report({ type: "ready" });
        let output;
        let job;
        let useFastCodecs = !plan.isAudioOnly && settings.encodingMode !== "quality" &&
          (format === "mp4" || ["vp8", "vp9"].includes(settings.codec));
        // The MP4 muxer starts each track at zero. Preserve delayed tracks with FFmpeg.
        if (format === "mp4" && !plan.muteAudio && meta.audioIndex !== null &&
            Math.abs(meta.videoStartTime - meta.audioStartTime) > 0.05) useFastCodecs = false;
        for (let attempt = 0; attempt < 3; attempt++) {
          if (format === "webm" && settings.codec === "av1") {
            job = await this._transcodeWebCodecsFromFrames("av1", meta, plan, settings, startTime, duration,
              { signal: controller.signal, onProgress: report });
            output = job.bytes;
          } else {
            if (useFastCodecs) {
              try {
                job = await this._transcodeWebCodecsFromFrames(format === "mp4" ? "h264" : settings.codec,
                  meta, plan, settings, startTime, duration,
                  { signal: controller.signal, onProgress: report });
                output = job.bytes;
              } catch (error) {
                if (controller.signal.aborted) throw error;
                useFastCodecs = false;
                report({ type: "fallback" });
              }
            }
            if (!useFastCodecs && format === "webm") {
              job = await FileVideo.runWebmJob(this.sourceFile, meta, plan, settings, startTime, duration,
                { signal: controller.signal, onProgress: report });
              output = job.bytes;
            } else if (!useFastCodecs) {
              job = FileVideo.buildEncodePasses(meta, plan, settings, startTime, duration);
              const response = await FileVideo.runJob(this.sourceFile, {
                type: "encode", extension: job.extension, passes: job.passes
              }, { signal: controller.signal, onProgress: report });
              output = response.bytes;
              job.encoder = "FFmpeg";
            }
          }
          if (!targetBytes || output.byteLength <= targetBytes) break;
          if (attempt === 2 || plan.isAudioOnly) {
            throw new Error("The requested file size could not be reached. Increase the target size or shorten the clip.");
          }
          const ratio = Math.max(0.5, Math.min(0.95, targetBytes / output.byteLength * 0.96));
          plan.videoBitrateBps = Math.max(35000, Math.floor(plan.videoBitrateBps * ratio));
          if (attempt === 1 && useFastCodecs) {
            useFastCodecs = false;
            report({ type: "size-fallback" });
          }
        }
        const mimeType = job.extension === "m4a" ? "audio/mp4" :
          plan.isAudioOnly ? "audio/webm" : `video/${format}`;
        const finalBlob = new Blob([output], { type: mimeType });
        const resultSettings = { ...settings, fps: plan.fps };
        if (!plan.isAudioOnly && (plan.width !== requestedWidth || plan.height !== requestedHeight)) {
          resultSettings.compatibilityNotice = `The size target adjusted the output to ${plan.width}×${plan.height} to preserve detail.`;
        }
        const result = this._buildResultObject({
          finalBlob, meta, options: resultSettings, clipDuration: duration,
          outWidth: plan.isAudioOnly ? 0 : plan.width,
          outHeight: plan.isAudioOnly ? 0 : plan.height,
          actualFormat: format, actualCodec: job.codec, hasAudioOutput: job.withAudio,
          startTime, mimeType
        });
        if (job.extension === "m4a") result.filename = result.filename.replace(/\.mp4$/, ".m4a");
        result.encoder = job.encoder || (format === "webm" ? "Muxen" : "WebCodecs");
        return result;
      } finally {
        if (this.fileAbortController === controller) this.fileAbortController = null;
      }
    }

    async _transcodeWebCodecsFromFrames(codec, meta, plan, options, start, duration, { signal, onProgress }) {
      const isMp4 = codec === "h264";
      const withAudio = !plan.muteAudio && meta.audioIndex !== null && meta.audioIndex !== undefined;
      const configs = await selectWebCodecsConfig({
        format: isMp4 ? "mp4" : "webm", codec, width: plan.width, height: plan.height,
        videoBps: options.qualityMode === "crf" && codec !== "av1"
          ? Math.min(250000000, Math.round(plan.videoBitrateBps * (codec === "h264" ? 1.5 : 2.5)))
          : plan.videoBitrateBps,
        fps: plan.fps,
        bitrateMode: options.qualityMode === "crf" ? "variable" : "constant",
        wantAudio: withAudio, audioBps: plan.audioBitrateBps,
        audioSampleRate: 48000, audioChannels: 2, fast: options.encodingMode === "memory-saver"
      });
      const codecMatches = configs?.videoConfig && (codec === "vp9"
        ? configs.videoConfig.codec.startsWith("vp09") : codec === "vp8"
          ? configs.videoConfig.codec === "vp8" : true);
      if (!codecMatches || (withAudio && !configs.audioConfig)) {
        throw new Error(`This browser cannot encode ${codec.toUpperCase()} with the selected settings.`);
      }
      const muxen = await FileVideo.getMuxen();
      const muxer = isMp4
        ? new FastStartMp4Muxer({ width: plan.width, height: plan.height, fps: plan.fps })
        : new WebmMuxer({ width: plan.width, height: plan.height, videoCodec: codec });
      let canvas;
      let ctx;
      let fatal = null;
      let videoEncoder;
      let audioEncoder;
      let frames = 0;
      const check = async (encoder) => {
        while (encoder.encodeQueueSize > 8) {
          if (signal.aborted) throw new Error("Transcoding aborted by user.");
          if (fatal) throw fatal;
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
        if (signal.aborted) throw new Error("Transcoding aborted by user.");
        if (fatal) throw fatal;
      };
      const progress = (seconds) => onProgress({
        type: "progress", time: seconds * 1000000, passIndex: 0, passCount: 1, encoder: "WebCodecs"
      });
      try {
        videoEncoder = new VideoEncoder({
          output: (chunk, info) => muxer.addVideoChunk(chunk, info),
          error: (error) => { fatal = error; }
        });
        videoEncoder.configure(configs.videoConfig);
        const reader = muxen.frames(this.sourceFile, {
          start, duration, stream: meta.videoIndex, pixelFormat: "rgba", signal,
          ...(options.fps !== "source" ? { fps: plan.fps } : {})
        });
        for await (const frame of reader) {
          await check(videoEncoder);
          const timestamp = Math.max(0, Math.round((frame.time - start) * 1000000));
          const frameDuration = Math.max(1, Math.round((frame.duration || 1 / plan.fps) * 1000000));
          const decoded = new VideoFrame(frame.data, {
            format: "RGBA", codedWidth: frame.width, codedHeight: frame.height, timestamp, duration: frameDuration
          });
          const rotation = ((Number(options.rotation) || 0) % 360 + 360) % 360;
          const needsTransform = frame.width !== plan.width || frame.height !== plan.height ||
            rotation !== 0 || options.flipH || options.flipV;
          let encoded = decoded;
          if (needsTransform) {
            try {
              if (!canvas) {
                canvas = document.createElement("canvas");
                canvas.width = plan.width;
                canvas.height = plan.height;
                ctx = canvas.getContext("2d", { alpha: false });
                if (!ctx) throw new Error("The browser could not create a video canvas.");
                ctx.imageSmoothingQuality = "high";
              }
              drawTransformedFrame(ctx, decoded, frame.width, frame.height, plan.width, plan.height, options);
              encoded = new VideoFrame(canvas, { timestamp, duration: frameDuration });
            } finally { decoded.close(); }
          }
          try { videoEncoder.encode(encoded, { keyFrame: frames % Math.max(1, Math.round(plan.fps * 2)) === 0 }); }
          finally { encoded.close(); }
          frames++;
          progress(Math.min(duration, timestamp / 1000000) * (withAudio ? 0.9 : 1));
        }
        if (!frames) throw new Error("The selected range contains no video frames.");
        await videoEncoder.flush();
        if (fatal) throw fatal;
        if ((isMp4 ? muxer.videoSamples : muxer.videoChunks).length !== frames) {
          throw new Error("The browser encoder dropped video frames.");
        }
        if (withAudio) {
          audioEncoder = new AudioEncoder({
            output: (chunk, info) => muxer.addAudioChunk(chunk, info),
            error: (error) => { fatal = error; }
          });
          audioEncoder.configure(configs.audioConfig);
          const samples = muxen.samples(this.sourceFile, {
            start, duration, stream: meta.audioIndex, sampleRate: 48000, channels: 2,
            format: "f32", signal
          });
          for await (const sample of samples) {
            await check(audioEncoder);
            const gain = Math.max(0, Math.min(2, Number(options.volume ?? 1)));
            const data = gain === 1 ? sample.data : sample.data.map((value) => value * gain);
            const audio = new AudioData({
              format: "f32", sampleRate: sample.sampleRate, numberOfChannels: sample.channels,
              numberOfFrames: sample.samples, data,
              timestamp: Math.max(0, Math.round((sample.time - start) * 1000000))
            });
            try { audioEncoder.encode(audio); } finally { audio.close(); }
            progress(duration * 0.9 + Math.min(duration, Math.max(0, sample.time - start)) * 0.1);
          }
          await audioEncoder.flush();
          if (fatal) throw fatal;
          if (!(isMp4 ? muxer.audioSamples : muxer.audioChunks).length) {
            throw new Error("The audio track could not be encoded.");
          }
        }
        const blob = muxer.finalize();
        return { bytes: new Uint8Array(await blob.arrayBuffer()), extension: isMp4 ? "mp4" : "webm",
          codec, withAudio, encoder: "WebCodecs" };
      } finally {
        if (videoEncoder && videoEncoder.state !== "closed") videoEncoder.close();
        if (audioEncoder && audioEncoder.state !== "closed") audioEncoder.close();
        if (canvas) {
          canvas.width = 0;
          canvas.height = 0;
        }
      }
    }

    _cleanupDecodeVideo(decodeVideo) {
      if (!decodeVideo) return;
      try { decodeVideo.pause(); } catch (_) { }
      try { decodeVideo.src = ""; decodeVideo.load(); } catch (_) { }
      if (decodeVideo.parentNode) {
        decodeVideo.parentNode.removeChild(decodeVideo);
      }
    }

    _buildResultObject({ finalBlob, meta, options, clipDuration, outWidth, outHeight, actualFormat, actualCodec, hasAudioOutput, startTime, mimeType }) {
      const outputUrl = URL.createObjectURL(finalBlob);
      const origSize = meta.duration > 0 ? meta.size * (clipDuration / meta.duration) : meta.size;
      const newSize = finalBlob.size;
      const savedBytes = Math.max(0, origSize - newSize);
      const savedPct = origSize > 0 ? Math.round(((origSize - newSize) / origSize) * 100) : 0;

      const baseName = (meta.name || "video").replace(/\.[^/.]+$/, "");
      let suffix = `_handbrake_${options.resolution || "opt"}`;
      if (options.qualityMode === "target-size" && options.targetSizeMB <= 100) {
        suffix = `_compressed_${Math.round(options.targetSizeMB || 95)}mb`;
      } else if (actualCodec === "audio-only") {
        suffix = "_audio";
      }
      const outName = `${baseName}${suffix}.${actualFormat}`;

      return {
        blob: finalBlob,
        url: outputUrl,
        filename: outName,
        duration: clipDuration,
        startTime,
        width: outWidth,
        height: outHeight,
        resolution: options.resolution || "source",
        fps: Number(options.fps) || 30,
        format: actualFormat,
        codec: actualCodec,
        compatibilityNotice: options.compatibilityNotice || "",
        audioLabel: hasAudioOutput ? (actualFormat === "mp4" ? (mimeType.includes("opus") ? "OPUS" : "AAC") : "OPUS") : "MUTED",
        mimeType,
        stats: {
          originalSize: Math.round(origSize),
          newSize,
          savedBytes,
          savedPercentage: savedPct,
          originalFormatted: formatBytes(Math.round(origSize)),
          newFormatted: formatBytes(newSize),
          savedFormatted: formatBytes(savedBytes),
          bitrateKbps: Math.round((newSize * 8) / clipDuration / 1000)
        }
      };
    }

    abort() {
      this.isAborted = true;
      this.fileAbortController?.abort();
    }

    captureFrame(timeInSeconds, options = {}) {
      if (!this.sourceVideo) return null;
      const v = this.sourceVideo;
      const w = options.width || this.metadata.width;
      const h = options.height || this.metadata.height;

      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const ctx = c.getContext("2d");
      ctx.drawImage(v, 0, 0, w, h);
      return c.toDataURL("image/webp", (options.quality || 85) / 100);
    }

    reset() {
      this.fileAbortController?.abort();
      this.fileAbortController = null;
      if (this.sourceUrl) {
        URL.revokeObjectURL(this.sourceUrl);
        this.sourceUrl = null;
      }
      if (this.sourceVideo) {
        try { this.sourceVideo.pause(); } catch (_) { }
        try { this.sourceVideo.src = ""; } catch (_) { }
        if (this.sourceVideo.parentNode) {
          this.sourceVideo.parentNode.removeChild(this.sourceVideo);
        }
        this.sourceVideo = null;
      }
      this.metadata = null;
      this.sourceFile = null;
      this.lastResult = null;
      this.isAborted = false;
    }
  }

  // --- Transcoder UI Controller ---
  class VideoTranscoderUI {
    constructor() {
      this.engine = new VideoTranscoderEngine();
      this.currentPresetId = "mp4-1080p-hq";
      this.settings = { ...HANDBRAKE_PRESETS[this.currentPresetId] };
      this.sourceFile = null;
      this.queue = [];
      this.isTranscoding = false;
      this.hasManualPresetOrResolution = false;
      this._lastPreviewDrawMs = 0;
      this.lastOutputUrl = null;
      this.lastTrimStart = 0;
      this.lastTrimDuration = 0;
      this.dom = {};
    }

    init(containerElement) {
      this.container = containerElement || document.getElementById("view-video");
      if (!this.container) return;

      this.cacheDom();
      this.renderPresets();
      this.bindEvents();
      this.applyPreset(this.currentPresetId, { isAuto: true });
    }

    cacheDom() {
      const c = this.container;
      this.dom = {
        dropzone: c.querySelector("#hbDropzone"),
        fileInput: c.querySelector("#hbFileInput"),
        btnChooseVideo: c.querySelector("#hbBtnChooseVideo"),
        btnLoadSample: c.querySelector("#hbBtnLoadSample"),
        sourceMetaCard: c.querySelector("#hbSourceMetaCard"),
        sourceName: c.querySelector("#hbSourceName"),
        sourceSize: c.querySelector("#hbSourceSize"),
        sourceDuration: c.querySelector("#hbSourceDuration"),
        sourceResolution: c.querySelector("#hbSourceResolution"),
        sourceBitrate: c.querySelector("#hbSourceBitrate"),
        sourceContainer: c.querySelector("#hbSourceContainer"),

        presetSelect: c.querySelector("#hbPresetSelect"),
        presetDescription: c.querySelector("#hbPresetDescription"),

        tabBtns: c.querySelectorAll(".hb-tab-btn"),
        tabPanels: c.querySelectorAll(".hb-tab-panel"),

        formatSelect: c.querySelector("#hbFormatSelect"),
        codecSelect: c.querySelector("#hbCodecSelect"),
        formatPills: c.querySelectorAll(".hb-format-pill"),
        resolutionSelect: c.querySelector("#hbResolutionSelect"),
        widthInput: c.querySelector("#hbWidthInput"),
        heightInput: c.querySelector("#hbHeightInput"),
        maintainAspect: c.querySelector("#hbMaintainAspect"),
        fitSelect: c.querySelector("#hbFitSelect"),
        rotationSelect: c.querySelector("#hbRotationSelect"),
        flipH: c.querySelector("#hbFlipH"),
        flipV: c.querySelector("#hbFlipV"),

        qualityModeRadios: c.querySelectorAll("input[name='hbQualityMode']"),
        crfWrap: c.querySelector("#hbCrfWrap"),
        crfSlider: c.querySelector("#hbCrfSlider"),
        crfValue: c.querySelector("#hbCrfValue"),
        crfTag: c.querySelector("#hbCrfTag"),
        bitrateWrap: c.querySelector("#hbBitrateWrap"),
        bitrateInput: c.querySelector("#hbBitrateInput"),
        targetSizeWrap: c.querySelector("#hbTargetSizeWrap"),
        targetSizeInput: c.querySelector("#hbTargetSizeInput"),
        quickTargetBtns: c.querySelectorAll(".hb-quick-target-btn"),
        targetQualityNotice: c.querySelector("#hbTargetQualityNotice"),
        fpsSelect: c.querySelector("#hbFpsSelect"),
        fpsSupportHint: c.querySelector("#hbFpsSupportHint"),
        encodingModeSelect: c.querySelector("#hbEncodingModeSelect"),
        encodingModeHint: c.querySelector("#hbEncodingModeHint"),

        audioCodecSelect: c.querySelector("#hbAudioCodecSelect"),
        audioBitrateSelect: c.querySelector("#hbAudioBitrateSelect"),
        volumeSlider: c.querySelector("#hbVolumeSlider"),
        volumeValue: c.querySelector("#hbVolumeValue"),

        trimStartInput: c.querySelector("#hbTrimStartInput"),
        trimEndInput: c.querySelector("#hbTrimEndInput"),
        trimSliderStart: c.querySelector("#hbTrimSliderStart"),
        trimSliderEnd: c.querySelector("#hbTrimSliderEnd"),
        trimDurationNotice: c.querySelector("#hbTrimDurationNotice"),

        btnStartTranscode: c.querySelector("#hbBtnStartTranscode"),
        btnCancelTranscode: c.querySelector("#hbBtnCancelTranscode"),
        btnCaptureFrame: c.querySelector("#hbBtnCaptureFrame"),

        progressOverlay: c.querySelector("#hbProgressOverlay"),
        progressBar: c.querySelector("#hbProgressBar"),
        progressPercent: c.querySelector("#hbProgressPercent"),
        progressStatus: c.querySelector("#hbProgressStatus"),
        progressFps: c.querySelector("#hbProgressFps"),
        progressElapsed: c.querySelector("#hbProgressElapsed"),
        progressEta: c.querySelector("#hbProgressEta"),
        progressCanvas: c.querySelector("#hbProgressCanvas"),

        resultStage: c.querySelector("#hbResultStage"),
        compatibilityNotice: c.querySelector("#hbCompatibilityNotice"),
        transcodeError: c.querySelector("#hbTranscodeError"),
        comparisonTitle: c.querySelector("#hbComparisonTitle"),
        comparisonSubtitle: c.querySelector("#hbComparisonSubtitle"),
        outputPlayerTag: c.querySelector("#hbOutputPlayerTag"),
        sourceVideoPlayer: c.querySelector("#hbSourceVideoPlayer"),
        outputVideoPlayer: c.querySelector("#hbOutputVideoPlayer"),
        syncPlayBtn: c.querySelector("#hbSyncPlayBtn"),
        syncScrubBar: c.querySelector("#hbSyncScrubBar"),
        syncTimeDisplay: c.querySelector("#hbSyncTimeDisplay"),
        viewModeSplitBtn: c.querySelector("#hbViewModeSplitBtn"),
        viewModeSideBtn: c.querySelector("#hbViewModeSideBtn"),
        comparisonWrapper: c.querySelector("#hbComparisonWrapper"),

        statOrigSize: c.querySelector("#hbStatOrigSize"),
        statNewLabel: c.querySelector("#hbStatNewLabel"),
        statNewSize: c.querySelector("#hbStatNewSize"),
        statSavedBadge: c.querySelector("#hbStatSavedBadge"),
        statCodecBadge: c.querySelector("#hbStatCodecBadge"),
        statResolutionBadge: c.querySelector("#hbStatResolutionBadge"),

        btnDownloadWebm: c.querySelector("#hbBtnDownloadWebm"),
        btnDownloadAudio: c.querySelector("#hbBtnDownloadAudio"),
        btnTranscodeAnother: c.querySelector("#hbBtnTranscodeAnother"),

        queueList: c.querySelector("#hbQueueList"),
        queueCountBadge: c.querySelector("#hbQueueCountBadge"),
        btnClearQueue: c.querySelector("#hbBtnClearQueue")
      };
    }

    renderPresets() {
      const select = this.dom.presetSelect;
      if (!select) return;
      select.innerHTML = "";

      HANDBRAKE_PRESET_CATEGORIES.filter((category) => category.id !== "all").forEach((category) => {
        const group = document.createElement("optgroup");
        group.label = category.label;
        Object.values(HANDBRAKE_PRESETS).filter((preset) => preset.category === category.id).forEach((preset) => {
          const option = document.createElement("option");
          option.value = preset.id;
          option.textContent = preset.badge ? `${preset.name} — ${preset.badge}` : preset.name;
          option.title = preset.description;
          group.appendChild(option);
        });
        if (group.children.length) select.appendChild(group);
      });

      select.value = this.currentPresetId;
      const selectedPreset = HANDBRAKE_PRESETS[this.currentPresetId];
      if (this.dom.presetDescription) this.dom.presetDescription.textContent = selectedPreset?.description || "Choose a preset to set its recommended output options.";
    }

    applyPreset(presetId, { isAuto = false } = {}) {
      const preset = HANDBRAKE_PRESETS[presetId];
      if (!preset) return;
      if (!isAuto) {
        this.hasManualPresetOrResolution = true;
      }
      this.currentPresetId = presetId;
      this.settings = { ...preset };

      if (this.dom.presetSelect) this.dom.presetSelect.value = presetId;
      if (this.dom.presetDescription) this.dom.presetDescription.textContent = preset.description;

      if (preset.format) {
        if (this.dom.formatSelect) this.dom.formatSelect.value = preset.format;
        if (this.dom.formatPills) {
          this.dom.formatPills.forEach((p) => {
            p.classList.toggle("active", p.dataset.format === preset.format);
          });
        }
      }
      if (this.dom.codecSelect) this.dom.codecSelect.value = preset.codec;
      if (this.dom.resolutionSelect && preset.resolution !== "none") {
        this.dom.resolutionSelect.value = preset.resolution;
      }
      if (this.dom.fpsSelect && preset.fps > 0) {
        this.dom.fpsSelect.value = String(preset.fps);
      }

      if (preset.resolution !== "custom" && preset.resolution !== "none") {
        const dims = resolveOutputDimensions(this.engine.metadata, {
          resolution: preset.resolution,
          width: preset.width || (this.engine.metadata ? this.engine.metadata.width : 1280),
          height: preset.height || (this.engine.metadata ? this.engine.metadata.height : 720),
          maintainAspect: this.dom.maintainAspect ? this.dom.maintainAspect.checked : true,
          rotation: Number(this.dom.rotationSelect?.value) || 0
        });
        if (this.dom.widthInput) this.dom.widthInput.value = dims.width || preset.width || 1280;
        if (this.dom.heightInput) this.dom.heightInput.value = dims.height || preset.height || 720;
      }

      if (this.dom.qualityModeRadios) {
        this.dom.qualityModeRadios.forEach((r) => {
          r.checked = r.value === preset.qualityMode;
        });
      }
      this.updateQualityModeUI(preset.qualityMode);

      if (this.dom.crfSlider) {
        this.dom.crfSlider.value = preset.crf;
        this.updateCrfDisplay(preset.crf);
      }
      if (this.dom.bitrateInput) {
        this.dom.bitrateInput.value = preset.bitrateKbps;
      }
      if (this.dom.targetSizeInput) {
        this.dom.targetSizeInput.value = preset.targetSizeMB || 24;
      }
      this.updateTargetQualityNotice();
      this.updateTranscodeButtonLabel();
      this.updateEncodingHints();

      if (this.dom.audioCodecSelect) this.dom.audioCodecSelect.value = preset.audioCodec;
      this.syncAudioOptions();
      if (this.dom.audioBitrateSelect && preset.audioBitrateKbps > 0) {
        this.dom.audioBitrateSelect.value = String(preset.audioBitrateKbps);
      }
      if (this.dom.volumeSlider) {
        this.dom.volumeSlider.value = String(Math.round((preset.volume ?? 1.0) * 100));
        if (this.dom.volumeValue) this.dom.volumeValue.textContent = `${Math.round((preset.volume ?? 1.0) * 100)}%`;
      }
    }

    updateTranscodeButtonLabel() {
      const btn = this.dom.btnStartTranscode;
      if (!btn) return;
      const span = btn.querySelector("span");
      if (!span) return;
      const fmt = (this.dom.formatSelect?.value || "webm").toUpperCase();
      const codec = this.dom.codecSelect?.value;
      if (codec === "audio-only") {
        span.textContent = `Extract ${fmt} Audio`;
      } else if (fmt === "MP4") {
        span.textContent = "Start MP4 Compression";
      } else {
        span.textContent = "Start WebM Transcode";
      }
    }

    syncAudioOptions() {
      const select = this.dom.audioCodecSelect;
      if (!select) return;
      const codec = this.dom.formatSelect?.value === "mp4" ? "aac" : "opus";
      for (const option of select.options) {
        option.disabled = option.value !== "mute" && option.value !== codec;
      }
      if (select.value !== "mute") select.value = codec;
    }

    updateQualityModeUI(mode) {
      if (this.dom.crfWrap) this.dom.crfWrap.classList.toggle("hidden", mode !== "crf");
      if (this.dom.bitrateWrap) this.dom.bitrateWrap.classList.toggle("hidden", mode !== "bitrate");
      if (this.dom.targetSizeWrap) this.dom.targetSizeWrap.classList.toggle("hidden", mode !== "target-size");
      if (mode === "target-size") this.updateTargetQualityNotice();
    }

    updateTargetQualityNotice() {
      const d = this.dom;
      if (!d.targetQualityNotice) return;
      const targetMB = Number(d.targetSizeInput?.value) || 95;
      const start = Number(d.trimSliderStart?.value || 0);
      const end = Number(d.trimSliderEnd?.value || this.engine.metadata?.duration || 60);
      const dur = Math.max(1, end - start || this.engine.metadata?.duration || 60);
      const plan = calculateCompressionPlan(
        {
          qualityMode: "target-size",
          targetSizeMB: targetMB,
          width: Number(d.widthInput?.value) || this.engine.metadata?.width || 1920,
          height: Number(d.heightInput?.value) || this.engine.metadata?.height || 1080,
          fps: Number(d.fpsSelect?.value) || 30,
          codec: d.codecSelect?.value || "h264",
          audioCodec: d.audioCodecSelect?.value || "aac",
          audioBitrateKbps: Number(d.audioBitrateSelect?.value) || 128,
          sourceBitrateBps: this.engine.metadata?.bitrateBps || 0,
          adaptiveScale: true
        },
        dur
      );
      const videoMbps = (plan.videoBitrateBps / 1000000).toFixed(2);
      const audioKbps = Math.round(plan.audioBitrateBps / 1000);

      let note = `Ceiling &lt; ${targetMB} MB • Target: ${plan.width}×${plan.height} @ ${plan.fps}fps (~${videoMbps} Mbps video, ${audioKbps} kbps audio).`;
      if (plan.videoBitrateBps >= 2500000) {
        note += " Final quality depends on the source and the amount of motion.";
      } else if (plan.videoBitrateBps >= 1200000) {
        note += " Tight size targets reduce detail; use a larger target or Constant Quality for sharper 4K/8K video.";
      } else {
        note += " Adaptive resolution & framerate scaling active to keep frames sharp inside target size.";
      }
      d.targetQualityNotice.innerHTML = `
        <div style="display: flex; align-items: flex-start; gap: 8px;">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" style="flex-shrink:0; margin-top:2px; color: var(--primary-blue);"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>
          <div><strong>Smart Size Compressor Active:</strong> ${note}</div>
        </div>
      `;
    }

    updateEncodingHints() {
      const d = this.dom;
      if (d.fpsSupportHint) {
        d.fpsSupportHint.textContent = "Match Source preserves the original frame timing. A fixed FPS resamples the video.";
      }
      if (!d.encodingModeHint) return;
      const mode = d.encodingModeSelect?.value || "auto";
      d.encodingModeHint.textContent = mode === "quality"
        ? "Uses software encoding for direct quality control and better compression efficiency."
        : mode === "memory-saver"
          ? "Prioritizes speed using WebCodecs when available."
          : "Tries WebCodecs for faster encoding, with a software fallback. The RF slider estimates bitrate in fast modes.";
    }

    updateCrfDisplay(crf) {
      crf = Number(crf);
      if (this.dom.crfValue) this.dom.crfValue.textContent = crf;
      if (this.dom.crfTag) {
        let tag = "Balanced Web (Default)";
        if (crf <= 18) tag = "Master / Near-Lossless (Heavy)";
        else if (crf <= 22) tag = "High Quality (1080p / 4K recommended)";
        else if (crf <= 26) tag = "High Efficiency Web Video";
        else if (crf <= 30) tag = "Standard Web & Social";
        else tag = "Aggressive Compression (Small Size)";
        this.dom.crfTag.textContent = tag;
      }
    }

    bindEvents() {
      const d = this.dom;

      d.presetSelect?.addEventListener("change", (event) => this.applyPreset(event.target.value));
      d.btnChooseVideo?.addEventListener("click", () => d.fileInput?.click());
      d.fileInput?.addEventListener("change", (e) => {
        if (e.target.files && e.target.files.length > 0) {
          this.handleFileSelected(e.target.files[0]);
        }
      });

      if (d.dropzone) {
        ["dragenter", "dragover"].forEach((evt) => {
          d.dropzone.addEventListener(evt, (e) => {
            e.preventDefault();
            d.dropzone.classList.add("dragover");
          });
        });
        ["dragleave", "drop"].forEach((evt) => {
          d.dropzone.addEventListener(evt, (e) => {
            e.preventDefault();
            d.dropzone.classList.remove("dragover");
          });
        });
        d.dropzone.addEventListener("drop", (e) => {
          if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            this.handleFileSelected(e.dataTransfer.files[0]);
          }
        });
      }

      d.btnLoadSample?.addEventListener("click", async () => {
        try {
          d.btnLoadSample.disabled = true;
          d.btnLoadSample.textContent = "Generating Sample...";
          const sampleFile = await createSyntheticSampleVideo();
          await this.handleFileSelected(sampleFile);
        } catch (err) {
          alert("Failed to create sample video: " + err.message);
        } finally {
          if (d.btnLoadSample) {
            d.btnLoadSample.disabled = false;
            d.btnLoadSample.textContent = "Load Sample Video";
          }
        }
      });

      d.tabBtns.forEach((btn) => {
        btn.addEventListener("click", () => {
          const tab = btn.dataset.tab;
          d.tabBtns.forEach((b) => b.classList.toggle("active", b === btn));
          d.tabPanels.forEach((p) => p.classList.toggle("active", p.id === `hbTabPanel-${tab}`));
        });
      });

      const applyFormatSelection = (fmt) => {
        if (d.formatSelect) d.formatSelect.value = fmt;
        d.formatPills?.forEach((p) => p.classList.toggle("active", p.dataset.format === fmt));
        if (fmt === "mp4") {
          if (d.codecSelect && d.codecSelect.value !== "audio-only") d.codecSelect.value = "h264";
        } else {
          if (d.codecSelect && d.codecSelect.value !== "audio-only") d.codecSelect.value = "vp9";
        }
        this.syncAudioOptions();
        this.updateTranscodeButtonLabel();
        this.updateTargetQualityNotice();
      };

      d.formatPills?.forEach((pill) => {
        pill.addEventListener("click", () => applyFormatSelection(pill.dataset.format));
      });
      d.formatSelect?.addEventListener("change", (e) => applyFormatSelection(e.target.value));
      d.codecSelect?.addEventListener("change", () => {
        const codec = d.codecSelect.value;
        if (codec !== "audio-only") {
          applyFormatSelection(codec === "h264" ? "mp4" : "webm");
          d.codecSelect.value = codec;
        }
        this.updateTranscodeButtonLabel();
        this.updateTargetQualityNotice();
      });

      const syncResolutionInputs = (res) => {
        if (res === "custom" || res === "none") return;
        const dims = resolveOutputDimensions(this.engine.metadata, {
          resolution: res,
          width: Number(d.widthInput?.value) || 1920,
          height: Number(d.heightInput?.value) || 1080,
          maintainAspect: d.maintainAspect ? d.maintainAspect.checked : true,
          rotation: Number(d.rotationSelect?.value) || 0
        });
        if (dims.width > 0 && dims.height > 0) {
          if (d.widthInput) d.widthInput.value = dims.width;
          if (d.heightInput) d.heightInput.value = dims.height;
        }
      };

      d.resolutionSelect?.addEventListener("change", (e) => {
        this.hasManualPresetOrResolution = true;
        syncResolutionInputs(e.target.value);
        this.updateTargetQualityNotice();
        this.updateEncodingHints();
      });

      const onManualDimensionEdit = () => {
        this.hasManualPresetOrResolution = true;
        if (d.resolutionSelect) d.resolutionSelect.value = "custom";
        this.updateTargetQualityNotice();
        this.updateEncodingHints();
      };
      d.widthInput?.addEventListener("input", onManualDimensionEdit);
      d.heightInput?.addEventListener("input", onManualDimensionEdit);

      d.maintainAspect?.addEventListener("change", () => {
        if (d.resolutionSelect?.value) syncResolutionInputs(d.resolutionSelect.value);
        this.updateTargetQualityNotice();
      });
      d.rotationSelect?.addEventListener("change", () => {
        if (d.resolutionSelect?.value) syncResolutionInputs(d.resolutionSelect.value);
        this.updateTargetQualityNotice();
      });
      d.audioCodecSelect?.addEventListener("change", () => this.updateTargetQualityNotice());
      d.audioBitrateSelect?.addEventListener("change", () => this.updateTargetQualityNotice());

      d.quickTargetBtns?.forEach((btn) => {
        btn.addEventListener("click", () => {
          const mb = Number(btn.dataset.targetMb);
          if (d.targetSizeInput) d.targetSizeInput.value = mb;
          d.qualityModeRadios.forEach((r) => {
            r.checked = r.value === "target-size";
          });
          this.updateQualityModeUI("target-size");
          this.updateTargetQualityNotice();
        });
      });

      d.targetSizeInput?.addEventListener("input", () => {
        this.updateTargetQualityNotice();
        this.updateEncodingHints();
      });
      d.bitrateInput?.addEventListener("input", () => this.updateEncodingHints());
      d.fpsSelect?.addEventListener("change", () => {
        this.updateTargetQualityNotice();
        this.updateEncodingHints();
      });
      d.encodingModeSelect?.addEventListener("change", () => this.updateEncodingHints());

      d.qualityModeRadios.forEach((r) => {
        r.addEventListener("change", () => {
          this.updateQualityModeUI(r.value);
          this.updateEncodingHints();
        });
      });

      d.crfSlider?.addEventListener("input", (e) => {
        this.updateCrfDisplay(e.target.value);
        this.updateEncodingHints();
      });
      d.volumeSlider?.addEventListener("input", (e) => {
        if (d.volumeValue) d.volumeValue.textContent = `${e.target.value}%`;
      });

      const applyTrimText = (input, isStart) => {
        if (!input || !this.engine.metadata) return;
        const parts = input.value.trim().split(":");
        const valid = parts.length <= 3 && parts.every((part) => /^\d+(\.\d+)?$/.test(part));
        const seconds = valid ? parts.reduce((total, part) => total * 60 + Number(part), 0) : NaN;
        const start = Number(d.trimSliderStart?.value) || 0;
        const end = Number(d.trimSliderEnd?.value) || this.engine.metadata.duration;
        const value = isStart
          ? Math.max(0, Math.min(Number.isFinite(seconds) ? seconds : start, end - 0.1))
          : Math.min(this.engine.metadata.duration, Math.max(Number.isFinite(seconds) ? seconds : end, start + 0.1));
        const slider = isStart ? d.trimSliderStart : d.trimSliderEnd;
        if (slider) slider.value = String(value);
        input.value = formatTime(Number(slider?.value) || 0);
        if (this.engine.sourceVideo) this.engine.sourceVideo.currentTime = Number(slider?.value) || 0;
        this.updateTrimNotice();
        this.updateTargetQualityNotice();
      };
      d.trimStartInput?.addEventListener("change", () => applyTrimText(d.trimStartInput, true));
      d.trimEndInput?.addEventListener("change", () => applyTrimText(d.trimEndInput, false));

      d.trimSliderStart?.addEventListener("input", (e) => {
        let val = Number(e.target.value);
        const endVal = Number(d.trimSliderEnd?.value || 0);
        if (val > endVal - 0.5) {
          val = Math.max(0, endVal - 0.5);
          e.target.value = val;
        }
        if (d.trimStartInput) d.trimStartInput.value = formatTime(val);
        if (this.engine.sourceVideo) this.engine.sourceVideo.currentTime = val;
        this.updateTrimNotice();
        this.updateTargetQualityNotice();
      });

      d.trimSliderEnd?.addEventListener("input", (e) => {
        let val = Number(e.target.value);
        const startVal = Number(d.trimSliderStart?.value || 0);
        if (val < startVal + 0.5) {
          val = Math.min(this.engine.metadata?.duration || 100, startVal + 0.5);
          e.target.value = val;
        }
        if (d.trimEndInput) d.trimEndInput.value = formatTime(val);
        if (this.engine.sourceVideo) this.engine.sourceVideo.currentTime = val;
        this.updateTrimNotice();
        this.updateTargetQualityNotice();
      });

      d.btnStartTranscode?.addEventListener("click", () => this.startTranscode());
      d.btnCancelTranscode?.addEventListener("click", () => this.engine.abort());

      d.btnCaptureFrame?.addEventListener("click", () => {
        const dataUrl = this.engine.captureFrame();
        if (dataUrl) {
          const a = document.createElement("a");
          a.href = dataUrl;
          a.download = `frame_${Date.now()}.webp`;
          a.click();
        }
      });

      // Synchronized Dual Video Player Controls & Live Sync
      d.syncPlayBtn?.addEventListener("click", () => this.toggleSyncPlay());
      d.syncScrubBar?.addEventListener("input", (e) => this.seekSync(Number(e.target.value)));

      d.outputVideoPlayer?.addEventListener("timeupdate", () => this.updateSyncPlaybackUI());
      d.outputVideoPlayer?.addEventListener("loadedmetadata", () => this.updateSyncPlaybackUI());
      d.outputVideoPlayer?.addEventListener("play", () => this.updateSyncPlayButton());
      d.outputVideoPlayer?.addEventListener("pause", () => this.updateSyncPlayButton());
      d.outputVideoPlayer?.addEventListener("ended", () => {
        if (d.sourceVideoPlayer && !d.sourceVideoPlayer.paused) {
          d.sourceVideoPlayer.pause();
        }
        this.updateSyncPlayButton();
        this.updateSyncPlaybackUI();
      });
      d.outputVideoPlayer?.addEventListener("error", () => {
        const err = d.outputVideoPlayer?.error;
        if (err && d.comparisonSubtitle) {
          d.comparisonSubtitle.textContent = `Playback warning (code ${err.code}): try MP4 (H.264 / AAC) for maximum browser compatibility.`;
        }
      });

      d.sourceVideoPlayer?.addEventListener("play", () => this.updateSyncPlayButton());
      d.sourceVideoPlayer?.addEventListener("pause", () => this.updateSyncPlayButton());
      d.sourceVideoPlayer?.addEventListener("ended", () => this.updateSyncPlayButton());

      d.viewModeSplitBtn?.addEventListener("click", () => {
        d.viewModeSplitBtn.classList.add("active");
        d.viewModeSideBtn?.classList.remove("active");
        d.comparisonWrapper?.classList.remove("side-by-side");
      });
      d.viewModeSideBtn?.addEventListener("click", () => {
        d.viewModeSideBtn.classList.add("active");
        d.viewModeSplitBtn?.classList.remove("active");
        d.comparisonWrapper?.classList.add("side-by-side");
      });

      d.btnTranscodeAnother?.addEventListener("click", () => {
        d.resultStage?.classList.add("hidden");
        window.scrollTo({ top: d.sourceMetaCard ? d.sourceMetaCard.offsetTop - 80 : 0, behavior: "smooth" });
      });

    }

    async handleFileSelected(file) {
      if (!file) return;
      if (!isAcceptedVideo(file)) {
        alert(`"${file.name}" is not a recognized video format. Supported: MP4, WebM, MOV, MKV, AVI, etc.`);
        return;
      }

      this.sourceFile = file;
      const d = this.dom;

      try {
        if (d.btnStartTranscode) d.btnStartTranscode.disabled = true;
        d.resultStage?.classList.add("hidden");
        if (d.dropzone) d.dropzone.classList.add("loading");
        const meta = await this.engine.loadVideo(file);
        if (this.sourceFile !== file) return;

        if (d.sourceMetaCard) d.sourceMetaCard.classList.remove("hidden");
        if (d.sourceName) d.sourceName.textContent = meta.name;
        if (d.sourceSize) d.sourceSize.textContent = formatBytes(meta.size);
        if (d.sourceDuration) d.sourceDuration.textContent = formatTimeShort(meta.duration);
        if (d.sourceResolution) d.sourceResolution.textContent = `${meta.width} × ${meta.height} (${meta.aspectRatioText})`;
        if (d.sourceBitrate) d.sourceBitrate.textContent = `${meta.bitrateKbps.toLocaleString()} kbps`;
        if (d.sourceContainer) d.sourceContainer.textContent = meta.extension.toUpperCase();

        if (d.widthInput) d.widthInput.value = meta.width;
        if (d.heightInput) d.heightInput.value = meta.height;

        if (d.trimSliderStart) {
          d.trimSliderStart.min = 0;
          d.trimSliderStart.max = meta.duration;
          d.trimSliderStart.value = 0;
        }
        if (d.trimSliderEnd) {
          d.trimSliderEnd.min = 0;
          d.trimSliderEnd.max = meta.duration;
          d.trimSliderEnd.value = meta.duration;
        }
        this.updateEncodingHints();
        if (d.trimStartInput) d.trimStartInput.value = "00:00";
        if (d.trimEndInput) d.trimEndInput.value = formatTime(meta.duration);
        this.updateTrimNotice();

        if (d.sourceVideoPlayer && meta.previewAvailable) {
          d.sourceVideoPlayer.src = this.engine.sourceUrl;
          d.sourceVideoPlayer.load();
        } else if (d.sourceVideoPlayer) {
          d.sourceVideoPlayer.removeAttribute("src");
          d.sourceVideoPlayer.load();
        }
        if (d.btnCaptureFrame) d.btnCaptureFrame.disabled = !meta.previewAvailable;

        if (d.btnStartTranscode) d.btnStartTranscode.disabled = false;

        if (!this.hasManualPresetOrResolution) {
          this.applyPreset("mp4-1080p-hq", { isAuto: true });
          if (d.resolutionSelect) d.resolutionSelect.value = "source";
          if (d.widthInput) d.widthInput.value = meta.width;
          if (d.heightInput) d.heightInput.value = meta.height;
          if (d.fpsSelect) d.fpsSelect.value = "source";
        } else {
          const curRes = d.resolutionSelect?.value || "1080p";
          if (curRes !== "custom" && curRes !== "none") {
            const dims = resolveOutputDimensions(meta, {
              resolution: curRes,
              width: Number(d.widthInput?.value) || meta.width,
              height: Number(d.heightInput?.value) || meta.height,
              maintainAspect: d.maintainAspect ? d.maintainAspect.checked : true,
              rotation: Number(d.rotationSelect?.value) || 0
            });
            if (dims.width > 0 && dims.height > 0) {
              if (d.widthInput) d.widthInput.value = dims.width;
              if (d.heightInput) d.heightInput.value = dims.height;
            }
          }
          this.updateTargetQualityNotice();
        }
      } catch (err) {
        if (this.sourceFile === file) alert("Error loading video: " + err.message);
      } finally {
        if (d.dropzone) d.dropzone.classList.remove("loading");
      }
    }

    updateTrimNotice() {
      const d = this.dom;
      if (!d.trimDurationNotice || !this.engine.metadata) return;
      const start = Number(d.trimSliderStart?.value || 0);
      const end = Number(d.trimSliderEnd?.value || this.engine.metadata.duration);
      const diff = Math.max(0, end - start);
      d.trimDurationNotice.textContent = `Clip Duration: ${diff.toFixed(1)}s (from ${formatTime(start)} to ${formatTime(end)})`;
    }

    async startTranscode() {
      if (this.isTranscoding || !this.engine.metadata) return;
      this.isTranscoding = true;
      const d = this.dom;
      if (d.transcodeError) {
        d.transcodeError.textContent = "";
        d.transcodeError.classList.add("hidden");
      }

      const selectedQualityMode = Array.from(d.qualityModeRadios).find((r) => r.checked)?.value || "crf";
      const options = {
        presetId: this.currentPresetId,
        format: d.formatSelect?.value || this.settings.format || "webm",
        codec: d.codecSelect?.value || (d.formatSelect?.value === "mp4" ? "h264" : "vp9"),
        resolution: d.resolutionSelect?.value || "1080p",
        width: Number(d.widthInput?.value) || 1280,
        height: Number(d.heightInput?.value) || 720,
        maintainAspect: d.maintainAspect ? d.maintainAspect.checked : true,
        fit: d.fitSelect?.value || "contain",
        rotation: Number(d.rotationSelect?.value) || 0,
        flipH: d.flipH ? d.flipH.checked : false,
        flipV: d.flipV ? d.flipV.checked : false,
        fps: d.fpsSelect?.value === "source" ? "source" : Number(d.fpsSelect?.value) || 30,
        encodingMode: d.encodingModeSelect?.value || "auto",
        qualityMode: selectedQualityMode,
        crf: Number(d.crfSlider?.value) || 24,
        bitrateKbps: Number(d.bitrateInput?.value) || 2500,
        targetSizeMB: Number(d.targetSizeInput?.value) || 95,
        adaptiveScale: true,
        audioCodec: d.audioCodecSelect?.value || (d.formatSelect?.value === "mp4" ? "aac" : "opus"),
        audioBitrateKbps: Number(d.audioBitrateSelect?.value) || 128,
        volume: Number(d.volumeSlider?.value ?? 100) / 100,
        startTime: Number(d.trimSliderStart?.value) || 0,
        endTime: Number(d.trimSliderEnd?.value) || this.engine.metadata.duration
      };

      if (d.progressBar) d.progressBar.style.width = "0%";
      if (d.progressPercent) d.progressPercent.textContent = "0%";
      if (d.progressStatus) d.progressStatus.textContent = "Initializing encoder...";
      if (d.progressOverlay) d.progressOverlay.classList.remove("hidden");
      if (d.btnStartTranscode) d.btnStartTranscode.disabled = true;

      try {
        const result = await this.engine.transcode(options, (progressInfo) => {
          if (d.progressBar) d.progressBar.style.width = `${progressInfo.progress}%`;
          if (d.progressPercent) d.progressPercent.textContent = `${progressInfo.progress}%`;
          if (d.progressStatus) {
            d.progressStatus.textContent = progressInfo.status?.includes("Switching to software encoding.")
              ? progressInfo.status
              : `Encoding frame ${progressInfo.currentFrame} / ${progressInfo.totalFrames} (${progressInfo.speed})`;
          }
          if (d.progressFps) d.progressFps.textContent = typeof progressInfo.fps === "string" && progressInfo.fps === "Audio" ? "Audio" : `${progressInfo.fps} FPS`;
          if (d.progressElapsed) d.progressElapsed.textContent = `Elapsed: ${formatTimeShort(progressInfo.elapsedSeconds)}`;
          if (d.progressEta) d.progressEta.textContent = `ETA: ${formatTimeShort(progressInfo.remainingSeconds)}`;

          if (d.progressCanvas && progressInfo.previewCanvas) {
            const nowMs = performance.now();
            if (nowMs - this._lastPreviewDrawMs >= 100 || progressInfo.currentFrame <= 2) {
              this._lastPreviewDrawMs = nowMs;
              const sourceWidth = Math.max(1, Number(progressInfo.previewCanvas.width) || 320);
              const sourceHeight = Math.max(1, Number(progressInfo.previewCanvas.height) || 180);
              const previewScale = Math.min(1, 960 / sourceWidth, 540 / sourceHeight);
              const previewWidth = Math.max(1, Math.round(sourceWidth * previewScale));
              const previewHeight = Math.max(1, Math.round(sourceHeight * previewScale));
              if (d.progressCanvas.width !== previewWidth || d.progressCanvas.height !== previewHeight) {
                d.progressCanvas.width = previewWidth;
                d.progressCanvas.height = previewHeight;
              }
              const pCtx = d.progressCanvas.getContext("2d");
              pCtx.drawImage(progressInfo.previewCanvas, 0, 0, previewWidth, previewHeight);
            }
          }
        });

        if (d.progressOverlay) d.progressOverlay.classList.add("hidden");
        this.displayResult(result);
      } catch (err) {
        console.error("TRANSCODE ERROR DETAILS:", err.name, err.message, err.stack);
        if (d.progressOverlay) d.progressOverlay.classList.add("hidden");
        if (!this.engine.isAborted && d.transcodeError) {
          d.transcodeError.textContent = `Conversion could not start: ${err.message}`;
          d.transcodeError.classList.remove("hidden");
        }
      } finally {
        this.isTranscoding = false;
        if (d.btnStartTranscode) d.btnStartTranscode.disabled = false;
      }
    }

    displayResult(result) {
      const d = this.dom;
      if (!result || !d.resultStage) return;

      if (this.lastOutputUrl && this.lastOutputUrl !== result.url) {
        try { URL.revokeObjectURL(this.lastOutputUrl); } catch (_) { }
      }
      this.lastOutputUrl = result.url;
      this.lastTrimStart = result.startTime || 0;
      this.lastTrimDuration = result.duration || 0;

      d.resultStage.classList.remove("hidden");

      const fmtUpper = result.format.toUpperCase();
      const codecUpper = result.codec.toUpperCase();
      if (d.comparisonTitle) {
        d.comparisonTitle.textContent = `Transcoded ${fmtUpper} Comparison Stage`;
      }
      if (d.comparisonSubtitle) {
        d.comparisonSubtitle.textContent = `Inspect the source and ${fmtUpper} output side by side with synchronized playback.` +
          (result.encoder ? ` Processed with ${result.encoder}.` : "");
      }
      if (d.compatibilityNotice) {
        const notices = [result.compatibilityNotice];
        if (!this.engine.metadata?.previewAvailable) notices.push("This browser cannot preview the original format. The converted file is available below.");
        d.compatibilityNotice.textContent = notices.filter(Boolean).join(" ");
        d.compatibilityNotice.classList.toggle("hidden", !d.compatibilityNotice.textContent);
      }
      d.sourceVideoPlayer?.closest(".hb-player-card")?.classList.toggle("hidden", !this.engine.metadata?.previewAvailable);
      d.syncPlayBtn?.closest(".hb-sync-bar")?.classList.toggle("hidden", !this.engine.metadata?.previewAvailable);
      if (result.compatibilityNotice) {
        if (d.resolutionSelect) d.resolutionSelect.value = result.resolution || "custom";
        if (d.widthInput) d.widthInput.value = result.width;
        if (d.heightInput) d.heightInput.value = result.height;
        if (d.fpsSelect) d.fpsSelect.value = String(result.fps || 30);
        this.updateTargetQualityNotice();
        this.updateEncodingHints();
      }
      if (d.outputPlayerTag) {
        d.outputPlayerTag.textContent =
          result.codec === "audio-only"
            ? `EXTRACTED AUDIO (${result.audioLabel})`
            : `TRANSCODED ${fmtUpper} (${codecUpper})`;
      }
      if (d.statNewLabel) {
        d.statNewLabel.textContent = `Transcoded ${fmtUpper}`;
      }

      if (d.sourceVideoPlayer) {
        d.sourceVideoPlayer.pause();
        try { d.sourceVideoPlayer.currentTime = this.lastTrimStart; } catch (_) { }
      }

      if (d.outputVideoPlayer) {
        d.outputVideoPlayer.pause();
        d.outputVideoPlayer.src = result.url;
        d.outputVideoPlayer.load();
      }

      if (d.syncScrubBar) d.syncScrubBar.value = "0";
      if (d.syncTimeDisplay) {
        d.syncTimeDisplay.textContent = `00:00 / ${formatTimeShort(result.duration)}`;
      }
      this.updateSyncPlayButton();

      if (d.statOrigSize) d.statOrigSize.textContent = result.stats.originalFormatted;
      if (d.statNewSize) d.statNewSize.textContent = result.stats.newFormatted;
      if (d.statSavedBadge) {
        const saved = result.stats.savedPercentage;
        d.statSavedBadge.textContent = saved >= 0 ? `-${saved}% Saved` : `+${Math.abs(saved)}%`;
        d.statSavedBadge.className = `badge ${saved >= 0 ? "badge-green" : "badge-orange"}`;
      }
      if (d.statCodecBadge) {
        d.statCodecBadge.textContent = `${codecUpper} / ${result.audioLabel || (result.format === "mp4" ? "AAC" : "OPUS")}`;
      }
      if (d.statResolutionBadge) {
        d.statResolutionBadge.textContent =
          result.width > 0 && result.height > 0 ? `${result.width} × ${result.height}` : "Audio Track";
      }

      if (d.btnDownloadWebm) {
        d.btnDownloadWebm.innerHTML = `
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
          <span>Download Optimized ${fmtUpper}</span>
        `;
        d.btnDownloadWebm.onclick = () => {
          const a = document.createElement("a");
          a.href = result.url;
          a.download = result.filename;
          a.click();
        };
      }

      d.resultStage.scrollIntoView({ behavior: "smooth" });
    }

    updateSyncPlaybackUI() {
      const d = this.dom;
      const v2 = d.outputVideoPlayer;
      if (!v2) return;
      const dur = isFinite(v2.duration) && v2.duration > 0 ? v2.duration : this.lastTrimDuration || 0;
      const cur = Math.min(dur || v2.currentTime, v2.currentTime || 0);
      if (d.syncScrubBar && dur > 0) {
        d.syncScrubBar.value = String(Math.min(100, Math.max(0, (cur / dur) * 100)));
      }
      if (d.syncTimeDisplay) {
        d.syncTimeDisplay.textContent = `${formatTimeShort(cur)} / ${formatTimeShort(dur)}`;
      }
    }

    updateSyncPlayButton() {
      const d = this.dom;
      const v2 = d.outputVideoPlayer;
      const v1 = d.sourceVideoPlayer;
      if (!d.syncPlayBtn || !v2) return;
      const isPlaying = !v2.paused && !v2.ended;
      const sourcePlaying = v1 && !v1.paused && !v1.ended;
      if (isPlaying || sourcePlaying) {
        d.syncPlayBtn.innerHTML = `
          <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><rect x="6" y="4" width="4" height="16"></rect><rect x="14" y="4" width="4" height="16"></rect></svg>
          <span>Pause Both</span>
        `;
      } else {
        d.syncPlayBtn.innerHTML = `
          <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
          <span>Play Both</span>
        `;
      }
    }

    async toggleSyncPlay() {
      const d = this.dom;
      const v1 = d.sourceVideoPlayer;
      const v2 = d.outputVideoPlayer;
      if (!v1 || !v2) return;

      const isPlaying = !v2.paused && !v2.ended;
      if (!isPlaying) {
        const dur2 = isFinite(v2.duration) && v2.duration > 0 ? v2.duration : this.lastTrimDuration || 0;
        if (v2.ended || (dur2 > 0 && v2.currentTime >= dur2 - 0.05)) {
          v2.currentTime = 0;
          v1.currentTime = this.lastTrimStart || 0;
        } else {
          const targetV1 = (this.lastTrimStart || 0) + (v2.currentTime || 0);
          if (isFinite(v1.duration) && v1.duration > 0) {
            v1.currentTime = Math.min(v1.duration, targetV1);
          }
        }
        try {
          await v2.play();
        } catch (_) {
          // If browser autoplay blocks unmuted playback on programmatic click, retry muted
          v2.muted = true;
          await v2.play().catch(() => { });
        }
        v1.play().catch(() => { });
      } else {
        v1.pause();
        v2.pause();
      }
      this.updateSyncPlayButton();
    }

    seekSync(percent) {
      const d = this.dom;
      const v1 = d.sourceVideoPlayer;
      const v2 = d.outputVideoPlayer;
      if (!v1 || !v2) return;

      const dur2 = isFinite(v2.duration) && v2.duration > 0 ? v2.duration : this.lastTrimDuration || 1;
      const targetOut = (percent / 100) * dur2;
      v2.currentTime = targetOut;
      const dur1 = isFinite(v1.duration) && v1.duration > 0 ? v1.duration : dur2;
      v1.currentTime = Math.min(dur1, (this.lastTrimStart || 0) + targetOut);

      if (d.syncTimeDisplay) {
        d.syncTimeDisplay.textContent = `${formatTimeShort(targetOut)} / ${formatTimeShort(dur2)}`;
      }
    }
  }

  let uiInstance = null;
  function initAuto() {
    const el = document.getElementById("view-video") || document.getElementById("hbStandaloneApp");
    if (el) {
      uiInstance = new VideoTranscoderUI();
      uiInstance.init(el);
    }
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", initAuto);
    } else {
      initAuto();
    }
  }

  return {
    HANDBRAKE_PRESETS,
    HANDBRAKE_PRESET_CATEGORIES,
    RESOLUTION_PRESETS,
    resolveOutputDimensions,
    VideoTranscoderEngine,
    VideoTranscoderUI,
    FastStartMp4Muxer,
    WebmMuxer,
    createSyntheticSampleVideo,
    fixWebmDuration,
    calculateCompressionPlan,
    calculateTargetBitrate,
    shouldUseAutoLongVideoMode,
    formatBytes,
    formatTime,
    isAcceptedVideo,
    getInstance: () => uiInstance
  };
});
