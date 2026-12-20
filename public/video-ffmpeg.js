/* File-based FFmpeg / Muxen adapter for FluxWebP Pro Video Studio.
 * Supports HandBrake-style workloads across 480p -> 8K UHD and Source -> 120 FPS (CFR / VFR).
 * All media stays 100% on-device.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.FluxVideoFFmpeg = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function rate(value) {
    const [n, d = 1] = String(value || "").split("/").map(Number);
    return d && n > 0 ? n / d : 0;
  }

  function readMetadata(probe, file) {
    const streams = Array.isArray(probe?.streams) ? probe.streams : [];
    const video = streams.find((stream) => stream.codec_type === "video" && !stream.disposition?.attached_pic);
    const audio =
      streams.find((stream) => stream.codec_type === "audio" && stream.disposition?.default) ||
      streams.find((stream) => stream.codec_type === "audio");
    if (!video || !video.width || !video.height) {
      throw new Error("No video stream was found in this file.");
    }
    const rotation = Number(
      video.side_data_list?.find((entry) => Number.isFinite(Number(entry.rotation)))?.rotation ??
        video.tags?.rotate ??
        0
    );
    const quarterTurn = Math.abs(Math.round(rotation)) % 180 === 90;
    const sar = rate(String(video.sample_aspect_ratio || "1:1").replace(":", "/")) || 1;
    const displayW = Math.round(video.width * sar);
    const width = quarterTurn ? video.height : displayW;
    const height = quarterTurn ? displayW : video.height;
    const duration = Number(probe.format?.duration) || Number(video.duration) || 0;
    if (!Number.isFinite(duration) || duration <= 0) {
      throw new Error("The video has no usable duration.");
    }
    const bitrateBps = Number(probe.format?.bit_rate) || Math.round((file.size * 8) / duration);
    return {
      name: file.name,
      extension: (file.name.split(".").pop() || "video").toLowerCase(),
      size: file.size,
      duration,
      width,
      height,
      bitrateBps,
      bitrateKbps: Math.round(bitrateBps / 1000),
      fps: rate(video.avg_frame_rate) || rate(video.r_frame_rate) || 30,
      videoIndex: video.index,
      audioIndex: audio ? audio.index : null,
      videoStartTime: Number(video.start_time) || 0,
      audioStartTime: audio ? Number(audio.start_time) || 0 : 0,
      sampleAspectRatio: sar,
      videoCodec: String(video.codec_name || "").toUpperCase(),
    };
  }

  function readMuxenMetadata(probe, file) {
    const streams = (probe.streams || []).map((stream) => ({
      index: stream.index,
      codec_type: stream.type,
      codec_name: stream.codec || "",
      width: stream.width,
      height: stream.height,
      duration: stream.duration,
      start_time: stream.startTime,
      avg_frame_rate: stream.averageFrameRate || stream.frameRate,
      sample_aspect_ratio: stream.sampleAspectRatio,
      side_data_list: [{ rotation: stream.rotation || 0 }],
      disposition: { default: stream.default, attached_pic: stream.attachedPicture },
    }));
    return readMetadata(
      {
        streams,
        format: {
          duration: probe.format?.duration || probe.duration,
          bit_rate: probe.format?.bitRate,
        },
      },
      file
    );
  }

  async function probeFile(file, signal) {
    try {
      const muxen = await getMuxen();
      return readMuxenMetadata(await muxen.probe(file, { signal }), file);
    } catch (error) {
      if (signal?.aborted) throw error;
      const { probe } = await runJob(file, { type: "probe" }, { signal });
      return readMetadata(probe, file);
    }
  }

  function pickH264Level(width, height, fps) {
    const pixels = Math.max(1, width * height);
    const mbPerSec = Math.ceil(width / 16) * Math.ceil(height / 16) * Math.max(1, fps);
    if (pixels > 3840 * 2176 || mbPerSec > 2073600) {
      if (mbPerSec > 8355840) return "6.2"; // Up to 8K 120fps (16,711,680 MB/s)
      if (mbPerSec > 4177920) return "6.1"; // Up to 8K 60fps (8,355,840 MB/s)
      return "6.0"; // Up to 8K 30fps / 4K 120fps (4,177,920 MB/s)
    }
    if (pixels > 1920 * 1088) {
      if (mbPerSec > 983040) return "5.2";
      return "5.1";
    }
    if (pixels > 1280 * 720) {
      if (fps > 60) return "5.1";
      if (fps > 30) return "4.2";
      return "4.0";
    }
    return fps > 60 ? "4.2" : "3.1";
  }

  function mapX264Preset(options) {
    const allowed = ["ultrafast", "superfast", "veryfast", "fast", "medium", "slow"];
    if (options.encoderPreset && allowed.includes(options.encoderPreset)) {
      return options.encoderPreset;
    }
    if (options.encodingMode === "quality") return "medium";
    if (options.encodingMode === "memory-saver") return "ultrafast";
    return "veryfast";
  }

  function mapVp9CpuUsed(options) {
    const map = {
      ultrafast: "7",
      superfast: "6",
      veryfast: "4",
      fast: "3",
      medium: "2",
      slow: "1",
    };
    if (options.encoderPreset && map[options.encoderPreset]) return map[options.encoderPreset];
    if (options.encodingMode === "quality") return "2";
    if (options.encodingMode === "memory-saver") return "6";
    return "4";
  }

  function videoFilters(plan, options, meta) {
    const filters = [];

    // 1. Deinterlace before scaling/rotation (matches HandBrake pipeline order)
    if (options.deinterlace === "yadif") filters.push("yadif=mode=0:parity=-1:deint=1");
    else if (options.deinterlace === "bwdif") filters.push("bwdif=mode=0:parity=-1:deint=1");

    // 2. Denoise
    if (options.denoise === "light") filters.push("hqdn3d=1.5:1.5:6:6");
    else if (options.denoise === "medium") filters.push("hqdn3d=3:2:6:4.5");

    // 3. Rotation & Flip
    const rotation = (((Number(options.rotation) || 0) % 360) + 360) % 360;
    if (rotation === 90) filters.push("transpose=clock");
    else if (rotation === 180) filters.push("hflip", "vflip");
    else if (rotation === 270) filters.push("transpose=cclock");
    if (options.flipH) filters.push("hflip");
    if (options.flipV) filters.push("vflip");

    // 4. Frame rate cadence filter (exact CFR up to 120 FPS)
    const explicitFps = options.fps && options.fps !== "source" && Number(options.fps) > 0;
    if (explicitFps) {
      const targetRate = String(options.fps);
      filters.push(`fps=${targetRate}`);
    }

    // 5. Anamorphic SAR normalization
    if (Math.abs((meta.sampleAspectRatio || 1) - 1) > 0.001) {
      filters.push("scale=w='max(2,trunc(iw*sar/2)*2)':h=ih:flags=lanczos", "setsar=1");
    }

    // 6. Scale & Pad/Crop (supports 480p -> 4K 2160p -> 8K 4320p)
    const cover = options.fit === "cover";
    const aspect = cover ? "increase" : "decrease";
    filters.push(
      `scale=${plan.width}:${plan.height}:force_original_aspect_ratio=${aspect}:force_divisible_by=2:flags=lanczos`
    );
    filters.push(
      cover
        ? `crop=${plan.width}:${plan.height}`
        : `pad=${plan.width}:${plan.height}:(ow-iw)/2:(oh-ih)/2:color=black`
    );
    filters.push("setsar=1", "format=yuv420p");
    return filters.join(",");
  }

  function buildEncodePasses(meta, plan, options, start, duration) {
    const format = options.format === "mp4" ? "mp4" : "webm";
    const codec = plan.isAudioOnly ? "audio-only" : format === "mp4" ? "h264" : options.codec || "vp9";
    const withAudio = !plan.muteAudio && meta.audioIndex !== null && meta.audioIndex !== undefined;
    if (plan.isAudioOnly && !withAudio) {
      throw new Error("This file has no audio to extract, or audio is muted.");
    }
    if (codec === "av1") throw new Error("AV1 requires the WebCodecs hardware/browser encoder.");
    if (!["h264", "vp9", "vp8", "audio-only"].includes(codec)) {
      throw new Error("Unsupported video encoder.");
    }

    const input = ["-hide_banner", "-filter_threads", "1"];
    if (start > 0) input.push("-ss", String(start));
    input.push("-i", "@INPUT", "-t", String(duration));

    const video = [];
    if (!plan.isAudioOnly) {
      video.push("-map", `0:${meta.videoIndex}`, "-vf", videoFilters(plan, options, meta), "-pix_fmt", "yuv420p");

      const explicitFps = options.fps && options.fps !== "source" && Number(options.fps) > 0;
      if (options.fpsMode === "cfr" && explicitFps) {
        video.push("-fps_mode", "cfr", "-r", String(options.fps));
      } else if (!explicitFps) {
        video.push("-fps_mode", "passthrough");
      } else {
        video.push("-fps_mode", "vfr");
      }

      if (codec === "h264") {
        const preset = mapX264Preset(options);
        const level = options.level || pickH264Level(plan.width, plan.height, plan.fps);
        video.push(
          "-c:v",
          "libx264",
          "-profile:v",
          "high",
          "-level:v",
          String(level),
          "-preset",
          preset,
          "-threads",
          "1"
        );
      } else {
        const effort = mapVp9CpuUsed(options);
        const tiles = plan.width >= 3840 ? "3" : plan.width >= 1920 ? "2" : "1";
        video.push(
          "-c:v",
          codec === "vp8" ? "libvpx" : "libvpx-vp9",
          "-deadline",
          "good",
          "-cpu-used",
          effort,
          "-row-mt",
          "1",
          "-tile-columns",
          tiles,
          "-threads",
          "1"
        );
        if (codec === "vp9") {
          video.push("-auto-alt-ref", "1", "-lag-in-frames", plan.width >= 3840 ? "16" : "25");
        }
      }
    }

    const audio = [];
    if (withAudio) {
      const channels = options.audioChannels === "mono" ? "1" : "2";
      audio.push(
        "-map",
        `0:${meta.audioIndex}`,
        "-c:a",
        format === "mp4" ? "aac" : "libopus",
        "-b:a",
        String(Math.max(16000, plan.audioBitrateBps)),
        "-ac",
        channels,
        "-ar",
        "48000"
      );
      const volume = Number(options.volume ?? 1);
      if (volume !== 1) audio.push("-af", `volume=${Math.max(0, Math.min(2, volume))}`);
    } else {
      audio.push("-an");
    }

    const finish = ["-sn", "-dn", "-map_chapters", "-1", "-avoid_negative_ts", "make_zero"];
    if (format === "mp4") finish.push("-movflags", "+faststart");
    const extension = plan.isAudioOnly && format === "mp4" ? "m4a" : format;

    if (!plan.isAudioOnly && options.qualityMode === "target-size") {
      const bitrate = ["-b:v", String(Math.max(35000, plan.videoBitrateBps))];
      const pass1 = [
        ...input,
        ...video,
        ...bitrate,
        "-pass",
        "1",
        "-passlogfile",
        "/video-pass",
        "-an",
        "-sn",
        "-dn",
        "-f",
        "null",
        "/dev/null",
      ];
      const pass2 = [
        ...input,
        ...video,
        ...bitrate,
        "-pass",
        "2",
        "-passlogfile",
        "/video-pass",
        ...audio,
        ...finish,
        "@OUTPUT",
      ];
      return { extension, codec, withAudio, passes: [pass1, pass2] };
    }

    if (!plan.isAudioOnly) {
      if (options.qualityMode === "bitrate") {
        video.push("-b:v", String(plan.videoBitrateBps));
      } else {
        const crf = Math.max(0, Math.min(63, Number(options.crf) || 22));
        video.push("-crf", String(crf));
        if (codec === "vp9") video.push("-b:v", "0");
        if (codec === "vp8") video.push("-b:v", String(plan.videoBitrateBps));
      }
    }

    return { extension, codec, withAudio, passes: [[...input, ...video, ...audio, ...finish, "@OUTPUT"]] };
  }

  function runJob(file, job, { signal, onProgress = () => {} } = {}) {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(new Error("Transcoding aborted by user."));
      let worker;
      try {
        worker = new Worker(new URL("/video-ffmpeg-worker.js", location.href));
      } catch (error) {
        reject(error);
        return;
      }
      const cleanup = () => {
        worker.terminate();
        signal?.removeEventListener("abort", abort);
      };
      const abort = () => {
        cleanup();
        reject(new Error("Transcoding aborted by user."));
      };
      signal?.addEventListener("abort", abort, { once: true });
      worker.onmessage = ({ data }) => {
        if (data.type === "progress" || data.type === "pass" || data.type === "ready") {
          onProgress(data);
        } else if (data.type === "error") {
          cleanup();
          const error = new Error(data.message);
          error.details = data.details;
          reject(error);
        } else {
          cleanup();
          resolve(data);
        }
      };
      worker.onerror = (event) => {
        cleanup();
        reject(new Error(event.message || "The video worker could not be started."));
      };
      worker.postMessage({ ...job, file });
    });
  }

  let muxenPromise;
  function getMuxen() {
    if (!muxenPromise) {
      muxenPromise = import("/vendor/muxen/dist/index.js")
        .then((muxen) => {
          muxen.configure({ threads: false, maxWorkers: 1 });
          return muxen;
        })
        .catch((error) => {
          muxenPromise = null;
          throw error;
        });
    }
    return muxenPromise;
  }

  async function runWebmJob(file, meta, plan, options, start, duration, { signal, onProgress = () => {} } = {}) {
    const muxen = await getMuxen();
    if (signal?.aborted) throw new Error("Transcoding aborted by user.");
    const withAudio = !plan.muteAudio && meta.audioIndex !== null && meta.audioIndex !== undefined;
    if (plan.isAudioOnly && !withAudio) {
      throw new Error("This file has no audio to extract, or audio is muted.");
    }
    const transforms = [];
    if (options.deinterlace === "yadif") transforms.push("yadif=mode=0:parity=-1:deint=1");
    else if (options.deinterlace === "bwdif") transforms.push("bwdif=mode=0:parity=-1:deint=1");
    if (options.denoise === "light") transforms.push("hqdn3d=1.5:1.5:6:6");
    else if (options.denoise === "medium") transforms.push("hqdn3d=3:2:6:4.5");
    const rotation = (((Number(options.rotation) || 0) % 360) + 360) % 360;
    if (rotation === 90) transforms.push("transpose=clock");
    else if (rotation === 180) transforms.push("hflip", "vflip");
    else if (rotation === 270) transforms.push("transpose=cclock");
    if (options.flipH) transforms.push("hflip");
    if (options.flipV) transforms.push("vflip");

    const presetMap = {
      ultrafast: "fastest",
      superfast: "fastest",
      veryfast: "balanced",
      fast: "balanced",
      medium: "quality",
      slow: "quality",
    };

    const video = plan.isAudioOnly
      ? false
      : {
          codec: options.codec || "vp9",
          stream: meta.videoIndex,
          width: plan.width,
          height: plan.height,
          fit: options.fit === "cover" ? "cover" : "contain",
          preset: presetMap[options.encoderPreset] || "balanced",
          ...(transforms.length ? { filter: transforms.join(",") } : {}),
          ...(options.fps !== "source" ? { fps: plan.fps } : {}),
          ...(options.qualityMode === "target-size" || options.qualityMode === "bitrate"
            ? { bitrate: plan.videoBitrateBps }
            : { crf: Number(options.crf) || 24 }),
        };
    const audio = withAudio
      ? {
          codec: "opus",
          stream: meta.audioIndex,
          bitrate: Math.max(16000, plan.audioBitrateBps),
          volume: Number(options.volume ?? 1),
        }
      : false;
    const result = await muxen.transcode(file, {
      format: "webm",
      video,
      audio,
      start,
      duration,
      signal,
      onProgress: (progress) =>
        onProgress({
          type: "progress",
          time: progress.time * 1000000,
          passIndex: 0,
          passCount: 1,
        }),
    });
    if (!result.data?.byteLength) throw new Error("The WebM encoder produced an empty file.");
    return {
      bytes: result.data,
      extension: "webm",
      codec: plan.isAudioOnly ? "audio-only" : video.codec,
      withAudio,
    };
  }

  return {
    readMetadata,
    readMuxenMetadata,
    probeFile,
    pickH264Level,
    videoFilters,
    buildEncodePasses,
    runJob,
    runWebmJob,
    getMuxen,
  };
});
