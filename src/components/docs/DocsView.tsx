"use client";

import {
  ArrowRight,
  BookOpen,
  Camera,
  ChevronDown,
  Cpu,
  Gauge,
  MemoryStick,
  ShieldCheck,
  TrendingDown,
  X,
} from "lucide-react";
import React, { useEffect, useRef, useState } from "react";
import { FAQ_ITEMS, LEARNING_GUIDES, type GuideArticle } from "@/data/docs";

export function DocsView() {
  const [activeGuide, setActiveGuide] = useState<GuideArticle | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (activeGuide && !dialog.open) dialog.showModal();
    if (!activeGuide && dialog.open) dialog.close();
  }, [activeGuide]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const onClose = () => {
      dialog.returnValue = "";
      setActiveGuide(null);
    };
    dialog.addEventListener("close", onClose);
    return () => dialog.removeEventListener("close", onClose);
  }, []);

  return (
    <div className="space-y-7">
      {/* 1. Header & Zero-Trust Architecture */}
      <section className="space-y-5">
        <div className="rounded-2xl border border-[#1F2937] bg-[#111827] px-6 py-7 sm:px-8">
          <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#06B6D4]">
            Docs &amp; Resources
          </div>
          <h1 className="mt-2 max-w-3xl text-2xl font-bold tracking-tight text-[#F8FAFC] sm:text-3xl">
            Zero-Trust Architecture, Learning Center &amp; Knowledge Base
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-[#94A3B8]">
            100% on-device image processing. Zero server uploads. Complete client-side privacy.
          </p>
          <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-[#10B981]/30 bg-[#10B981]/10 px-3 py-1 font-mono text-xs font-medium text-[#10B981]">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Private By Design. 100% On-Device Processing.
          </div>
        </div>

        {/* 3 Privacy Pillar Cards */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <PillarCard
            icon={<ShieldCheck className="h-5 w-5 text-[#10B981]" aria-hidden="true" />}
            title="Zero Server Uploads"
            description="Every decode, resize, EXIF scrub, and encode runs inside a sandboxed WebAssembly & Canvas 2D runtime. Files never leave the browser."
            badge="100% Client-Side"
          />
          <PillarCard
            icon={<MemoryStick className="h-5 w-5 text-[#06B6D4]" aria-hidden="true" />}
            title="Instant Memory Cleanup"
            description="Object URLs and temporary ArrayBuffers are immediately revoked on completion or removal to prevent leaks during large batches."
            badge="Zero Retained Data"
          />
          <PillarCard
            icon={<Camera className="h-5 w-5 text-[#6366F1]" aria-hidden="true" />}
            title="Camera RAW ISP Extraction"
            description="Full-resolution RAW previews across ARW, CR2/CR3, NEF, DNG, RAF, and 10 more mounts are extracted locally in milliseconds without cloud rendering."
            badge="Local RAW ISP"
          />
        </div>
      </section>

      {/* 2. Workflow & Performance Impact (2-Column Balanced Row) */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Card — Simple 3-Step Workflow */}
        <div className="rounded-2xl border border-[#1F2937] bg-[#111827] p-6 lg:col-span-5">
          <h2 className="text-base font-bold text-[#F8FAFC]">Simple 3-Step Workflow</h2>
          <p className="mt-1 text-xs text-[#94A3B8]">
            Engineered for photographers, frontend engineers, and studio teams.
          </p>

          <ol className="mt-5 space-y-4">
            <WorkflowStep
              num="01"
              title="Upload Image Files"
              description="Drag & drop individual files or entire folders across 32+ RAW, design, vector, and web formats."
            />
            <WorkflowStep
              num="02"
              title="Select Quality & Geometry"
              description="Choose WebP, PNG, JPEG, or AVIF, dial the 1–100% slider or Lossless, and tune optional constraints & EXIF rules."
            />
            <WorkflowStep
              num="03"
              title="Convert & Batch Download"
              description="Verify quality with the split-screen Compare Inspector, then download individually or export a sanitized ZIP archive."
            />
          </ol>
        </div>

        {/* Right Grid — 3 Performance Cards */}
        <div className="grid grid-cols-1 gap-4 lg:col-span-7">
          <PerformanceCard
            icon={<TrendingDown className="h-5 w-5 text-[#10B981]" aria-hidden="true" />}
            metric="25–35% Smaller Than JPEG"
            detail="Delivers ~26% smaller lossless output versus PNG and 25–34% smaller lossy files versus JPEG at equal SSIM perceptual quality."
          />
          <PerformanceCard
            icon={<Gauge className="h-5 w-5 text-[#06B6D4]" aria-hidden="true" />}
            metric="Boost Core Web Vitals (LCP)"
            detail="Lighter hero assets accelerate Largest Contentful Paint, cut mobile bounce rates, and improve organic SERP rankings."
          />
          <PerformanceCard
            icon={<Cpu className="h-5 w-5 text-[#6366F1]" aria-hidden="true" />}
            metric="Multi-Threaded Web Workers"
            detail="Parallel batch encoding scaled to your device CPU cores with zero daily quotas and a responsive 60fps workspace UI."
          />
        </div>
      </section>

      {/* 3. Learning Center & Knowledge Base (2-Column Bottom Split) */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Column — Learning Center */}
        <div className="space-y-4 lg:col-span-6">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4.5 w-4.5 text-[#06B6D4]" aria-hidden="true" />
            <h2 className="text-base font-bold text-[#F8FAFC]">
              Learning Center • Image Optimization Guides
            </h2>
          </div>

          <div className="space-y-3">
            {LEARNING_GUIDES.map((guide) => (
              <article
                key={guide.id}
                className="group rounded-2xl border border-[#1F2937] bg-[#111827] p-5 transition hover:border-[#263248]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-semibold tracking-wider text-[#06B6D4]">
                    {guide.eyebrow}
                  </span>
                  <span className="font-mono text-[11px] text-[#64748B]">
                    {guide.readTime}
                  </span>
                </div>
                <h3 className="mt-2 text-sm font-semibold text-[#F8FAFC]">
                  {guide.title}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#94A3B8]">
                  {guide.summary}
                </p>
                <button
                  type="button"
                  onClick={() => setActiveGuide(guide)}
                  className="mt-3.5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#06B6D4] transition hover:text-[#22D3EE]"
                >
                  Read Guide
                  <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" aria-hidden="true" />
                </button>
              </article>
            ))}
          </div>
        </div>

        {/* Right Column — Knowledge Base FAQ Accordion */}
        <div className="flux-faq space-y-4 lg:col-span-6">
          <h2 id="faq-heading" className="text-base font-bold text-[#F8FAFC]">
            Knowledge Base • Frequently Asked Questions
          </h2>

          <div className="space-y-2.5">
            {FAQ_ITEMS.map((item) => (
              <details
                key={item.question}
                className="rounded-xl border border-[#1F2937] bg-[#111827] px-5 py-3.5 transition open:border-[#263248]"
              >
                <summary className="flex items-center justify-between gap-3 text-sm font-medium text-[#F8FAFC]">
                  <span>{item.question}</span>
                  <ChevronDown
                    className="faq-chevron h-4 w-4 shrink-0 text-[#06B6D4]"
                    aria-hidden="true"
                  />
                </summary>
                <p className="mt-3 border-t border-[#1F2937] pt-3 text-xs leading-relaxed text-[#94A3B8]">
                  {item.answer}
                </p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Native <dialog> Reader Modal for Learning Center Guides */}
      <dialog
        ref={dialogRef}
        aria-labelledby="guide-modal-title"
        className="flux-guide-modal"
        {...({ closedby: "any" } as React.DialogHTMLAttributes<HTMLDialogElement>)}
      >
        {activeGuide && (
          <>
            <div className="flex items-start justify-between gap-4 border-b border-[#1F2937] px-6 py-4">
              <div>
                <div className="font-mono text-[10px] font-semibold tracking-wider text-[#06B6D4]">
                  {activeGuide.eyebrow} • {activeGuide.readTime}
                </div>
                <h1 id="guide-modal-title" className="mt-1 text-lg font-bold text-[#F8FAFC]">
                  {activeGuide.title}
                </h1>
              </div>
              <button
                type="button"
                aria-label="Close guide"
                onClick={() => setActiveGuide(null)}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#1F2937] bg-[#0F1624] text-[#94A3B8] hover:text-[#F8FAFC]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5 text-sm leading-relaxed text-[#CBD5E1]">
              {activeGuide.sections.map((sec) => (
                <section key={sec.heading} className="space-y-2.5">
                  <h2 className="text-sm font-semibold text-[#F8FAFC]">{sec.heading}</h2>
                  {sec.paragraphs.map((p) => (
                    <p key={p} className="text-xs leading-relaxed text-[#94A3B8]">
                      {p}
                    </p>
                  ))}
                  {sec.bullets && (
                    <ul className="space-y-1.5 pl-4 text-xs text-[#CBD5E1] list-disc">
                      {sec.bullets.map((b) => (
                        <li key={b}>{b}</li>
                      ))}
                    </ul>
                  )}
                </section>
              ))}
            </div>

            <div className="flex justify-end border-t border-[#1F2937] px-6 py-3.5">
              <button
                type="button"
                onClick={() => setActiveGuide(null)}
                className="btn-gradient rounded-lg px-4 py-2 text-xs font-semibold"
              >
                Close Guide
              </button>
            </div>
          </>
        )}
      </dialog>
    </div>
  );
}

function PillarCard({
  icon,
  title,
  description,
  badge,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  badge: string;
}) {
  return (
    <article className="flex flex-col justify-between rounded-2xl border border-[#1F2937] bg-[#111827] p-5">
      <div>
        <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#1F2937] bg-[#0F1624]">
          {icon}
        </div>
        <h2 className="mt-3.5 text-sm font-semibold text-[#F8FAFC]">{title}</h2>
        <p className="mt-1.5 text-xs leading-relaxed text-[#94A3B8]">{description}</p>
      </div>
      <div className="mt-4">
        <span className="emerald-badge inline-flex rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold">
          {badge}
        </span>
      </div>
    </article>
  );
}

function WorkflowStep({
  num,
  title,
  description,
}: {
  num: string;
  title: string;
  description: string;
}) {
  return (
    <li className="flex gap-3.5">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#6366F1]/40 bg-[#6366F1]/15 font-mono text-xs font-bold text-[#06B6D4]">
        {num}
      </span>
      <div>
        <h3 className="text-sm font-semibold text-[#F8FAFC]">{title}</h3>
        <p className="mt-0.5 text-xs leading-relaxed text-[#94A3B8]">{description}</p>
      </div>
    </li>
  );
}

function PerformanceCard({
  icon,
  metric,
  detail,
}: {
  icon: React.ReactNode;
  metric: string;
  detail: string;
}) {
  return (
    <article className="flex items-start gap-4 rounded-2xl border border-[#1F2937] bg-[#111827] p-5">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#1F2937] bg-[#0F1624]">
        {icon}
      </div>
      <div>
        <h3 className="text-sm font-semibold text-[#F8FAFC]">{metric}</h3>
        <p className="mt-1 text-xs leading-relaxed text-[#94A3B8]">{detail}</p>
      </div>
    </article>
  );
}
