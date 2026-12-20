import {
  ACCEPTED_EXTENSIONS,
  DESIGN_EXTENSIONS,
  MODERN_EXTENSIONS,
  RAW_EXTENSIONS,
  VIDEO_EXTENSIONS,
} from "@/data/formats";
import type { FormatCategory, OutputFormat } from "@/types";

export const APP_VERSION = "v3.4.0";
export const MAX_IMAGE_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB
export const MAX_VIDEO_SIZE_BYTES = 4 * 1024 * 1024 * 1024; // 4 GB

export function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

export function makeId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `fw_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

export function getExtension(filename = ""): string {
  const clean = filename.split("?")[0].split("#")[0];
  const parts = clean.split(".");
  return parts.length > 1 ? (parts.pop() || "").toLowerCase() : "";
}

export function getBaseName(filename = ""): string {
  const clean = filename.split(/[\\/]/).pop() || "image";
  const lastDot = clean.lastIndexOf(".");
  return lastDot > 0 ? clean.slice(0, lastDot) : clean;
}

export function getFormatCategory(filename = ""): FormatCategory {
  const ext = getExtension(filename);
  if (RAW_EXTENSIONS.has(ext)) return "raw";
  if (DESIGN_EXTENSIONS.has(ext)) return "design";
  if (MODERN_EXTENSIONS.has(ext)) return "modern";
  return "standard";
}

export function isAcceptedImageFile(file: File): boolean {
  const ext = getExtension(file.name);
  return (
    file.type.startsWith("image/") ||
    ACCEPTED_EXTENSIONS.has(ext) ||
    RAW_EXTENSIONS.has(ext) ||
    /raw|photoshop|arw|cr2|cr3|nef|dng|raf|orf|rw2|tiff|heic/i.test(file.type)
  );
}

export function isVideoFile(file: File): boolean {
  const ext = getExtension(file.name);
  return file.type.startsWith("video/") || VIDEO_EXTENSIONS.has(ext);
}

export function formatBytes(bytes: number, decimals = 1): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const k = 1024;
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
  const val = bytes / Math.pow(k, i);
  if (i === 0) return `${Math.round(val)} B`;
  const prec = val >= 100 ? 0 : decimals;
  return `${val.toFixed(prec)} ${units[i]}`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00";
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function formatTimestamp(ts: number): string {
  const date = new Date(ts);
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  const time = date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  if (sameDay) return `Today, ${time}`;
  return `${date.toLocaleDateString([], { month: "short", day: "numeric" })}, ${time}`;
}

export function sanitizeFilename(name: string): string {
  return name
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, "_")
    .replace(/\.+$/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 140) || "image";
}

export function buildOutputFilename(
  originalName: string,
  targetFormat: OutputFormat,
  pattern: string,
  keptOriginal = false
): string {
  const base = sanitizeFilename(getBaseName(originalName));
  const ext = keptOriginal ? getExtension(originalName) || targetFormat : targetFormat === "jpeg" ? "jpg" : targetFormat;
  if (keptOriginal) {
    return `${base}.${ext}`;
  }
  const safePattern = pattern && pattern.includes("{name}") ? pattern : "{name}";
  const rendered = sanitizeFilename(safePattern.replaceAll("{name}", base).replaceAll("{format}", ext));
  return `${rendered}.${ext}`;
}

export function detectAvifEncodeSupport(): boolean {
  if (typeof document === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 2;
    canvas.height = 2;
    const url = canvas.toDataURL("image/avif");
    return url.startsWith("data:image/avif");
  } catch {
    return false;
  }
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function calculateSavedPercent(originalSize: number, outputSize: number): number {
  if (originalSize <= 0 || outputSize >= originalSize) return 0;
  return Number((((originalSize - outputSize) / originalSize) * 100).toFixed(1));
}
