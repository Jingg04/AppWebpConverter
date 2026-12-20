import { ArrowRight, Film } from "lucide-react";
import Link from "next/link";

export function HandBrakeBanner() {
  return (
    <section
      aria-label="HandBrake Video Engine quick launch"
      className="relative overflow-hidden rounded-2xl border border-[#1F2937] bg-[#111827] px-5 py-4 shadow-[0_8px_30px_-14px_rgba(0,0,0,0.65)]"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-20 -top-20 h-44 w-44 rounded-full bg-[#6366F1]/12 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-16 -bottom-24 h-48 w-48 rounded-full bg-[#06B6D4]/10 blur-3xl"
      />

      <div className="relative flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="flex items-start gap-3.5 sm:items-center">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#06B6D4]/30 bg-gradient-to-br from-[#6366F1]/25 to-[#06B6D4]/20 text-[#06B6D4]">
            <Film className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[15px] font-semibold text-[#F8FAFC]">
                HandBrake Video Engine
              </h2>
              <span className="inline-flex items-center rounded-full border border-[#06B6D4]/35 bg-[#06B6D4]/12 px-2.5 py-0.5 font-mono text-[11px] font-medium text-[#06B6D4]">
                1–2GB MP4 to Under 100MB WebM VP9
              </span>
            </div>
            <p className="text-xs text-[#94A3B8] sm:text-[13px]">
              Transcode high-res video right inside your browser using client-side WebAssembly.
            </p>
          </div>
        </div>

        <Link
          href="/video"
          className="btn-gradient inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 py-2.5 text-sm font-semibold"
        >
          Launch HandBrake Video
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
