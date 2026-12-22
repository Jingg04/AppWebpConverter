"use client";

import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  CheckSquare,
  Clock,
  Download,
  Layers,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Trash2,
} from "lucide-react";
import React, { useMemo } from "react";
import { useFlux } from "@/components/FluxProvider";
import { formatBytes } from "@/lib/utils";

export function BatchQueue() {
  const {
    items,
    selectedId,
    setSelectedId,
    isPaused,
    togglePause,
    selectAllItems,
    removeSelected,
    retryItem,
    retryFailed,
    clearQueue,
    downloadItem,
    downloadZip,
    toggleSelectItem,
  } = useFlux();

  const stats = useMemo(() => {
    const total = items.length;
    const completed = items.filter((i) => i.status === "completed");
    const failed = items.filter((i) => i.status === "failed");
    const pending = items.filter((i) => i.status === "queued" || i.status === "processing");
    const selectedCount = items.filter((i) => i.selected).length;
    const origBytes = completed.reduce((s, i) => s + i.originalSize, 0);
    const outBytes = completed.reduce((s, i) => s + i.outputSize, 0);
    const savedBytes = Math.max(0, origBytes - outBytes);
    const savedPct = origBytes > 0 ? Number(((savedBytes / origBytes) * 100).toFixed(1)) : 0;
    const progressPct = total > 0 ? Math.round(((completed.length + failed.length) / total) * 100) : 0;

    return {
      total,
      completedCount: completed.length,
      failedCount: failed.length,
      pendingCount: pending.length,
      selectedCount,
      origBytes,
      outBytes,
      savedBytes,
      savedPct,
      progressPct,
    };
  }, [items]);

  if (items.length === 0) return null;

  return (
    <section
      aria-label="Batch conversion queue"
      className="surface-card overflow-hidden rounded-3xl"
    >
      {/* Header Row */}
      <div className="flex flex-col gap-3 border-b border-border-subtle px-5 py-3.5 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex items-center gap-2.5">
          <Layers className="h-4.5 w-4.5 text-indigo-accent" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-text-primary">Conversion Queue</h2>
          <span className="rounded-full border border-border-subtle bg-surface-2 px-2.5 py-0.5 font-mono text-xs text-text-secondary">
            {stats.total} {stats.total === 1 ? "file" : "files"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <QueueActionBtn onClick={selectAllItems} disabled={stats.total === 0}>
            <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />
            Select All
          </QueueActionBtn>
          <QueueActionBtn onClick={removeSelected} disabled={stats.selectedCount === 0}>
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Remove Selected
          </QueueActionBtn>
          <QueueActionBtn onClick={togglePause} disabled={stats.total === 0}>
            {isPaused ? (
              <>
                <Play className="h-3.5 w-3.5 text-emerald-accent" aria-hidden="true" />
                Resume
              </>
            ) : (
              <>
                <Pause className="h-3.5 w-3.5 text-amber-text" aria-hidden="true" />
                Pause
              </>
            )}
          </QueueActionBtn>
          <QueueActionBtn onClick={retryFailed} disabled={stats.failedCount === 0}>
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry Failed
          </QueueActionBtn>
          <QueueActionBtn onClick={clearQueue} disabled={stats.total === 0}>
            Clear All
          </QueueActionBtn>
          <button
            type="button"
            onClick={downloadZip}
            disabled={stats.completedCount === 0}
            className="btn-gradient inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold"
          >
            <Archive className="h-3.5 w-3.5" aria-hidden="true" />
            Download ZIP
          </button>
        </div>
      </div>

      {/* Progress Section */}
      <div className="border-b border-border-subtle bg-surface-2/60 px-5 py-3.5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-medium text-text-strong">
            Batch Processing Progress{" "}
            <span className="font-mono font-semibold text-cyan-accent">{stats.progressPct}%</span>
            <span className="mx-1.5 text-text-muted">•</span>
            <span className="font-mono text-text-secondary">
              {stats.completedCount}/{stats.total} Files Complete
            </span>
          </span>
          {isPaused && (
            <span className="rounded-full border border-amber-500/35 bg-amber-500/12 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-text">
              PAUSED
            </span>
          )}
        </div>
        <div
          role="progressbar"
          aria-valuenow={stats.progressPct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Batch conversion progress"
          className="h-2 w-full overflow-hidden rounded-full bg-border-subtle"
        >
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#06B6D4] to-[#6366F1] transition-[width] duration-300"
            style={{ width: `${stats.progressPct}%` }}
          />
        </div>
      </div>

      {/* Queue File List */}
      <div className="divide-y divide-border-subtle">
        {items.length === 0 ? (
          <div className="px-5 py-10 text-center text-xs text-text-muted">
            Your batch queue is empty. Drop images above or click{" "}
            <span className="text-text-secondary">Load 1080p sample photo</span> to start.
          </div>
        ) : (
          items.map((item) => {
            const active = item.id === selectedId;
            const thumb = item.outputUrl || item.previewUrl || item.originalUrl;
            const dims =
              item.originalWidth && item.originalHeight
                ? `${item.originalWidth} × ${item.originalHeight}`
                : "Decoding…";
            const outFmt = item.outputFormat.toUpperCase();

            return (
              <div
                key={item.id}
                onClick={() => setSelectedId(item.id)}
                className={`group flex flex-col gap-3 px-5 py-3 transition md:flex-row md:items-center md:justify-between ${
                  active ? "bg-indigo-accent/10" : "hover:bg-surface-2"
                }`}
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <input
                    type="checkbox"
                    checked={item.selected}
                    aria-label={`Select ${item.name}`}
                    onClick={(e) => e.stopPropagation()}
                    onChange={() => toggleSelectItem(item.id)}
                    className="h-4 w-4 shrink-0 cursor-pointer rounded border-border-hover bg-canvas accent-cyan-accent"
                  />

                  <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-border-subtle bg-canvas">
                    {thumb ? (
                      <img
                        src={thumb}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    ) : null}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-medium text-text-primary">
                        {item.name}
                      </span>
                      {active && (
                        <span className="hidden rounded border border-indigo-accent/40 bg-indigo-accent/15 px-1.5 py-0.5 font-mono text-[10px] text-indigo-accent sm:inline">
                          Active
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] text-text-muted">
                      <span>
                        {item.sourceExt.toUpperCase()} • {dims}
                      </span>
                      {item.status === "completed" && (
                        <>
                          <span aria-hidden="true">•</span>
                          <span className="text-text-secondary">
                            {formatBytes(item.originalSize)} → {formatBytes(item.outputSize)} • {outFmt}
                          </span>
                        </>
                      )}
                      {item.usedWorker && (
                        <>
                          <span aria-hidden="true">•</span>
                          <span className="text-text-muted">Worker</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2.5 pl-7 md:justify-end md:pl-0">
                  {/* Status Indicator */}
                  {item.status === "completed" && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-accent">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Completed
                    </span>
                  )}
                  {item.status === "processing" && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-cyan-accent">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      Processing
                    </span>
                  )}
                  {item.status === "queued" && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-text-secondary">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      Queued
                    </span>
                  )}
                  {item.status === "failed" && (
                    <div className="flex items-center gap-2">
                      <span
                        title={item.error || "Conversion failed"}
                        className="inline-flex items-center gap-1 text-xs font-medium text-rose-text"
                      >
                        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                        Failed
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          retryItem(item.id);
                        }}
                        className="rounded-md border border-rose-500/35 bg-rose-500/12 px-2 py-0.5 text-[11px] font-medium text-rose-text hover:bg-rose-500/20"
                      >
                        Retry
                      </button>
                    </div>
                  )}

                  {/* Savings Pill */}
                  {item.status === "completed" && !item.keptOriginal && item.savedBytes > 0 && (
                    <span className="emerald-badge rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold">
                      -{item.savedPercent}% ({formatBytes(item.savedBytes)} saved)
                    </span>
                  )}
                  {item.status === "completed" && item.keptOriginal && (
                    <span className="rounded-full border border-amber-500/35 bg-amber-500/12 px-2.5 py-0.5 font-mono text-[11px] text-amber-text">
                      Original kept
                    </span>
                  )}

                  <button
                    type="button"
                    disabled={item.status !== "completed"}
                    aria-label={`Download ${item.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      downloadItem(item.id);
                    }}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border-subtle bg-surface-2 text-text-secondary transition hover:border-cyan-accent/50 hover:text-cyan-accent disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Bottom 4-Column Telemetry KPI Grid */}
      <div className="grid grid-cols-2 gap-px border-t border-border-subtle bg-border-subtle lg:grid-cols-4">
        <KpiCard
          label="Total Files"
          value={String(stats.total)}
          sub={`${stats.pendingCount} queued / waiting`}
        />
        <KpiCard
          label="Completed / Failed"
          value={`${stats.completedCount} / ${stats.failedCount}`}
          sub="(100% On-device)"
        />
        <KpiCard
          label="Original → Optimized"
          value={`${formatBytes(stats.origBytes)} → ${formatBytes(stats.outBytes)}`}
          sub="Across completed jobs"
        />
        <KpiCard
          label="Bandwidth Saved"
          value={`${stats.savedPct}%`}
          sub={`${formatBytes(stats.savedBytes)} saved`}
          accent
        />
      </div>
    </section>
  );
}

function QueueActionBtn({
  children,
  onClick,
  disabled,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-border-subtle bg-surface-2 px-3 py-1.5 text-xs font-medium text-text-strong transition hover:border-border-hover hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-40"
    >
      {children}
    </button>
  );
}

function KpiCard({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: string;
  sub: string;
  accent?: boolean;
}) {
  return (
    <div className="bg-surface-2 px-5 py-4">
      <div className="text-[11px] font-medium uppercase tracking-wider text-text-muted">
        {label}
      </div>
      <div
        className={`mt-1 truncate font-mono text-lg font-bold ${
          accent ? "text-emerald-accent" : "text-text-primary"
        }`}
      >
        {value}
      </div>
      <div className="mt-0.5 font-mono text-[11px] text-text-secondary">{sub}</div>
    </div>
  );
}
