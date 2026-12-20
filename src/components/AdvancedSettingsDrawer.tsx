"use client";

import { Cpu, FileCode2, Maximize2, RotateCcw, ShieldCheck, X } from "lucide-react";
import React, { useEffect, useRef } from "react";
import { useFlux } from "@/components/FluxProvider";

const NAMING_PRESETS = [
  { label: "Original name", value: "{name}" },
  { label: "Suffix _optimized", value: "{name}_optimized" },
  { label: "Prefix flux-", value: "flux-{name}" },
  { label: "Include format", value: "{name}-{format}" },
];

export function AdvancedSettingsDrawer() {
  const { settings, updateSettings, resetSettings, isSettingsOpen, setSettingsOpen } = useFlux();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const pointerDownOutsideRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isSettingsOpen) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isSettingsOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleClose = () => {
      dialog.returnValue = "";
      setSettingsOpen(false);
    };
    dialog.addEventListener("close", handleClose);

    // Fallback light-dismiss for browsers without <dialog closedby="any">
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const onDown = (e: PointerEvent) => {
      pointerDownOutsideRef.current = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pointerDownOutsideRef.current && isOutside(e) && dialog.open) {
        dialog.close();
      }
      pointerDownOutsideRef.current = false;
    };

    if (!("closedBy" in HTMLDialogElement.prototype)) {
      dialog.addEventListener("pointerdown", onDown);
      dialog.addEventListener("pointerup", onUp);
    }

    return () => {
      dialog.removeEventListener("close", handleClose);
      dialog.removeEventListener("pointerdown", onDown);
      dialog.removeEventListener("pointerup", onUp);
    };
  }, [setSettingsOpen]);

  return (
    <dialog
      ref={dialogRef}
      id="advanced-settings-drawer"
      aria-labelledby="advanced-settings-title"
      className="flux-drawer"
      {...({ closedby: "any" } as React.DialogHTMLAttributes<HTMLDialogElement>)}
    >
      <div className="flex items-center justify-between border-b border-[#1F2937] px-6 py-4">
        <div>
          <h1 id="advanced-settings-title" className="text-base font-semibold text-[#F8FAFC]">
            Advanced Settings
          </h1>
          <p className="text-xs text-[#94A3B8]">
            Applied locally across Web Worker encoding jobs
          </p>
        </div>
        <button
          type="button"
          onClick={() => setSettingsOpen(false)}
          aria-label="Close Advanced Settings"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#1F2937] bg-[#111827] text-[#94A3B8] transition hover:border-[#263248] hover:text-[#F8FAFC]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
        {/* Resize constraints */}
        <section className="space-y-3 rounded-xl border border-[#1F2937] bg-[#111827] p-4">
          <div className="flex items-center gap-2 text-sm font-medium text-[#F8FAFC]">
            <Maximize2 className="h-4 w-4 text-[#06B6D4]" aria-hidden="true" />
            Max Resize Constraints
          </div>
          <p className="text-xs text-[#94A3B8]">
            Optionally cap output dimensions (leave 0 for original resolution).
          </p>
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1.5 text-xs text-[#94A3B8]">
              <span>Max Width (px)</span>
              <input
                type="number"
                min={0}
                max={16000}
                step={1}
                value={settings.maxWidth || ""}
                placeholder="No limit"
                onChange={(e) => updateSettings({ maxWidth: Math.max(0, Number(e.target.value) || 0) }, true)}
                className="w-full rounded-lg border border-[#1F2937] bg-[#0F1624] px-3 py-2 font-mono text-sm text-[#F8FAFC] placeholder-[#64748B] transition hover:border-[#263248] focus:border-[#06B6D4]"
              />
            </label>
            <label className="space-y-1.5 text-xs text-[#94A3B8]">
              <span>Max Height (px)</span>
              <input
                type="number"
                min={0}
                max={16000}
                step={1}
                value={settings.maxHeight || ""}
                placeholder="No limit"
                onChange={(e) => updateSettings({ maxHeight: Math.max(0, Number(e.target.value) || 0) }, true)}
                className="w-full rounded-lg border border-[#1F2937] bg-[#0F1624] px-3 py-2 font-mono text-sm text-[#F8FAFC] placeholder-[#64748B] transition hover:border-[#263248] focus:border-[#06B6D4]"
              />
            </label>
          </div>
          <ToggleRow
            label="Maintain aspect ratio"
            description="Prevent stretching when constraining width or height."
            checked={settings.maintainAspect}
            onChange={(checked) => updateSettings({ maintainAspect: checked }, true)}
          />
        </section>

        {/* Color & Privacy Metadata */}
        <section className="space-y-3 rounded-xl border border-[#1F2937] bg-[#111827] p-4">
          <div className="flex items-center gap-2 text-sm font-medium text-[#F8FAFC]">
            <ShieldCheck className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
            Color Profile & Metadata Privacy
          </div>
          <ToggleRow
            label="Preserve ICC color profile"
            description="Retains embedded ICCP chunk inside WebP outputs when available."
            checked={settings.preserveIcc}
            onChange={(checked) => updateSettings({ preserveIcc: checked }, true)}
          />
          <ToggleRow
            label="Strip GPS / location EXIF"
            description="Neutralizes GPS IFD coordinates while retaining camera exposure data."
            checked={settings.stripGps}
            onChange={(checked) => updateSettings({ stripGps: checked }, true)}
          />
        </section>

        {/* Worker Concurrency */}
        <section className="space-y-3 rounded-xl border border-[#1F2937] bg-[#111827] p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-medium text-[#F8FAFC]">
              <Cpu className="h-4 w-4 text-[#6366F1]" aria-hidden="true" />
              Worker Thread Concurrency
            </div>
            <span className="font-mono text-xs font-semibold text-[#06B6D4]">
              {settings.concurrency} {settings.concurrency === 1 ? "worker" : "workers"}
            </span>
          </div>
          <input
            type="range"
            min={1}
            max={8}
            step={1}
            aria-label="Worker thread concurrency"
            aria-valuetext={`${settings.concurrency} parallel workers`}
            value={settings.concurrency}
            onChange={(e) => updateSettings({ concurrency: Number(e.target.value) })}
            style={
              {
                "--slider-progress": `${((settings.concurrency - 1) / 7) * 100}%`,
              } as React.CSSProperties
            }
            className="flux-slider"
          />
          <p className="text-xs text-[#64748B]">
            Parallel OffscreenCanvas Web Workers scaled to your device CPU cores.
          </p>
        </section>

        {/* Output Filename Pattern */}
        <section className="space-y-3 rounded-xl border border-[#1F2937] bg-[#111827] p-4">
          <div className="flex items-center gap-2 text-sm font-medium text-[#F8FAFC]">
            <FileCode2 className="h-4 w-4 text-[#06B6D4]" aria-hidden="true" />
            Output Filename Pattern
          </div>
          <div className="flex flex-wrap gap-1.5">
            {NAMING_PRESETS.map((p) => {
              const active = settings.filenamePattern === p.value;
              return (
                <button
                  key={p.value}
                  type="button"
                  onClick={() => updateSettings({ filenamePattern: p.value })}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                    active
                      ? "border-[#06B6D4]/50 bg-[#06B6D4]/15 text-[#F8FAFC]"
                      : "border-[#1F2937] bg-[#0F1624] text-[#94A3B8] hover:border-[#263248] hover:text-[#F8FAFC]"
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
          <label className="block space-y-1.5 text-xs text-[#94A3B8]">
            <span>Custom pattern (use <code className="font-mono text-[#06B6D4]">{"{name}"}</code> and <code className="font-mono text-[#06B6D4]">{"{format}"}</code>)</span>
            <input
              type="text"
              value={settings.filenamePattern}
              onChange={(e) => updateSettings({ filenamePattern: e.target.value })}
              placeholder="{name}_optimized"
              className="w-full rounded-lg border border-[#1F2937] bg-[#0F1624] px-3 py-2 font-mono text-sm text-[#F8FAFC] placeholder-[#64748B] transition hover:border-[#263248] focus:border-[#06B6D4]"
            />
          </label>
          <p className="font-mono text-[11px] text-[#64748B]">
            Preview:{" "}
            <span className="text-[#94A3B8]">
              {`${(settings.filenamePattern || "{name}")
                .replaceAll("{name}", "mountain-summit")
                .replaceAll("{format}", settings.format === "jpeg" ? "jpg" : settings.format)}.${
                settings.format === "jpeg" ? "jpg" : settings.format
              }`}
            </span>
          </p>
        </section>
      </div>

      <div className="flex items-center justify-between border-t border-[#1F2937] px-6 py-4">
        <button
          type="button"
          onClick={resetSettings}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#1F2937] bg-[#111827] px-3 py-2 text-xs font-medium text-[#94A3B8] transition hover:border-[#263248] hover:text-[#F8FAFC]"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Reset Defaults
        </button>
        <button
          type="button"
          onClick={() => setSettingsOpen(false)}
          className="btn-gradient rounded-lg px-4 py-2 text-xs font-semibold"
        >
          Done
        </button>
      </div>
    </dialog>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 pt-1">
      <div className="min-w-0">
        <div className="text-xs font-medium text-[#F8FAFC]">{label}</div>
        <div className="text-[11px] text-[#64748B]">{description}</div>
      </div>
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
