"use client";

import { ChevronDown, RotateCcw, Sliders, Sparkles, Tag } from "lucide-react";
import React from "react";
import { useFlux } from "@/components/FluxProvider";
import { FORMAT_HELPERS } from "@/data/formats";
import type { OutputFormat } from "@/types";

const FORMATS: Array<{ id: OutputFormat; label: string; hint: string }> = [
  { id: "webp", label: "WebP", hint: "Best balance" },
  { id: "jpeg", label: "JPG", hint: "Universal" },
  { id: "png", label: "PNG", hint: "Lossless" },
  { id: "avif", label: "AVIF", hint: "Smallest" },
];

const EVERYDAY_PRESETS: Array<{ id: string; label: string; desc: string; quality: number; lossless?: boolean }> = [
  { id: "small", label: "Smallest", desc: "Share fast", quality: 60 },
  { id: "balanced", label: "Balanced", desc: "Daily best", quality: 82 },
  { id: "sharp", label: "High", desc: "Crisp detail", quality: 92 },
  { id: "lossless", label: "Original", desc: "Lossless", quality: 100, lossless: true },
];

export function ControlRibbon() {
  const { settings, updateSettings, resetSettings, avifSupported } = useFlux();

  const qualityLabel = settings.lossless || settings.format === "png" ? "Lossless" : `${settings.quality}%`;
  const sliderPct = settings.lossless || settings.format === "png" ? 100 : ((settings.quality - 1) / 99) * 100;

  return (
    <section aria-label="Conversion settings" className="surface-card rounded-3xl p-4 sm:p-5">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
        {/* Format Picker */}
        <div className="space-y-2.5 lg:col-span-5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-sm font-semibold text-text-primary">
              <Tag className="h-4 w-4 text-cyan-accent" aria-hidden="true" />
              Save As
            </span>
            <span className="text-[11px] text-text-muted">Tap a format</span>
          </div>

          <div
            role="radiogroup"
            aria-label="Output image format"
            className="grid grid-cols-4 gap-1.5 rounded-2xl border border-border-subtle bg-surface-2 p-1"
          >
            {FORMATS.map((fmt) => {
              const active = settings.format === fmt.id;
              return (
                <button
                  key={fmt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => updateSettings({ format: fmt.id, lossless: fmt.id === "png" }, true)}
                  className={`flex min-h-12 flex-col items-center justify-center rounded-xl px-1.5 py-1.5 transition sm:min-h-11 ${
                    active
                      ? "bg-gradient-to-r from-indigo-accent to-cyan-accent text-white shadow-sm"
                      : "text-text-secondary hover:bg-surface-hover hover:text-text-primary"
                  }`}
                >
                  <span className="text-xs font-bold sm:text-[13px]">{fmt.label}</span>
                  <span className={`text-[10px] ${active ? "text-white/85" : "text-text-muted"}`}>
                    {fmt.hint}
                  </span>
                </button>
              );
            })}
          </div>
          {settings.format === "avif" && !avifSupported && (
            <p className="text-[11px] text-amber-text">
              This browser saves AVIF as WebP automatically.
            </p>
          )}
        </div>

        {/* Everyday Quality Presets */}
        <div className="space-y-2.5 lg:col-span-7">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-sm font-semibold text-text-primary">
              <Sparkles className="h-4 w-4 text-emerald-accent" aria-hidden="true" />
              Size &amp; Quality
            </span>
            <span className="rounded-full border border-cyan-accent/30 bg-cyan-accent/10 px-2.5 py-0.5 font-mono text-xs font-semibold text-cyan-accent">
              {qualityLabel}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {EVERYDAY_PRESETS.map((preset) => {
              const active = preset.lossless
                ? settings.lossless || settings.format === "png"
                : !settings.lossless && settings.format !== "png" && settings.quality === preset.quality;
              return (
                <button
                  key={preset.id}
                  type="button"
                  disabled={settings.format === "png" && !preset.lossless}
                  onClick={() =>
                    updateSettings(
                      { quality: preset.quality, lossless: Boolean(preset.lossless) },
                      true
                    )
                  }
                  className={`flex min-h-12 flex-col items-center justify-center rounded-xl border px-2 py-1.5 transition disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-11 ${
                    active
                      ? "border-cyan-accent/60 bg-cyan-accent/12 text-text-primary"
                      : "border-border-subtle bg-surface-2 text-text-secondary hover:border-border-hover hover:text-text-primary"
                  }`}
                >
                  <span className="text-xs font-semibold">{preset.label}</span>
                  <span className="text-[10px] text-text-muted">{preset.desc}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Progressive Disclosure: Fine-tune Slider & Options */}
      <details className="mt-4 rounded-2xl border border-border-subtle bg-surface-2/70">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-4 py-2 text-xs font-semibold text-text-strong">
          <span className="inline-flex items-center gap-2">
            <Sliders className="h-3.5 w-3.5 text-indigo-accent" aria-hidden="true" />
            Fine-tune quality &amp; privacy options
          </span>
          <ChevronDown className="h-4 w-4 text-text-muted" aria-hidden="true" />
        </summary>

        <div className="grid grid-cols-1 gap-4 border-t border-border-subtle p-4 lg:grid-cols-2">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="quality-range" className="text-xs font-medium text-text-strong">
                Custom Quality Slider
              </label>
              <span className="font-mono text-xs font-semibold text-cyan-accent">{qualityLabel}</span>
            </div>
            <input
              id="quality-range"
              type="range"
              min={1}
              max={100}
              step={1}
              disabled={settings.format === "png"}
              aria-valuetext={qualityLabel}
              value={settings.lossless || settings.format === "png" ? 100 : settings.quality}
              onChange={(e) => {
                updateSettings({ quality: Number(e.target.value), lossless: false }, true);
              }}
              style={{ "--slider-progress": `${sliderPct}%` } as React.CSSProperties}
              className="flux-slider disabled:cursor-not-allowed disabled:opacity-50"
            />
            <p className="text-[11px] leading-relaxed text-text-secondary">
              {FORMAT_HELPERS[settings.format]}
            </p>
          </div>

          <div className="space-y-2">
            <OptSwitch
              label="Auto Optimize (smart size balance)"
              checked={settings.autoOptimize}
              onChange={(checked) => updateSettings({ autoOptimize: checked }, true)}
            />
            <OptSwitch
              label="Keep camera info (EXIF)"
              checked={settings.preserveExif}
              onChange={(checked) => updateSettings({ preserveExif: checked }, true)}
            />
            <OptSwitch
              label="Keep original if file gets larger"
              checked={settings.keepOriginalIfLarger}
              onChange={(checked) => updateSettings({ keepOriginalIfLarger: checked }, true)}
            />
            <div className="pt-1">
              <button
                type="button"
                onClick={resetSettings}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-text-muted transition hover:bg-surface hover:text-text-primary"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset to defaults
              </button>
            </div>
          </div>
        </div>
      </details>
    </section>
  );
}

function OptSwitch({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="flex min-h-10 cursor-pointer items-center justify-between gap-3 rounded-xl px-2 py-1 transition hover:bg-surface">
      <span className="text-xs font-medium text-text-strong">{label}</span>
      <span className="relative inline-flex shrink-0 items-center">
        <input
          type="checkbox"
          role="switch"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="peer sr-only"
        />
        <span
          aria-hidden="true"
          className="h-6 w-10 rounded-full border border-border-hover bg-canvas transition peer-checked:border-cyan-accent peer-checked:bg-cyan-accent/25 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#06B6D4]"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-0.5 h-[18px] w-[18px] rounded-full bg-[#64748B] transition peer-checked:translate-x-[18px] peer-checked:bg-cyan-accent"
        />
      </span>
    </label>
  );
}
