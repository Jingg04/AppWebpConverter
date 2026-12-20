"use client";

import { Camera, FileCode, FileImage, Layers, Search, ShieldCheck } from "lucide-react";
import React, { useMemo, useState } from "react";
import { CATEGORY_COUNTS, FORMAT_CATALOG } from "@/data/formats";
import type { FormatCategory } from "@/types";

const FILTER_TABS: Array<{ id: "all" | FormatCategory; label: string }> = [
  { id: "all", label: `All Formats (${CATEGORY_COUNTS.all})` },
  { id: "raw", label: `Camera RAW (${CATEGORY_COUNTS.raw})` },
  { id: "design", label: `Design & Pro (${CATEGORY_COUNTS.design})` },
  { id: "modern", label: `Modern & Vector (${CATEGORY_COUNTS.modern})` },
  { id: "standard", label: `Standard Web (${CATEGORY_COUNTS.standard})` },
];

export function FormatCatalog() {
  const [category, setCategory] = useState<"all" | FormatCategory>("all");
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return FORMAT_CATALOG.filter((f) => {
      if (category !== "all" && f.category !== category) return false;
      if (!q) return true;
      return (
        f.ext.toLowerCase().includes(q) ||
        f.name.toLowerCase().includes(q) ||
        f.engine.toLowerCase().includes(q) ||
        f.description.toLowerCase().includes(q) ||
        f.categoryLabel.toLowerCase().includes(q)
      );
    });
  }, [category, query]);

  return (
    <section aria-labelledby="formats-heading" className="space-y-4">
      {/* Top Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 id="formats-heading" className="text-xl font-bold tracking-tight text-[#F8FAFC]">
            Supported Image Formats
          </h1>
          <span className="rounded-full border border-[#06B6D4]/35 bg-[#06B6D4]/12 px-2.5 py-0.5 font-mono text-xs font-semibold text-[#06B6D4]">
            32 Formats Cataloged
          </span>
        </div>

        <label className="relative w-full sm:w-80">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search formats, extensions, or engines..."
            className="w-full rounded-xl border border-[#1F2937] bg-[#0F1624] py-2 pl-9 pr-3 text-xs text-[#F8FAFC] placeholder-[#64748B] transition hover:border-[#263248] focus:border-[#06B6D4]"
          />
        </label>
      </div>

      {/* Category Filter Tabs */}
      <div
        role="tablist"
        aria-label="Filter formats by category"
        className="no-scrollbar flex gap-2 overflow-x-auto pb-1"
      >
        {FILTER_TABS.map((tab) => {
          const active = category === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setCategory(tab.id)}
              className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                active
                  ? "border-[#6366F1]/50 bg-[#6366F1]/18 text-[#F8FAFC]"
                  : "border-[#1F2937] bg-[#111827] text-[#94A3B8] hover:border-[#263248] hover:text-[#F8FAFC]"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* 4-Column Codec Card Grid */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#1F2937] bg-[#111827] px-6 py-10 text-center text-xs text-[#64748B]">
          No formats match &ldquo;{query}&rdquo;. Try searching for ARW, PSD, SVG, or WebP.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {filtered.map((entry) => {
            const Icon =
              entry.category === "raw"
                ? Camera
                : entry.category === "design"
                ? Layers
                : entry.category === "modern"
                ? FileCode
                : FileImage;
            const iconTint =
              entry.category === "raw"
                ? "text-amber-400 border-amber-500/30 bg-amber-500/10"
                : entry.category === "design"
                ? "text-violet-400 border-violet-500/30 bg-violet-500/10"
                : entry.category === "modern"
                ? "text-[#06B6D4] border-[#06B6D4]/30 bg-[#06B6D4]/10"
                : "text-[#6366F1] border-[#6366F1]/30 bg-[#6366F1]/10";

            return (
              <article
                key={entry.ext}
                className="flex flex-col justify-between rounded-2xl border border-[#1F2937] bg-[#111827] p-4 transition hover:border-[#263248] hover:bg-[#131C2E]"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border ${iconTint}`}
                    >
                      <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                    </span>
                    <span className="rounded-md border border-[#1F2937] bg-[#0F1624] px-2 py-0.5 font-mono text-xs font-bold tracking-wider text-[#F8FAFC]">
                      .{entry.ext}
                    </span>
                  </div>

                  <h2 className="mt-3 text-sm font-semibold text-[#F8FAFC]">
                    {entry.name}
                  </h2>
                  <p className="mt-1 font-mono text-[11px] text-[#06B6D4]">
                    {entry.engine}
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-[#94A3B8]">
                    {entry.description}
                  </p>
                </div>

                <div className="mt-3.5 pt-3 border-t border-[#1F2937]">
                  <span className="emerald-badge inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-medium">
                    <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                    100% Client-Side • Zero Upload
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
