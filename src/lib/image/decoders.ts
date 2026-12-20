import { RAW_EXTENSIONS } from "@/data/formats";
import {
  decodeNetPbmPixels,
  decodeTgaPixels,
  extractRawEmbeddedJpeg,
} from "@/lib/image/binary-parsers";
import { getExtension } from "@/lib/utils";

export interface DecodedImageResult {
  source: CanvasImageSource;
  width: number;
  height: number;
  previewBlob?: Blob | null;
  rawJpegBytes?: Uint8Array | null;
  isCameraPreview?: boolean;
  previewLabel?: string | null;
}

function sanitizeSvgMarkup(raw: string): string {
  return raw
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, "")
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/javascript:/gi, "");
}

async function decodeBrowserImage(fileOrBlob: Blob): Promise<DecodedImageResult> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(fileOrBlob, {
        premultiplyAlpha: "premultiply",
        colorSpaceConversion: "default",
      });
      return { source: bitmap, width: bitmap.width, height: bitmap.height };
    } catch {
      // Fallback to HTMLImageElement below
    }
  }

  const url = URL.createObjectURL(fileOrBlob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Browser failed to decode image."));
      el.src = url;
    });
    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (!width || !height) throw new Error("Decoded image has empty dimensions.");
    return { source: img, width, height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function decodeSvg(file: File): Promise<DecodedImageResult> {
  let rawText = "";
  const ext = getExtension(file.name);
  if (ext === "svgz" && typeof DecompressionStream !== "undefined") {
    const ds = new DecompressionStream("gzip");
    const stream = file.stream().pipeThrough(ds);
    rawText = await new Response(stream).text();
  } else {
    rawText = await file.text();
  }

  const safeText = sanitizeSvgMarkup(rawText);
  const parser = new DOMParser();
  const doc = parser.parseFromString(safeText, "image/svg+xml");
  const svgEl = doc.querySelector("svg");
  if (!svgEl) throw new Error("Invalid SVG markup.");

  svgEl.querySelectorAll("script, foreignObject, iframe").forEach((el) => el.remove());
  svgEl.querySelectorAll("*").forEach((el) => {
    Array.from(el.attributes).forEach((attr) => {
      if (attr.name.toLowerCase().startsWith("on") || attr.value.toLowerCase().includes("javascript:")) {
        el.removeAttribute(attr.name);
      }
    });
  });

  let w = parseFloat(svgEl.getAttribute("width") || "0");
  let h = parseFloat(svgEl.getAttribute("height") || "0");
  if (!w || !h) {
    const vb = svgEl.getAttribute("viewBox");
    if (vb) {
      const parts = vb.split(/[\s,]+/).map(parseFloat);
      if (parts.length >= 4 && parts[2] > 0 && parts[3] > 0) {
        w = parts[2];
        h = parts[3];
      }
    }
  }
  if (!w || !h) {
    w = 1200;
    h = 800;
  }

  const maxDim = Math.max(w, h);
  const scale = maxDim < 1800 ? Math.min(2400 / maxDim, 3) : 1;
  const targetW = Math.round(w * scale);
  const targetH = Math.round(h * scale);

  svgEl.setAttribute("width", String(targetW));
  svgEl.setAttribute("height", String(targetH));

  const serialized = new XMLSerializer().serializeToString(svgEl);
  const svgBlob = new Blob([serialized], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(svgBlob);

  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("SVG rasterization failed."));
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas context unavailable.");
    ctx.drawImage(image, 0, 0, targetW, targetH);
    const previewBlob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png"));
    return { source: canvas, width: targetW, height: targetH, previewBlob };
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function decodePsd(file: File): Promise<DecodedImageResult> {
  const agPsd = await import("ag-psd");
  const buffer = await file.arrayBuffer();
  const psd = agPsd.readPsd(buffer, { skipLayerImageData: true });
  if (!psd?.canvas) throw new Error("PSD/PSB does not contain a merged composite preview.");
  const canvas = psd.canvas as HTMLCanvasElement;
  const previewBlob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png"));
  return { source: canvas, width: canvas.width, height: canvas.height, previewBlob };
}

async function decodeTiff(file: File): Promise<DecodedImageResult> {
  const UTIF = (await import("utif2")).default || (await import("utif2"));
  const buffer = await file.arrayBuffer();
  const ifds = UTIF.decode(buffer);
  if (!ifds.length) throw new Error("TIFF file contains no image frames.");
  UTIF.decodeImage(buffer, ifds[0]);
  const rgba = UTIF.toRGBA8(ifds[0]);
  const width = ifds[0].width;
  const height = ifds[0].height;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable.");
  const clamped = new Uint8ClampedArray(new ArrayBuffer(rgba.byteLength));
  clamped.set(rgba);
  ctx.putImageData(new ImageData(clamped, width, height), 0, 0);
  const previewBlob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png"));
  return { source: canvas, width, height, previewBlob };
}

async function decodeHeic(file: File): Promise<DecodedImageResult> {
  const heic2anyModule = await import("heic2any");
  const heic2any = heic2anyModule.default || (heic2anyModule as unknown as typeof heic2anyModule.default);
  const result = await heic2any({
    blob: file,
    toType: "image/png",
    quality: 0.95,
  });
  const blob = Array.isArray(result) ? result[0] : result;
  const decoded = await decodeBrowserImage(blob);
  return { ...decoded, previewBlob: blob };
}

export async function decodeImageOnMainThread(file: File): Promise<DecodedImageResult> {
  const ext = getExtension(file.name);

  if (RAW_EXTENSIONS.has(ext) || /raw|arw|cr2|cr3|nef|dng|raf|orf|rw2/i.test(file.type)) {
    try {
      const buf = await file.arrayBuffer();
      const raw = extractRawEmbeddedJpeg(buf);
      const blobCopy = new Uint8Array(raw.jpegBytes.byteLength);
      blobCopy.set(raw.jpegBytes);
      const jpegBlob = new Blob([blobCopy], { type: "image/jpeg" });
      const decoded = await decodeBrowserImage(jpegBlob);
      return {
        ...decoded,
        previewBlob: jpegBlob,
        rawJpegBytes: raw.jpegBytes,
        isCameraPreview: true,
        previewLabel: "Embedded ISP Camera Preview (Full Resolution)",
      };
    } catch {
      try {
        return await decodeTiff(file);
      } catch {
        return await decodeBrowserImage(file);
      }
    }
  }

  if (ext === "svg" || ext === "svgz" || /svg/i.test(file.type)) {
    return decodeSvg(file);
  }

  if (ext === "psd" || ext === "psb" || /photoshop/i.test(file.type)) {
    return decodePsd(file);
  }

  if (ext === "tga" || ext === "targa") {
    const { width, height, rgba } = decodeTgaPixels(await file.arrayBuffer());
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas context unavailable.");
    const copy = new Uint8ClampedArray(rgba.byteLength);
    copy.set(rgba);
    ctx.putImageData(new ImageData(copy, width, height), 0, 0);
    const previewBlob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png"));
    return { source: canvas, width, height, previewBlob };
  }

  if (ext === "ppm" || ext === "pgm" || ext === "pbm" || ext === "pnm") {
    const { width, height, rgba } = decodeNetPbmPixels(await file.arrayBuffer());
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas context unavailable.");
    const copy = new Uint8ClampedArray(rgba.byteLength);
    copy.set(rgba);
    ctx.putImageData(new ImageData(copy, width, height), 0, 0);
    const previewBlob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png"));
    return { source: canvas, width, height, previewBlob };
  }

  if (ext === "heic" || ext === "heif" || ext === "hif" || /hei[cf]/i.test(file.type)) {
    try {
      return await decodeHeic(file);
    } catch {
      return decodeBrowserImage(file);
    }
  }

  if (ext === "tif" || ext === "tiff" || /tiff/i.test(file.type)) {
    try {
      return await decodeTiff(file);
    } catch {
      return decodeBrowserImage(file);
    }
  }

  return decodeBrowserImage(file);
}
