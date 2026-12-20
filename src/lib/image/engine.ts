import { decodeImageOnMainThread } from "@/lib/image/decoders";
import { extractJpegExif, extractJpegIccProfile, injectMetadataIntoWebP } from "@/lib/image/exif";
import type { WorkerConvertRequest, WorkerConvertResponse } from "@/lib/image/image.worker";
import { calculateSavedPercent, clamp, getExtension } from "@/lib/utils";
import type { ConverterSettings, OutputFormat } from "@/types";

export interface ConversionOutcome {
  blob: Blob;
  previewBlob: Blob | null;
  originalWidth: number;
  originalHeight: number;
  outputWidth: number;
  outputHeight: number;
  outputFormat: OutputFormat;
  outputSize: number;
  savedBytes: number;
  savedPercent: number;
  keptOriginal: boolean;
  isCameraPreview: boolean;
  previewLabel: string | null;
  usedWorker: boolean;
}

function computeTargetDimensions(
  origW: number,
  origH: number,
  settings: ConverterSettings
): { width: number; height: number } {
  const maxW = Math.max(0, Number(settings.maxWidth) || 0);
  const maxH = Math.max(0, Number(settings.maxHeight) || 0);
  if (maxW === 0 && maxH === 0) return { width: origW, height: origH };

  if (settings.maintainAspect) {
    const ratioW = maxW > 0 ? maxW / origW : 1;
    const ratioH = maxH > 0 ? maxH / origH : 1;
    const scale = Math.min(maxW > 0 ? ratioW : ratioH, maxH > 0 ? ratioH : ratioW, 1);
    return {
      width: Math.max(1, Math.round(origW * scale)),
      height: Math.max(1, Math.round(origH * scale)),
    };
  }

  return {
    width: maxW > 0 ? Math.min(origW, maxW) : origW,
    height: maxH > 0 ? Math.min(origH, maxH) : origH,
  };
}

function resolveQuality(settings: ConverterSettings, origW: number, origH: number, format: OutputFormat): number {
  if (settings.lossless || format === "png") return 1;
  let q = clamp(Number(settings.quality) || 82, 1, 100);
  if (settings.autoOptimize) {
    const mp = (origW * origH) / 1_000_000;
    if (mp > 6) q = Math.min(q, 80);
    else if (mp > 2) q = Math.min(q, 84);
  }
  return q / 100;
}

async function runOnMainThread(
  file: File,
  settings: ConverterSettings,
  avifSupported: boolean
): Promise<Omit<ConversionOutcome, "savedBytes" | "savedPercent" | "keptOriginal" | "outputSize" | "usedWorker">> {
  const decoded = await decodeImageOnMainThread(file);
  const targetDims = computeTargetDimensions(decoded.width, decoded.height, settings);

  let effectiveFormat: OutputFormat = settings.format;
  if (effectiveFormat === "avif" && !avifSupported) {
    effectiveFormat = "webp";
  }

  const canvas = document.createElement("canvas");
  canvas.width = targetDims.width;
  canvas.height = targetDims.height;
  const ctx = canvas.getContext("2d", {
    alpha: effectiveFormat !== "jpeg",
    colorSpace: "srgb",
  });
  if (!ctx) throw new Error("Canvas 2D context unavailable.");

  if (effectiveFormat === "jpeg") {
    ctx.fillStyle = "#0B0F19";
    ctx.fillRect(0, 0, targetDims.width, targetDims.height);
  } else {
    ctx.clearRect(0, 0, targetDims.width, targetDims.height);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(decoded.source, 0, 0, targetDims.width, targetDims.height);

  if ("close" in decoded.source && typeof decoded.source.close === "function") {
    decoded.source.close();
  }

  const quality = resolveQuality(settings, decoded.width, decoded.height, effectiveFormat);
  const mime =
    effectiveFormat === "png"
      ? "image/png"
      : effectiveFormat === "jpeg"
      ? "image/jpeg"
      : effectiveFormat === "avif"
      ? "image/avif"
      : "image/webp";

  let blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Canvas encoding failed."))),
      mime,
      effectiveFormat === "png" ? undefined : quality
    );
  });

  let actualFormat: OutputFormat = effectiveFormat;
  if (blob.type === "image/webp") actualFormat = "webp";
  else if (blob.type === "image/png") actualFormat = "png";
  else if (blob.type === "image/jpeg") actualFormat = "jpeg";
  else if (blob.type === "image/avif") actualFormat = "avif";
  else {
    blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("WebP fallback encoding failed."))),
        "image/webp",
        quality
      );
    });
    actualFormat = "webp";
  }

  canvas.width = 0;
  canvas.height = 0;

  if (actualFormat === "webp" && (settings.preserveExif || settings.preserveIcc)) {
    const ext = getExtension(file.name);
    const sourceBytes =
      decoded.rawJpegBytes ||
      (ext === "jpg" || ext === "jpeg" || file.type.includes("jpeg")
        ? new Uint8Array(await file.arrayBuffer())
        : null);
    if (sourceBytes) {
      const exifBytes = settings.preserveExif ? extractJpegExif(sourceBytes, settings.stripGps) : null;
      const iccBytes = settings.preserveIcc ? extractJpegIccProfile(sourceBytes) : null;
      if (exifBytes || iccBytes) {
        const webpBytes = new Uint8Array(await blob.arrayBuffer());
        const injected = injectMetadataIntoWebP(webpBytes, {
          exifBytes,
          iccBytes,
          width: targetDims.width,
          height: targetDims.height,
        });
        const copy = new Uint8Array(injected.byteLength);
        copy.set(injected);
        blob = new Blob([copy], { type: "image/webp" });
      }
    }
  }

  return {
    blob,
    previewBlob: decoded.previewBlob || null,
    originalWidth: decoded.width,
    originalHeight: decoded.height,
    outputWidth: targetDims.width,
    outputHeight: targetDims.height,
    outputFormat: actualFormat,
    isCameraPreview: Boolean(decoded.isCameraPreview),
    previewLabel: decoded.previewLabel || null,
  };
}

