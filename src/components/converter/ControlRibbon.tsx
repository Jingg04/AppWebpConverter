"use client";

import { RotateCcw, Sliders, Sparkles, Tag } from "lucide-react";
import React from "react";
import { useFlux } from "@/components/FluxProvider";
import { FORMAT_HELPERS } from "@/data/formats";
import type { OutputFormat } from "@/types";

const FORMATS: Array<{ id: OutputFormat; label: string }> = [
  { id: "webp", label: "WebP" },
  { id: "png", label: "PNG" },
  { id: "jpeg", label: "JPEG" },
  { id: "avif", label: "AVIF" },
];

const QUALITY_PRESETS: Array<{ label: string; value: number; lossless?: boolean }> = [
  { label: "35%", value: 35 },
  { label: "60%", value: 60 },
  { label: "82%", value: 82 },
  { label: "92%", value: 92 },
  { label: "Lossless", value: 100, lossless: true },
];

export function ControlRibbon() {
  const { settings, updateSettings, resetSettings, avifSupported } = useFlux();

  const qualityLabel = settings.lossless || settings.format === "png" ? "Lossless" : `${settings.quality}%`;
  const sliderPct = settings.lossless || settings.format === "png" ? 100 : ((settings.quality - 1) / 99) * 100;

  return (
    <section
      aria-label="Conversion settings"
      className="grid grid-cols-1 gap-4 lg:grid-cols-3"
    >
      {/* Card A — Format */}
      <div className="flex flex-col justify-between rounded-2xl border border-[#1F2937] bg-[#111827] p-5">
        <div className="space-y-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#F8FAFC]">
              <Tag className="h-4 w-4 text-[#06B6D4]" aria-hidden="true" />
              Format
            </div>
            <span className="font-mono text-[11px] uppercase tracking-wider text-[#64748B]">
              Output Codec
            </span>
          </div>

          <div
            role="radiogroup"
            aria-label="Output image format"
            className="grid grid-cols-4 gap-1 rounded-xl border border-[#1F2937] bg-[#0F1624] p-1"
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
                  className={`rounded-lg px-2 py-2 text-xs font-semibold transition ${
                    active
                      ? "bg-gradient-to-r from-[#6366F1] to-[#06B6D4] text-white shadow-[0_2px_12px_-2px_rgba(99,102,241,0.55)]"
                      : "text-[#94A3B8] hover:bg-[#162033] hover:text-[#F8FAFC]"
                  }`}
                >
                  {fmt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-3.5 space-y-1">
          <p className="text-xs leading-relaxed text-[#94A3B8]">
            {FORMAT_HELPERS[settings.format]}
          </p>
          {settings.format === "avif" && !avifSupported && (
            <p className="text-[11px] text-amber-400">
              Note: This browser lacks native AVIF encoding; outputs will fall back to WebP.
            </p>
          )}
        </div>
      </div>

      {/* Card B — Quality */}
      <div className="flex flex-col justify-between rounded-2xl border border-[#1F2937] bg-[#111827] p-5">
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <label htmlFor="quality-range" className="flex items-center gap-2 text-sm font-semibold text-[#F8FAFC]">
              <Sliders className="h-4 w-4 text-[#6366F1]" aria-hidden="true" />
              Quality
            </label>
            <span className="rounded-md border border-[#06B6D4]/30 bg-[#06B6D4]/10 px-2 py-0.5 font-mono text-xs font-semibold text-[#06B6D4]">
              {qualityLabel}
            </span>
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
              const val = Number(e.target.value);
              updateSettings({ quality: val, lossless: false }, true);
            }}
            style={{ "--slider-progress": `${sliderPct}%` } as React.CSSProperties}
            className="flux-slider disabled:cursor-not-allowed disabled:opacity-50"
          />
        </div>

        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {QUALITY_PRESETS.map((preset) => {
            const active = preset.lossless
              ? settings.lossless || settings.format === "png"
              : !settings.lossless && settings.format !== "png" && settings.quality === preset.value;
            return (
              <button
                key={preset.label}
                type="button"
                disabled={settings.format === "png" && !preset.lossless}
                onClick={() =>
                  updateSettings(
                    {
                      quality: preset.value,
                      lossless: Boolean(preset.lossless),
                    },
                    true
                  )
                }
                className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${
                  active
                    ? "border-[#06B6D4]/55 bg-[#06B6D4]/15 text-[#F8FAFC]"
                    : "border-[#1F2937] bg-[#0F1624] text-[#94A3B8] hover:border-[#263248] hover:text-[#F8FAFC]"
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Card C — Optimization */}
      <div className="flex flex-col justify-between rounded-2xl border border-[#1F2937] bg-[#111827] p-5">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#F8FAFC]">
            <Sparkles className="h-4 w-4 text-[#06B6D4]" aria-hidden="true" />
            Optimization
          </div>
          <button
            type="button"
            onClick={resetSettings}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[#64748B] transition hover:bg-[#0F1624] hover:text-[#F8FAFC]"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            Reset
          </button>
        </div>

        <div className="space-y-2.5">
          <OptSwitch
            label="Auto Optimize"
            checked={settings.autoOptimize}
            onChange={(checked) => updateSettings({ autoOptimize: checked }, true)}
          />
          <OptSwitch
            label="Preserve EXIF"
            checked={settings.preserveExif}
            onChange={(checked) => updateSettings({ preserveExif: checked }, true)}
          />
          <OptSwitch
            label="Keep original if larger"
            checked={settings.keepOriginalIfLarger}
            onChange={(checked) => updateSettings({ keepOriginalIfLarger: checked }, true)}
          />
        </div>
      </div>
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
    <label className="flex cursor-pointer items-center justify-between rounded-lg border border-transparent px-1.5 py-0.5 transition hover:bg-[#0F1624]/80">
      <span className="text-xs font-medium text-[#CBD5E1]">{label}</span>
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
          className="h-5 w-9 rounded-full border border-[#263248] bg-[#0B0F19] transition peer-checked:border-[#06B6D4] peer-checked:bg-[#06B6D4]/25 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#06B6D4]"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-0.5 h-3.5 w-3.5 rounded-full bg-[#64748B] transition peer-checked:translate-x-4 peer-checked:bg-[#06B6D4]"
        />
      </span>
    </label>
  );
}
