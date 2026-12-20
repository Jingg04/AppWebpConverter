"use client";

import { FolderUp, ImagePlus, Sparkles, UploadCloud } from "lucide-react";
import Link from "next/link";
import React, { useEffect, useRef, useState } from "react";
import { useFlux } from "@/components/FluxProvider";
import { UPLOAD_FORMAT_TAGS } from "@/data/formats";

export function UploadZone() {
  const { addFiles, loadSamplePhoto, notify } = useFlux();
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

      const items = event.clipboardData?.items;
      if (!items) return;
      const files: File[] = [];
      for (const item of Array.from(items)) {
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

  return (
    <section
      aria-label="Image upload dropzone"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`group relative overflow-hidden rounded-2xl border border-dashed border-[#263248] bg-[#111827]/90 px-6 py-10 text-center transition-all sm:py-12 ${
        isDragging ? "dropzone-active bg-[#0F1624]" : "hover:border-[#6366F1]/55 hover:bg-[#111827]"
      }`}
    >
      {/* Subtle pro-studio corner brackets */}
      <span aria-hidden="true" className="pointer-events-none absolute left-3 top-3 h-4 w-4 rounded-tl-md border-l-2 border-t-2 border-[#6366F1]/55 transition group-hover:border-[#06B6D4]" />
      <span aria-hidden="true" className="pointer-events-none absolute right-3 top-3 h-4 w-4 rounded-tr-md border-r-2 border-t-2 border-[#6366F1]/55 transition group-hover:border-[#06B6D4]" />
      <span aria-hidden="true" className="pointer-events-none absolute bottom-3 left-3 h-4 w-4 rounded-bl-md border-b-2 border-l-2 border-[#6366F1]/55 transition group-hover:border-[#06B6D4]" />
      <span aria-hidden="true" className="pointer-events-none absolute bottom-3 right-3 h-4 w-4 rounded-br-md border-b-2 border-r-2 border-[#6366F1]/55 transition group-hover:border-[#06B6D4]" />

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

      <div className="relative mx-auto flex max-w-2xl flex-col items-center">
        <div
          className={`mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#6366F1]/35 bg-gradient-to-br from-[#6366F1]/20 to-[#06B6D4]/15 text-[#06B6D4] transition ${
            isDragging ? "scale-110 shadow-[0_0_28px_rgba(6,182,212,0.45)]" : "group-hover:scale-105"
          }`}
        >
          <UploadCloud className="h-7 w-7" aria-hidden="true" />
        </div>

        <h1 className="text-xl font-bold tracking-tight text-[#F8FAFC] sm:text-2xl">
          Drop images here to convert
        </h1>
        <p className="mt-1.5 font-mono text-xs text-[#94A3B8]">
          Max file size: 50 MB per image • 100% Client-Side
        </p>

        {/* Primary Action Buttons */}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-xl bg-[#6366F1] px-5 py-2.5 text-sm font-semibold text-white shadow-[0_0_22px_-6px_rgba(99,102,241,0.7)] transition hover:bg-[#5558E8]"
          >
            <ImagePlus className="h-4 w-4" aria-hidden="true" />
            Browse Files
          </button>
          <button
            type="button"
            onClick={() => folderInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-xl border border-[#263248] bg-[#0F1624] px-5 py-2.5 text-sm font-medium text-[#F8FAFC] transition hover:border-[#3A4B69] hover:bg-[#172033]"
          >
            <FolderUp className="h-4 w-4 text-[#06B6D4]" aria-hidden="true" />
            Upload Folder
          </button>
        </div>

        {/* Supported format tag strip */}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-1.5">
          {UPLOAD_FORMAT_TAGS.map((tag) => (
            <span
              key={tag}
              className="rounded-md border border-[#1F2937] bg-[#0F1624] px-2 py-0.5 font-mono text-[11px] text-[#94A3B8]"
            >
              {tag}
            </span>
          ))}
          <Link
            href="/formats"
            className="rounded-md border border-[#06B6D4]/35 bg-[#06B6D4]/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#06B6D4] transition hover:bg-[#06B6D4]/20"
          >
            +24 more
          </Link>
        </div>

        {/* Bottom helper row */}
        <div className="mt-5 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-xs text-[#64748B]">
          <span>
            <kbd className="rounded border border-[#263248] bg-[#0F1624] px-1.5 py-0.5 font-mono text-[10px] text-[#94A3B8]">
              Ctrl + V
            </kbd>{" "}
            to paste clipboard
          </span>
          <span aria-hidden="true">•</span>
          <button
            type="button"
            disabled={loadingSample}
            onClick={handleLoadSample}
            className="inline-flex items-center gap-1 font-medium text-[#06B6D4] underline decoration-[#06B6D4]/40 underline-offset-4 transition hover:text-[#22D3EE] hover:decoration-[#22D3EE] disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            {loadingSample ? "Generating 1080p sample..." : "Load 1080p sample photo"}
          </button>
        </div>
      </div>
    </section>
  );
}
