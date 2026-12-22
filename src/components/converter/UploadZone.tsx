"use client";

import { Film, FolderUp, Image as ImageIcon, ImagePlus, ShieldCheck, Sparkles, UploadCloud } from "lucide-react";
import Link from "next/link";
import React, { useEffect, useRef, useState } from "react";
import { useFlux } from "@/components/FluxProvider";

export function UploadZone() {
  const { addFiles, loadSamplePhoto, notify, items } = useFlux();
  const [isDragging, setIsDragging] = useState(false);
  const [loadingSample, setLoadingSample] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef(0);

  // Global Ctrl+V / Cmd+V clipboard image paste on Converter workspace
  useEffect(() => {
    const handlePaste = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;

      const clipItems = event.clipboardData?.items;
      if (!clipItems) return;
      const files: File[] = [];
      for (const item of Array.from(clipItems)) {
        if (item.kind === "file" && item.type.startsWith("image/")) {
          const blob = item.getAsFile();
          if (blob) {
            const ext = blob.type.split("/")[1]?.replace("jpeg", "jpg") || "png";
            const named =
              blob.name && blob.name !== "image.png"
                ? blob
                : new File([blob], `clipboard-${Date.now()}.${ext}`, {
                    type: blob.type,
                    lastModified: Date.now(),
                  });
            files.push(named);
          }
        }
      }
      if (files.length > 0) {
        event.preventDefault();
        addFiles(files);
      } else if (event.clipboardData?.files?.length) {
        notify("Clipboard contains no image data.", "warning");
      }
    };

    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [addFiles, notify]);

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDragging(true);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDragging(false);
    if (e.dataTransfer.files?.length) {
      addFiles(e.dataTransfer.files);
    }
  };

  const handleLoadSample = async () => {
    setLoadingSample(true);
    try {
      await loadSamplePhoto();
    } finally {
      setLoadingSample(false);
    }
  };

  const compact = items.length > 0;

  return (
    <section aria-label="Image upload" className="space-y-4">
      {/* Everyday Mode Switcher (Photos vs Videos) */}
      <div className="flex items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Choose converter mode"
          className="inline-flex rounded-2xl border border-border-subtle bg-surface-2 p-1"
        >
          <span
            role="tab"
            aria-selected="true"
            className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-surface px-4 py-1.5 text-sm font-semibold text-text-primary shadow-sm"
          >
            <ImageIcon className="h-4 w-4 text-cyan-accent" aria-hidden="true" />
            Photos
          </span>
          <Link
            href="/video"
            role="tab"
            aria-selected="false"
            className="inline-flex min-h-10 items-center gap-2 rounded-xl px-4 py-1.5 text-sm font-medium text-text-secondary transition hover:text-text-primary"
          >
            <Film className="h-4 w-4" aria-hidden="true" />
            Videos
          </Link>
        </div>

        <span className="emerald-badge hidden items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium sm:inline-flex">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          100% On-Device
        </span>
      </div>

      {/* Main Drop / Tap Hero Card */}
      <div
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`surface-card group relative overflow-hidden rounded-3xl border border-dashed px-5 text-center transition-all ${
          compact ? "py-6 sm:py-7" : "py-8 sm:py-12"
        } ${
          isDragging
            ? "dropzone-active border-cyan-accent bg-surface-2"
            : "border-border-hover hover:border-cyan-accent/60"
        }`}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/2 h-52 w-80 -translate-x-1/2 rounded-full bg-emerald-accent/10 blur-3xl"
        />

        {/* Hidden inputs */}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/*,.arw,.cr2,.cr3,.nef,.dng,.raf,.orf,.rw2,.pef,.3fr,.fff,.srf,.sr2,.nrw,.srw,.psd,.psb,.tif,.tiff,.tga,.ppm,.pgm,.svg,.svgz,.heic,.heif,.hif,.webp,.png,.jpg,.jpeg,.avif,.gif,.bmp"
          className="sr-only"
          onChange={(e) => {
            if (e.target.files?.length) addFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <input
          ref={folderInputRef}
          type="file"
          multiple
          className="sr-only"
          {...({ webkitdirectory: "", directory: "" } as React.InputHTMLAttributes<HTMLInputElement>)}
          onChange={(e) => {
            if (e.target.files?.length) addFiles(e.target.files);
            e.target.value = "";
          }}
        />

        <div className="relative mx-auto flex max-w-xl flex-col items-center">
          <div
            className={`mb-3.5 flex items-center justify-center rounded-2xl border border-emerald-accent/30 bg-gradient-to-br from-emerald-accent/18 via-cyan-accent/15 to-indigo-accent/18 text-cyan-accent transition ${
              compact ? "h-12 w-12" : "h-14 w-14 sm:h-16 sm:w-16"
            } ${isDragging ? "scale-110" : "group-hover:scale-105"}`}
          >
            <UploadCloud className={compact ? "h-6 w-6" : "h-7 w-7 sm:h-8 sm:w-8"} aria-hidden="true" />
          </div>

          <h1 className={`font-bold tracking-tight text-text-primary ${compact ? "text-lg sm:text-xl" : "text-2xl sm:text-3xl"}`}>
            {compact ? "Add more photos" : "Convert & shrink photos"}
          </h1>
          <p className="mt-1.5 max-w-md text-xs text-text-secondary sm:text-sm">
            Tap to pick photos from your phone or drop files here. Up to 50 MB each — stays private on your device.
          </p>

          {/* Thumb-Friendly Primary Actions */}
          <div className="mt-5 flex w-full max-w-sm flex-col gap-2.5 sm:mt-6 sm:w-auto sm:max-w-none sm:flex-row sm:justify-center">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="btn-gradient inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl px-6 py-3 text-sm font-semibold sm:min-h-11"
            >
              <ImagePlus className="h-4.5 w-4.5" aria-hidden="true" />
              Choose Photos
            </button>
            <button
              type="button"
              onClick={() => folderInputRef.current?.click()}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-border-hover bg-surface-2 px-5 py-3 text-sm font-medium text-text-primary transition hover:bg-surface-hover sm:min-h-11"
            >
              <FolderUp className="h-4.5 w-4.5 text-cyan-accent" aria-hidden="true" />
              Pick Folder
            </button>
          </div>

          {/* Quiet secondary helpers */}
          <div className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-xs text-text-muted">
            <button
              type="button"
              disabled={loadingSample}
              onClick={handleLoadSample}
              className="inline-flex min-h-9 items-center gap-1.5 font-medium text-cyan-accent transition hover:underline disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {loadingSample ? "Creating sample…" : "Try sample photo"}
            </button>
            <span aria-hidden="true" className="hidden sm:inline">•</span>
            <span className="hidden sm:inline">
              <kbd className="rounded border border-border-hover bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] text-text-secondary">
                Ctrl+V
              </kbd>{" "}
              paste
            </span>
            <span aria-hidden="true">•</span>
            <Link href="/formats" className="inline-flex min-h-9 items-center text-text-secondary hover:text-cyan-accent hover:underline">
              32 formats supported
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
