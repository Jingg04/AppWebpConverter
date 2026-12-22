# Lucky Convertor — 100% Client-Side Image & Video Optimization Platform

[![Vercel Deployment](https://img.shields.io/badge/Deploy-Vercel-black?logo=vercel)](https://app-webp-converter.vercel.app/)
[![Privacy](https://img.shields.io/badge/Privacy-100%25%20On--Device-10B981)](https://app-webp-converter.vercel.app/docs)
[![Formats](https://img.shields.io/badge/Supported%20Formats-32%20Cataloged-06B6D4)](https://app-webp-converter.vercel.app/formats)

**Lucky Convertor (`v3.4.0`)** is a privacy-first image and video optimization platform built with **Next.js (App Router), React, TypeScript, Tailwind CSS, HTML5 Canvas/OffscreenCanvas, Web Workers, and WebAssembly / WebCodecs**. Every image decode, resize, metadata scrub, video transcode, and ZIP archive runs entirely inside the browser — zero server uploads.

## Screens & Features

- **Converter (`/`)** — HandBrake quick-launch banner, 3-column conversion control ribbon (`WebP` / `PNG` / `JPEG` / `AVIF`, `1–100%` slider & `Lossless`, `Auto Optimize` / `Preserve EXIF` / `Keep original if larger`), drag-and-drop & folder upload zone, `Ctrl+V` clipboard paste, procedural 1080p sample photo generator, interactive Compare Inspector (`Side-by-Side`, `Transparency`, `Inspect` loupe, `Download`), and multi-threaded Batch Conversion Queue with `JSZip` export and 4-column telemetry KPIs.
- **HandBrake Video Engine (`/video`)** — Pure native browser **WebCodecs** (`VideoEncoder` + `AudioEncoder` GPU/software) + pure-JS FastStart MP4 (`avc1`/`hvc1`) and WebM (`VP9`/`VP8`/`AV1`) muxers with `MediaRecorder` fallback and EBML duration patching (**zero FFmpeg, zero external WASM downloads**). Supports **480p → 4K UHD (2160p) → 8K UHD (4320p)** and **Source / 23.976–120 FPS (CFR/VFR)** up to Level 6.2, plus HandBrake 1.11 JSON preset **Import/Export** and `HandBrakeCLI` command sync.
- **Formats & History (`/formats`)** — Searchable, category-filterable catalog of **32 image formats** (`Camera RAW (15)`, `Design & Pro (6)`, `Modern & Vector (5)`, `Standard Web (6)`) plus a local `IndexedDB`/`localStorage` conversion history log with format & time filters and responsive container-query stacking.
- **Docs (`/docs`)** — Zero-trust privacy architecture pillars, 3-step workflow, performance impact breakdown, Learning Center reader modals, and 6-item expandable FAQ accordion.
- **Advanced Settings Drawer** — Slide-over `<dialog>` for max width/height resize constraints, aspect-ratio lock, ICC profile preservation, GPS/EXIF stripping, worker thread concurrency (`1–8`), and custom output filename patterns.

## Local Development

```bash
npm install
npm run dev
```

Build and verify for production:

```bash
npm run typecheck
npm run build
npm start
```

## Deployment

Pre-configured for Vercel Next.js deployments via `vercel.json` (includes permanent redirects from legacy static routes like `/video-transcoder`, `/handbrake`, `/mp4-compressor`, `/converter`, and `/help`).
