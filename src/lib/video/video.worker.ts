/// <reference lib="webworker" />

import { transcodeDemuxedOffline, type CoreTranscodeOutput } from "@/lib/video/video-core";
import type { VideoTranscodeOptions, VideoTranscodeProgress } from "@/types";

export interface VideoWorkerStartRequest {
  type: "start";
  id: string;
  file: File;
  options: VideoTranscodeOptions;
  sourceFps: number;
  sourceBitrateBps: number;
  durationFallback: number;
}

export interface VideoWorkerAbortRequest {
  type: "abort";
  id: string;
}

export type VideoWorkerRequest = VideoWorkerStartRequest | VideoWorkerAbortRequest;

export type VideoWorkerResponse =
  | { type: "progress"; id: string; progress: VideoTranscodeProgress }
  | { type: "done"; id: string; result: CoreTranscodeOutput }
  | { type: "error"; id: string; error: string; fallbackCode?: string };

const abortedIds = new Set<string>();

self.onmessage = async (event: MessageEvent<VideoWorkerRequest>) => {
  const msg = event.data;
  if (msg.type === "abort") {
    abortedIds.add(msg.id);
    return;
  }

  if (msg.type !== "start") return;
  const { id, file, options, sourceFps, sourceBitrateBps, durationFallback } = msg;

  try {
    if (typeof VideoDecoder === "undefined" || typeof VideoEncoder === "undefined") {
      self.postMessage({
        type: "error",
        id,
        error: "WebCodecs unavailable inside Web Worker.",
        fallbackCode: "WEBCODECS_UNAVAILABLE",
      } satisfies VideoWorkerResponse);
      return;
    }

    const result = await transcodeDemuxedOffline({
      file,
      options,
      sourceFps,
      sourceBitrateBps,
      durationFallback,
      inWorker: true,
      onProgress: (progress) => {
        self.postMessage({ type: "progress", id, progress } satisfies VideoWorkerResponse);
      },
      isAborted: () => abortedIds.has(id),
    });

    self.postMessage({ type: "done", id, result } satisfies VideoWorkerResponse);
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    const fallbackCode =
      errMsg.startsWith("DECODER_UNSUPPORTED:")
        ? "DECODER_UNSUPPORTED"
        : errMsg === "DEMUX_UNAVAILABLE" || errMsg === "WEBCODECS_UNAVAILABLE" || errMsg === "ENCODER_UNAVAILABLE"
        ? errMsg
        : undefined;
    self.postMessage({
      type: "error",
      id,
      error: errMsg,
      fallbackCode,
    } satisfies VideoWorkerResponse);
  } finally {
    abortedIds.delete(id);
  }
};