function finalizeOutcome(
  file: File,
  settings: ConverterSettings,
  raw: Omit<ConversionOutcome, "savedBytes" | "savedPercent" | "keptOriginal" | "outputSize" | "usedWorker">,
  usedWorker: boolean
): ConversionOutcome {
  const isLarger = raw.blob.size >= file.size;
  if (settings.keepOriginalIfLarger && isLarger) {
    return {
      ...raw,
      blob: file,
      outputSize: file.size,
      savedBytes: 0,
      savedPercent: 0,
      keptOriginal: true,
      outputWidth: raw.originalWidth,
      outputHeight: raw.originalHeight,
      usedWorker,
    };
  }
  const savedBytes = isLarger ? 0 : Math.max(0, file.size - raw.blob.size);
  const savedPercent = isLarger ? 0 : calculateSavedPercent(file.size, raw.blob.size);
  return {
    ...raw,
    outputSize: raw.blob.size,
    savedBytes,
    savedPercent,
    keptOriginal: false,
    usedWorker,
  };
}

export class ImageWorkerRunner {
  private worker: Worker | null = null;
  private pending = new Map<string, (res: WorkerConvertResponse) => void>();

  private ensureWorker(): Worker | null {
    if (typeof window === "undefined" || typeof Worker === "undefined") return null;
    if (this.worker) return this.worker;
    try {
      this.worker = new Worker(new URL("./image.worker.ts", import.meta.url), { type: "module" });
      this.worker.onmessage = (event: MessageEvent<WorkerConvertResponse>) => {
        const resolver = this.pending.get(event.data.id);
        if (resolver) {
          this.pending.delete(event.data.id);
          resolver(event.data);
        }
      };
      this.worker.onerror = () => {
        for (const [id, resolver] of this.pending.entries()) {
          resolver({ id, ok: false, fallbackToMain: true });
        }
        this.pending.clear();
        this.terminate();
      };
      return this.worker;
    } catch {
      return null;
    }
  }

  async convert(
    id: string,
    file: File,
    settings: ConverterSettings,
    avifSupported: boolean
  ): Promise<ConversionOutcome> {
    const worker = this.ensureWorker();
    if (worker) {
      const response = await new Promise<WorkerConvertResponse>((resolve) => {
        this.pending.set(id, resolve);
        const req: WorkerConvertRequest = { id, file, settings, avifSupported };
        worker.postMessage(req);
      });
      if (response.ok && response.blob) {
        return finalizeOutcome(
          file,
          settings,
          {
            blob: response.blob,
            previewBlob: response.previewBlob || null,
            originalWidth: response.originalWidth || 0,
            originalHeight: response.originalHeight || 0,
            outputWidth: response.outputWidth || 0,
            outputHeight: response.outputHeight || 0,
            outputFormat: response.outputFormat || settings.format,
            isCameraPreview: Boolean(response.isCameraPreview),
            previewLabel: response.previewLabel || null,
          },
          true
        );
      }
      if (!response.fallbackToMain && response.error) {
        throw new Error(response.error);
      }
    }

    const fallback = await runOnMainThread(file, settings, avifSupported);
    return finalizeOutcome(file, settings, fallback, false);
  }

  terminate(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
  }
}
