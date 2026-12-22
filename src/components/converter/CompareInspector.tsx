"use client";

import {
  Columns2,
  Download,
  Grid2x2,
  ImageIcon,
  MoveHorizontal,
  SplitSquareHorizontal,
  ZoomIn,
} from "lucide-react";
import React, { useCallback, useRef, useState } from "react";
import { useFlux } from "@/components/FluxProvider";
import { formatBytes } from "@/lib/utils";

export function CompareInspector() {
  const { selectedItem, settings, downloadItem } = useFlux();
  const [sideBySide, setSideBySide] = useState(false);
  const [transparency, setTransparency] = useState(false);
  const [inspectMode, setInspectMode] = useState(false);
  const [splitPct, setSplitPct] = useState(50);
  const [loupe, setLoupe] = useState<{ x: number; y: number; active: boolean }>({
    x: 50,
    y: 50,
    active: false,
  });

  const stageRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  const originalSrc = selectedItem ? selectedItem.previewUrl || selectedItem.originalUrl : "";
  const optimizedSrc = selectedItem
    ? selectedItem.outputUrl || selectedItem.previewUrl || selectedItem.originalUrl
    : "";

  const origExtLabel = selectedItem ? selectedItem.sourceExt.toUpperCase() || "IMG" : "RAW/IMG";
  const optExtLabel = (selectedItem?.outputFormat || settings.format).toUpperCase();

  const updateSplitFromClientX = useCallback((clientX: number) => {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSplitPct(Math.max(2, Math.min(98, pct)));
  }, []);

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (sideBySide || inspectMode) return;
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateSplitFromClientX(e.clientX);
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (inspectMode && stageRef.current) {
      const rect = stageRef.current.getBoundingClientRect();
      const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
      const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
      setLoupe({ x, y, active: true });
      return;
    }
    if (!draggingRef.current) return;
    updateSplitFromClientX(e.clientX);
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    draggingRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleSliderKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      setSplitPct((v) => Math.max(2, v - (e.shiftKey ? 10 : 2)));
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      setSplitPct((v) => Math.min(98, v + (e.shiftKey ? 10 : 2)));
    } else if (e.key === "Home") {
      e.preventDefault();
      setSplitPct(2);
    } else if (e.key === "End") {
      e.preventDefault();
      setSplitPct(98);
    }
  };

  const origDims =
    selectedItem?.originalWidth && selectedItem?.originalHeight
      ? `${selectedItem.originalWidth} × ${selectedItem.originalHeight}`
      : "—";
  const optDims =
    selectedItem?.outputWidth && selectedItem?.outputHeight
      ? `${selectedItem.outputWidth} × ${selectedItem.outputHeight}`
      : origDims;

  if (!selectedItem) return null;

  return (
    <section
      aria-label="Interactive image comparison inspector"
      className="surface-card overflow-hidden rounded-3xl"
    >
      {/* Card Header — strictly ONLY the 4 specified buttons */}
      <div className="flex flex-col gap-3 border-b border-border-subtle px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-2.5">
          <SplitSquareHorizontal className="h-4.5 w-4.5 shrink-0 text-cyan-accent" aria-hidden="true" />
          <h2 className="shrink-0 text-sm font-semibold text-text-primary">Compare</h2>
          {selectedItem && (
            <span
              title={selectedItem.name}
              className="truncate rounded-md border border-border-subtle bg-surface-2 px-2 py-0.5 font-mono text-xs text-text-muted"
            >
              {selectedItem.name}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={sideBySide}
            onClick={() => setSideBySide((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              sideBySide
                ? "border-cyan-accent/50 bg-cyan-accent/15 text-text-primary"
                : "border-border-subtle bg-surface-2 text-text-secondary hover:border-border-hover hover:text-text-primary"
            }`}
          >
            <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
            Side-by-Side
          </button>

          <button
            type="button"
            aria-pressed={transparency}
            onClick={() => setTransparency((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              transparency
                ? "border-cyan-accent/50 bg-cyan-accent/15 text-text-primary"
                : "border-border-subtle bg-surface-2 text-text-secondary hover:border-border-hover hover:text-text-primary"
            }`}
          >
            <Grid2x2 className="h-3.5 w-3.5" aria-hidden="true" />
            Transparency
          </button>

          <button
            type="button"
            aria-pressed={inspectMode}
            onClick={() => setInspectMode((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              inspectMode
                ? "border-cyan-accent/50 bg-cyan-accent/15 text-text-primary"
                : "border-border-subtle bg-surface-2 text-text-secondary hover:border-border-hover hover:text-text-primary"
            }`}
          >
            <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
            Inspect
          </button>

          <button
            type="button"
            disabled={!selectedItem || selectedItem.status !== "completed"}
            onClick={() => selectedItem && downloadItem(selectedItem.id)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-accent px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#5558E8] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Download
          </button>
        </div>
      </div>

      {/* Interactive Preview Canvas */}
      <div className="p-4 sm:p-5">
        {!selectedItem ? (
          <div className="flex min-h-[290px] flex-col items-center justify-center rounded-xl border border-dashed border-border-subtle bg-surface-2 px-6 py-12 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-border-subtle bg-surface text-text-muted">
              <ImageIcon className="h-6 w-6" aria-hidden="true" />
            </div>
            <p className="text-sm font-semibold text-text-primary">No Image in Preview</p>
            <p className="mt-1.5 max-w-md text-xs leading-relaxed text-text-muted">
              Upload photos to activate the interactive before-and-after comparison slider,
              side-by-side inspector, and savings breakdown.
            </p>
          </div>
        ) : sideBySide ? (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div
              className={`relative aspect-[16/10] overflow-hidden rounded-xl border border-border-subtle ${
                transparency ? "checkerboard" : "bg-canvas"
              }`}
            >
              <span className="absolute left-3 top-3 z-10 rounded-full border border-border-subtle bg-[#0B0F19]/85 px-2.5 py-1 font-mono text-[11px] font-medium text-[#F8FAFC] backdrop-blur-md">
                Original ({origExtLabel})
              </span>
              {originalSrc && (
                <img
                  src={originalSrc}
                  alt={`Original ${selectedItem.name}`}
                  className="h-full w-full object-contain"
                  style={
                    inspectMode
                      ? {
                          transform: "scale(2)",
                          transformOrigin: `${loupe.x}% ${loupe.y}%`,
                        }
                      : undefined
                  }
                  onMouseMove={(e) => {
                    if (!inspectMode) return;
                    const r = e.currentTarget.getBoundingClientRect();
                    setLoupe({
                      x: ((e.clientX - r.left) / r.width) * 100,
                      y: ((e.clientY - r.top) / r.height) * 100,
                      active: true,
                    });
                  }}
                />
              )}
            </div>
            <div
              className={`relative aspect-[16/10] overflow-hidden rounded-xl border border-cyan-accent/35 ${
                transparency ? "checkerboard" : "bg-canvas"
              }`}
            >
              <span className="absolute right-3 top-3 z-10 rounded-full border border-cyan-accent/40 bg-[#0B0F19]/85 px-2.5 py-1 font-mono text-[11px] font-medium text-[#22D3EE] backdrop-blur-md">
                Optimized ({optExtLabel})
              </span>
              {optimizedSrc && (
                <img
                  src={optimizedSrc}
                  alt={`Optimized ${selectedItem.name}`}
                  className="h-full w-full object-contain"
                  style={
                    inspectMode
                      ? {
                          transform: "scale(2)",
                          transformOrigin: `${loupe.x}% ${loupe.y}%`,
                        }
                      : undefined
                  }
                  onMouseMove={(e) => {
                    if (!inspectMode) return;
                    const r = e.currentTarget.getBoundingClientRect();
                    setLoupe({
                      x: ((e.clientX - r.left) / r.width) * 100,
                      y: ((e.clientY - r.top) / r.height) * 100,
                      active: true,
                    });
                  }}
                />
              )}
            </div>
          </div>
        ) : (
          <div
            ref={stageRef}
            onPointerDown={handleStagePointerDown}
            onPointerMove={handleStagePointerMove}
            onPointerUp={handleStagePointerUp}
            onPointerLeave={() => setLoupe((l) => ({ ...l, active: false }))}
            className={`relative mx-auto h-[clamp(280px,46vh,520px)] w-full select-none overflow-hidden rounded-xl border border-border-subtle ${
              transparency ? "checkerboard" : "bg-canvas"
            } ${inspectMode ? "cursor-crosshair" : "cursor-ew-resize"}`}
            style={{ touchAction: "pan-y" }}
          >
            {/* Base Optimized Image */}
            {optimizedSrc && (
              <img
                src={optimizedSrc}
                alt={`Optimized ${selectedItem.name}`}
                draggable={false}
                className="pointer-events-none absolute inset-0 h-full w-full object-contain"
              />
            )}

            {/* Clipped Original Layer */}
            {originalSrc && (
              <div
                className="pointer-events-none absolute inset-0"
                style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
              >
                <img
                  src={originalSrc}
                  alt={`Original ${selectedItem.name}`}
                  draggable={false}
                  className="h-full w-full object-contain"
                />
              </div>
            )}

            {/* Badges */}
            <span className="pointer-events-none absolute left-3 top-3 z-20 rounded-full border border-border-hover bg-[#0B0F19]/85 px-3 py-1 font-mono text-[11px] font-medium text-[#F8FAFC] backdrop-blur-md">
              Original ({origExtLabel})
            </span>
            <span className="pointer-events-none absolute right-3 top-3 z-20 rounded-full border border-cyan-accent/45 bg-[#0B0F19]/85 px-3 py-1 font-mono text-[11px] font-medium text-[#22D3EE] backdrop-blur-md">
              Optimized ({optExtLabel})
            </span>

            {/* Glowing Vertical Divider Handle */}
            <div
              role="slider"
              tabIndex={0}
              aria-label="Before and after comparison divider"
              aria-valuemin={2}
              aria-valuemax={98}
              aria-valuenow={Math.round(splitPct)}
              onKeyDown={handleSliderKeyDown}
              style={{ left: `${splitPct}%` }}
              className="absolute inset-y-0 z-30 -translate-x-1/2 cursor-ew-resize focus-visible:outline-none"
            >
              <div className="h-full w-[2px] bg-gradient-to-b from-indigo-accent via-[#06B6D4] to-[#6366F1] shadow-[0_0_16px_rgba(6,182,212,0.85)]" />
              <div className="absolute left-1/2 top-1/2 flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-cyan-accent bg-[var(--bg-header)] text-cyan-accent shadow-[0_0_24px_rgba(6,182,212,0.65)] ring-2 ring-indigo-accent/40">
                <MoveHorizontal className="h-4.5 w-4.5" aria-hidden="true" />
              </div>
            </div>

            {/* Interactive Zoom Loupe when Inspect is active */}
            {inspectMode && loupe.active && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute z-40 h-40 w-40 -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-full border-2 border-cyan-accent bg-canvas shadow-[0_0_32px_rgba(6,182,212,0.55)]"
                style={{
                  left: `${loupe.x}%`,
                  top: `${loupe.y}%`,
                  backgroundImage: `url("${loupe.x < splitPct ? originalSrc : optimizedSrc}")`,
                  backgroundRepeat: "no-repeat",
                  backgroundSize: "300%",
                  backgroundPosition: `${loupe.x}% ${loupe.y}%`,
                }}
              >
                <span className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-[#0B0F19]/85 px-2 py-0.5 font-mono text-[10px] text-[#22D3EE]">
                  {loupe.x < splitPct ? "ORIG" : optExtLabel} 3×
                </span>
              </div>
            )}
          </div>
        )}

        {/* Metrics Bar — 3 Centered Pill Badges */}
        {selectedItem && (
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-surface-2 px-3.5 py-1.5 font-mono text-xs text-text-strong">
              <span className="text-text-muted">Original:</span>
              <span className="font-semibold text-text-primary">{formatBytes(selectedItem.originalSize)}</span>
              <span className="text-text-muted">•</span>
              <span>{origDims}</span>
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-full border border-cyan-accent/40 bg-cyan-accent/10 px-3.5 py-1.5 font-mono text-xs text-text-strong">
              <span className="text-cyan-accent">Optimized {optExtLabel}:</span>
              <span className="font-semibold text-text-primary">
                {selectedItem.status === "completed" ? formatBytes(selectedItem.outputSize) : "Processing..."}
              </span>
              <span className="text-cyan-accent/60">•</span>
              <span>{optDims}</span>
            </div>

            {selectedItem.status === "completed" && selectedItem.keptOriginal ? (
              <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/12 px-3.5 py-1.5 font-mono text-xs font-medium text-amber-text">
                Kept original (output was larger)
              </div>
            ) : (
              <div className="emerald-badge inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-mono text-xs font-semibold">
                <span>Space Saved:</span>
                <span>
                  {selectedItem.status === "completed"
                    ? `${selectedItem.savedPercent}% • ${formatBytes(selectedItem.savedBytes)} saved`
                    : "Pending"}
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
