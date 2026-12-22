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
          <h1 id="formats-heading" className="text-xl font-bold tracking-tight text-text-primary">
            Supported Image Formats
          </h1>
          <span className="rounded-full border border-cyan-accent/35 bg-cyan-accent/12 px-2.5 py-0.5 font-mono text-xs font-semibold text-cyan-accent">
            32 Formats Cataloged
          </span>
        </div>

        <label className="relative w-full sm:w-80">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search formats, extensions, or engines..."
            className="min-h-11 w-full rounded-2xl border border-border-subtle bg-surface-2 py-2.5 pl-10 pr-3 text-sm text-text-primary placeholder-text-muted transition hover:border-border-hover focus:border-cyan-accent sm:min-h-10 sm:text-xs"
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
              className={`min-h-10 shrink-0 rounded-xl border px-3.5 py-1.5 text-xs font-medium transition ${
                active
                  ? "border-indigo-accent/50 bg-indigo-accent/18 text-text-primary"
                  : "border-border-subtle bg-surface text-text-secondary hover:border-border-hover hover:text-text-primary"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* 4-Column Codec Card Grid */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border-subtle bg-surface px-6 py-10 text-center text-xs text-text-muted">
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
                ? "text-amber-text border-amber-500/30 bg-amber-500/10"
                : entry.category === "design"
                ? "text-violet-400 border-violet-500/30 bg-violet-500/10"
                : entry.category === "modern"
                ? "text-cyan-accent border-cyan-accent/30 bg-cyan-accent/10"
                : "text-indigo-accent border-indigo-accent/30 bg-indigo-accent/10";

            return (
              <article
                key={entry.ext}
                className="flex flex-col justify-between rounded-2xl border border-border-subtle bg-surface p-4 transition hover:border-border-hover hover:bg-surface-2"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border ${iconTint}`}
                    >
                      <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                    </span>
                    <span className="rounded-md border border-border-subtle bg-surface-2 px-2 py-0.5 font-mono text-xs font-bold tracking-wider text-text-primary">
                      .{entry.ext}
                    </span>
                  </div>

                  <h2 className="mt-3 text-sm font-semibold text-text-primary">
                    {entry.name}
                  </h2>
                  <p className="mt-1 font-mono text-[11px] text-cyan-accent">
                    {entry.engine}
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-text-secondary">
                    {entry.description}
                  </p>
                </div>

                <div className="mt-3.5 pt-3 border-t border-border-subtle">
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
