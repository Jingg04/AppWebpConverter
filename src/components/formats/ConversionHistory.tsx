"use client";

import { ArrowRight, CheckCircle2, Clock, Trash2 } from "lucide-react";
import React, { useMemo, useState } from "react";
import { useFlux } from "@/components/FluxProvider";
import { formatBytes, formatTimestamp } from "@/lib/utils";
import type { OutputFormat } from "@/types";

const FORMAT_FILTERS: Array<{ id: "all" | OutputFormat; label: string }> = [
  { id: "all", label: "All Formats" },
  { id: "webp", label: "WebP" },
  { id: "png", label: "PNG" },
  { id: "jpeg", label: "JPEG" },
  { id: "avif", label: "AVIF" },
];

const TIME_FILTERS: Array<{ id: "all" | "today" | "7d"; label: string }> = [
  { id: "all", label: "All Time" },
  { id: "today", label: "Today" },
  { id: "7d", label: "Last 7 Days" },
];

export function ConversionHistory() {
  const { history, clearHistory, avifSupported } = useFlux();
  const [formatFilter, setFormatFilter] = useState<"all" | OutputFormat>("all");
  const [timeFilter, setTimeFilter] = useState<"all" | "today" | "7d">("all");

  const filtered = useMemo(() => {
    const now = Date.now();
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    return history.filter((rec) => {
      if (formatFilter !== "all" && rec.outputFormat !== formatFilter) return false;
      if (timeFilter === "today" && rec.timestamp < startOfToday.getTime()) return false;
      if (timeFilter === "7d" && now - rec.timestamp > 7 * 24 * 3600 * 1000) return false;
      return true;
    });
  }, [history, formatFilter, timeFilter]);

  return (
    <section
      aria-labelledby="history-heading"
      className="rounded-2xl border border-[#1F2937] bg-[#111827] overflow-hidden"
    >
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-[#1F2937] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <Clock className="h-4.5 w-4.5 text-[#6366F1]" aria-hidden="true" />
          <h2 id="history-heading" className="text-base font-bold text-[#F8FAFC]">
            Conversion History
          </h2>
          <span className="rounded-full border border-[#1F2937] bg-[#0F1624] px-2.5 py-0.5 font-mono text-xs text-[#94A3B8]">
            Local Session Log
          </span>
        </div>

        <button
          type="button"
          disabled={history.length === 0}
          onClick={() => void clearHistory()}
          className="inline-flex items-center gap-1.5 self-start rounded-lg border border-[#1F2937] bg-[#0F1624] px-3 py-1.5 text-xs font-medium text-[#94A3B8] transition hover:border-[#263248] hover:text-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-40 sm:self-auto"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          Clear History
        </button>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col gap-3 border-b border-[#1F2937] bg-[#0F1624]/60 px-5 py-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {FORMAT_FILTERS.map((f) => {
            const active = formatFilter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                aria-pressed={active}
                onClick={() => setFormatFilter(f.id)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                  active
                    ? "border-[#06B6D4]/55 bg-[#06B6D4]/15 text-[#F8FAFC]"
                    : "border-[#1F2937] bg-[#111827] text-[#94A3B8] hover:border-[#263248]"
                }`}
              >
                {f.label}
              </button>
            );
          })}
          {!avifSupported && (
            <span className="ml-1 text-[11px] text-amber-400">
              AVIF encoding unsupported in this browser (WebP fallback active).
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {TIME_FILTERS.map((t) => {
            const active = timeFilter === t.id;
            return (
              <button
                key={t.id}
                type="button"
                aria-pressed={active}
                onClick={() => setTimeFilter(t.id)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                  active
                    ? "border-[#6366F1]/55 bg-[#6366F1]/18 text-[#F8FAFC]"
                    : "border-[#1F2937] bg-[#111827] text-[#94A3B8] hover:border-[#263248]"
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Responsive Container-Query Table */}
      <div
        tabIndex={0}
        role="region"
        aria-labelledby="history-heading"
        className="history-table-wrap px-5 py-4"
      >
        {filtered.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#1F2937] bg-[#0F1624] px-6 py-10 text-center text-xs text-[#64748B]">
            No conversion records match the current filters. Convert images on the{" "}
            <span className="text-[#94A3B8]">Converter</span> screen to populate your local session log.
          </div>
        ) : (
          <table className="history-table text-left text-xs">
            <thead>
              <tr className="border-b border-[#1F2937] font-mono text-[10px] uppercase tracking-wider text-[#64748B]">
                <th scope="col" className="pb-3 pr-4">File Name</th>
                <th scope="col" className="pb-3 px-3">Source Format</th>
                <th scope="col" className="pb-3 px-3">Output Format</th>
                <th scope="col" className="pb-3 px-3">Timestamp</th>
                <th scope="col" className="pb-3 px-3">Original Size</th>
                <th scope="col" className="pb-3 px-3">Compressed</th>
                <th scope="col" className="pb-3 px-3">Space Saved</th>
                <th scope="col" className="pb-3 pl-3 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1F2937]/70">
              {filtered.map((rec) => (
                <tr key={rec.id} className="transition hover:bg-[#0F1624]/60">
                  <th
                    scope="row"
                    className="max-w-[240px] truncate py-3 pr-4 font-medium text-[#F8FAFC]"
                    title={rec.fileName}
                  >
                    {rec.fileName}
                  </th>
                  <td data-label="Source Format" className="py-3 px-3 font-mono text-[#94A3B8]">
                    {rec.sourceFormat}
                  </td>
                  <td data-label="Output Format" className="py-3 px-3 font-mono text-[#06B6D4]">
                    <span className="inline-flex items-center gap-1">
                      <ArrowRight className="h-3 w-3 text-[#64748B]" aria-hidden="true" />
                      {rec.outputFormat.toUpperCase()}
                    </span>
                  </td>
                  <td data-label="Timestamp" className="py-3 px-3 font-mono text-[#64748B]">
                    {formatTimestamp(rec.timestamp)}
                  </td>
                  <td data-label="Original Size" className="py-3 px-3 font-mono text-[#CBD5E1]">
                    {formatBytes(rec.originalSize)}
                  </td>
                  <td data-label="Compressed" className="py-3 px-3 font-mono text-[#F8FAFC]">
                    {rec.status === "failed" ? "—" : formatBytes(rec.compressedSize)}
                  </td>
                  <td data-label="Space Saved" className="py-3 px-3">
                    {rec.status === "completed" && rec.savedBytes > 0 ? (
                      <span className="emerald-badge inline-flex rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold">
                        -{rec.savedPercent}% ({formatBytes(rec.savedBytes)})
                      </span>
                    ) : rec.status === "kept_original" ? (
                      <span className="rounded-full border border-amber-500/30 bg-amber-500/12 px-2 py-0.5 font-mono text-[11px] text-amber-300">
                        Kept original
                      </span>
                    ) : (
                      <span className="font-mono text-[#64748B]">—</span>
                    )}
                  </td>
                  <td data-label="Status" className="py-3 pl-3 text-right">
                    {rec.status === "failed" ? (
                      <span className="font-medium text-rose-400">Failed</span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-medium text-[#10B981]">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        {rec.status === "kept_original" ? "Kept" : "Done"}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
