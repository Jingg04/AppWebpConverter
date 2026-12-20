/// <reference lib="webworker" />

import { RAW_EXTENSIONS } from "@/data/formats";
import {
  decodeNetPbmPixels,
  decodeTgaPixels,
  extractRawEmbeddedJpeg,
} from "@/lib/image/binary-parsers";
import { extractJpegExif, extractJpegIccProfile, injectMetadataIntoWebP } from "@/lib/image/exif";
import { clamp, getExtension } from "@/lib/utils";
import type { ConverterSettings, OutputFormat } from "@/types";

export interface WorkerConvertRequest {
  id: string;
  file: File;
  settings: ConverterSettings;
  avifSupported: boolean;
}

export interface WorkerConvertResponse {
  id: string;
  ok: boolean;
  fallbackToMain?: boolean;
  error?: string;
  blob?: Blob;
  previewBlob?: Blob | null;
  originalWidth?: number;
  originalHeight?: number;
  outputWidth?: number;
  outputHeight?: number;
  outputFormat?: OutputFormat;
  isCameraPreview?: boolean;
  previewLabel?: string | null;
}

const DOM_ONLY_EXTENSIONS = new Set(["svg", "svgz", "psd", "psb", "heic", "heif", "hif", "tif", "tiff"]);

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

function resolveQuality(settings: ConverterSettings, origW: number, origH: number, targetFormat: OutputFormat): number {
  if (settings.lossless || targetFormat === "png") return 1;
  let q = clamp(Number(settings.quality) || 82, 1, 100);
  if (settings.autoOptimize) {
    const megapixels = (origW * origH) / 1_000_000;
    if (megapixels > 6) q = Math.min(q, 80);
    else if (megapixels > 2) q = Math.min(q, 84);
  }
  return q / 100;
}

self.onmessage = async (event: MessageEvent<WorkerConvertRequest>) => {
  const { id, file, settings, avifSupported } = event.data;
  const ext = getExtension(file.name);

  if (typeof OffscreenCanvas === "undefined" || typeof createImageBitmap !== "function") {
    const res: WorkerConvertResponse = { id, ok: false, fallbackToMain: true };
    self.postMessage(res);
    return;
  }

  if (DOM_ONLY_EXTENSIONS.has(ext)) {
    const res: WorkerConvertResponse = { id, ok: false, fallbackToMain: true };
    self.postMessage(res);
    return;
  }

  try {
    let bitmap: ImageBitmap | null = null;
    let previewBlob: Blob | null = null;
    let rawJpegBytes: Uint8Array | null = null;
    let isCameraPreview = false;
    let previewLabel: string | null = null;

    if (RAW_EXTENSIONS.has(ext)) {
      const buf = await file.arrayBuffer();
      const raw = extractRawEmbeddedJpeg(buf);
      const copy = new Uint8Array(raw.jpegBytes.byteLength);
      copy.set(raw.jpegBytes);
      rawJpegBytes = copy;
      previewBlob = new Blob([copy], { type: "image/jpeg" });
      bitmap = await createImageBitmap(previewBlob);
      isCameraPreview = true;
      previewLabel = "Embedded ISP Camera Preview (Full Resolution)";
    } else if (ext === "tga" || ext === "targa") {
      const { width, height, rgba } = decodeTgaPixels(await file.arrayBuffer());
      const copy = new Uint8ClampedArray(rgba.byteLength);
      copy.set(rgba);
      bitmap = await createImageBitmap(new ImageData(copy, width, height));
      const pCanvas = new OffscreenCanvas(width, height);
      const pCtx = pCanvas.getContext("2d");
      if (pCtx) {
        pCtx.drawImage(bitmap, 0, 0);
        previewBlob = await pCanvas.convertToBlob({ type: "image/png" });
      }
    } else if (ext === "ppm" || ext === "pgm" || ext === "pbm" || ext === "pnm") {
      const { width, height, rgba } = decodeNetPbmPixels(await file.arrayBuffer());
      const copy = new Uint8ClampedArray(rgba.byteLength);
      copy.set(rgba);
      bitmap = await createImageBitmap(new ImageData(copy, width, height));
      const pCanvas = new OffscreenCanvas(width, height);
      const pCtx = pCanvas.getContext("2d");
      if (pCtx) {
        pCtx.drawImage(bitmap, 0, 0);
        previewBlob = await pCanvas.convertToBlob({ type: "image/png" });
      }
    } else {
      bitmap = await createImageBitmap(file, {
        premultiplyAlpha: "premultiply",
        colorSpaceConversion: "default",
      });
    }

    const origW = bitmap.width;
    const origH = bitmap.height;
    const targetDims = computeTargetDimensions(origW, origH, settings);

    let effectiveFormat: OutputFormat = settings.format;
    if (effectiveFormat === "avif" && !avifSupported) {
      effectiveFormat = "webp";
    }

    const canvas = new OffscreenCanvas(targetDims.width, targetDims.height);
    const ctx = canvas.getContext("2d", {
      alpha: effectiveFormat !== "jpeg",
      colorSpace: "srgb",
    });
    if (!ctx) throw new Error("OffscreenCanvas 2D context unavailable.");

    if (effectiveFormat === "jpeg") {
      ctx.fillStyle = "#0B0F19";
      ctx.fillRect(0, 0, targetDims.width, targetDims.height);
    } else {
      ctx.clearRect(0, 0, targetDims.width, targetDims.height);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, targetDims.width, targetDims.height);
    bitmap.close();

    const quality = resolveQuality(settings, origW, origH, effectiveFormat);
    const mime =
      effectiveFormat === "png"
        ? "image/png"
        : effectiveFormat === "jpeg"
        ? "image/jpeg"
        : effectiveFormat === "avif"
        ? "image/avif"
        : "image/webp";

    let blob = await canvas.convertToBlob({
      type: mime,
      quality: effectiveFormat === "png" ? undefined : quality,
    });

    let actualFormat: OutputFormat = effectiveFormat;
    if (blob.type === "image/webp") actualFormat = "webp";
    else if (blob.type === "image/png") actualFormat = "png";
    else if (blob.type === "image/jpeg") actualFormat = "jpeg";
    else if (blob.type === "image/avif") actualFormat = "avif";
    else {
      // Browser silently encoded to PNG when format unsupported — encode WebP
      blob = await canvas.convertToBlob({ type: "image/webp", quality });
      actualFormat = "webp";
    }

    // Preserve EXIF (with optional GPS scrubbing) and ICC profile inside WebP output
    if (actualFormat === "webp" && (settings.preserveExif || settings.preserveIcc)) {
      const sourceBytes =
        rawJpegBytes ||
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
          const outCopy = new Uint8Array(injected.byteLength);
          outCopy.set(injected);
          blob = new Blob([outCopy], { type: "image/webp" });
        }
      }
    }

    const res: WorkerConvertResponse = {
      id,
      ok: true,
      blob,
      previewBlob,
      originalWidth: origW,
      originalHeight: origH,
      outputWidth: targetDims.width,
      outputHeight: targetDims.height,
      outputFormat: actualFormat,
      isCameraPreview,
      previewLabel,
    };
    self.postMessage(res);
  } catch (err) {
    const res: WorkerConvertResponse = {
      id,
      ok: false,
      fallbackToMain: true,
      error: err instanceof Error ? err.message : "Worker conversion failed.",
    };
    self.postMessage(res);
  }
};
