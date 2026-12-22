"use client";

import { Cpu, FileCode2, Maximize2, RotateCcw, ShieldCheck, X } from "lucide-react";
import React, { useEffect, useRef } from "react";
import { useFlux } from "@/components/FluxProvider";

const NAMING_PRESETS = [
  { label: "Original name", value: "{name}" },
  { label: "Suffix _optimized", value: "{name}_optimized" },
  { label: "Prefix lucky-", value: "lucky-{name}" },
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
      <div className="flex items-center justify-between border-b border-border-subtle px-6 py-4">
        <div>
          <h1 id="advanced-settings-title" className="text-base font-semibold text-text-primary">
            Advanced Settings
          </h1>
          <p className="text-xs text-text-secondary">
            Applied locally across Web Worker encoding jobs
          </p>
        </div>
        <button
          type="button"
          onClick={() => setSettingsOpen(false)}
          aria-label="Close Advanced Settings"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border-subtle bg-surface text-text-secondary transition hover:border-border-hover hover:text-text-primary"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
        {/* Resize constraints */}
        <section className="space-y-3 rounded-xl border border-border-subtle bg-surface p-4">
          <div className="flex items-center gap-2 text-sm font-medium text-text-primary">
            <Maximize2 className="h-4 w-4 text-cyan-accent" aria-hidden="true" />
            Max Resize Constraints
          </div>
          <p className="text-xs text-text-secondary">
            Optionally cap output dimensions (leave 0 for original resolution).
          </p>
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1.5 text-xs text-text-secondary">
              <span>Max Width (px)</span>
              <input
                type="number"
                min={0}
                max={16000}
                step={1}
                value={settings.maxWidth || ""}
                placeholder="No limit"
                onChange={(e) => updateSettings({ maxWidth: Math.max(0, Number(e.target.value) || 0) }, true)}
                className="w-full rounded-lg border border-border-subtle bg-surface-2 px-3 py-2 font-mono text-sm text-text-primary placeholder-text-muted transition hover:border-border-hover focus:border-cyan-accent"
              />
            </label>
            <label className="space-y-1.5 text-xs text-text-secondary">
              <span>Max Height (px)</span>
              <input
                type="number"
                min={0}
                max={16000}
                step={1}
                value={settings.maxHeight || ""}
                placeholder="No limit"
                onChange={(e) => updateSettings({ maxHeight: Math.max(0, Number(e.target.value) || 0) }, true)}
                className="w-full rounded-lg border border-border-subtle bg-surface-2 px-3 py-2 font-mono text-sm text-text-primary placeholder-text-muted transition hover:border-border-hover focus:border-cyan-accent"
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
        <section className="space-y-3 rounded-xl border border-border-subtle bg-surface p-4">
          <div className="flex items-center gap-2 text-sm font-medium text-text-primary">
            <ShieldCheck className="h-4 w-4 text-emerald-accent" aria-hidden="true" />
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
        <section className="space-y-3 rounded-xl border border-border-subtle bg-surface p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-medium text-text-primary">
              <Cpu className="h-4 w-4 text-indigo-accent" aria-hidden="true" />
              Worker Thread Concurrency
            </div>
            <span className="font-mono text-xs font-semibold text-cyan-accent">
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
          <p className="text-xs text-text-muted">
            Parallel OffscreenCanvas Web Workers scaled to your device CPU cores.
          </p>
        </section>

        {/* Output Filename Pattern */}
        <section className="space-y-3 rounded-xl border border-border-subtle bg-surface p-4">
          <div className="flex items-center gap-2 text-sm font-medium text-text-primary">
            <FileCode2 className="h-4 w-4 text-cyan-accent" aria-hidden="true" />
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
                      ? "border-cyan-accent/50 bg-cyan-accent/15 text-text-primary"
                      : "border-border-subtle bg-surface-2 text-text-secondary hover:border-border-hover hover:text-text-primary"
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
          <label className="block space-y-1.5 text-xs text-text-secondary">
            <span>Custom pattern (use <code className="font-mono text-cyan-accent">{"{name}"}</code> and <code className="font-mono text-cyan-accent">{"{format}"}</code>)</span>
            <input
              type="text"
              value={settings.filenamePattern}
              onChange={(e) => updateSettings({ filenamePattern: e.target.value })}
              placeholder="{name}_optimized"
              className="w-full rounded-lg border border-border-subtle bg-surface-2 px-3 py-2 font-mono text-sm text-text-primary placeholder-text-muted transition hover:border-border-hover focus:border-cyan-accent"
            />
          </label>
          <p className="font-mono text-[11px] text-text-muted">
            Preview:{" "}
            <span className="text-text-secondary">
              {`${(settings.filenamePattern || "{name}")
                .replaceAll("{name}", "mountain-summit")
                .replaceAll("{format}", settings.format === "jpeg" ? "jpg" : settings.format)}.${
                settings.format === "jpeg" ? "jpg" : settings.format
              }`}
            </span>
          </p>
        </section>
      </div>

      <div className="flex items-center justify-between border-t border-border-subtle px-6 py-4">
        <button
          type="button"
          onClick={resetSettings}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-surface px-3 py-2 text-xs font-medium text-text-secondary transition hover:border-border-hover hover:text-text-primary"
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
        <div className="text-xs font-medium text-text-primary">{label}</div>
        <div className="text-[11px] text-text-muted">{description}</div>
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
          className="h-5 w-9 rounded-full border border-border-hover bg-canvas transition peer-checked:border-cyan-accent peer-checked:bg-cyan-accent/25 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#06B6D4]"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-0.5 h-3.5 w-3.5 rounded-full bg-[#64748B] transition peer-checked:translate-x-4 peer-checked:bg-cyan-accent"
        />
      </span>
    </label>
  );
}
