"use client";

import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Film,
  Image as ImageIcon,
  Info,
  Layers,
  Menu,
  SlidersHorizontal,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import React, { useState } from "react";
import { AdvancedSettingsDrawer } from "@/components/AdvancedSettingsDrawer";
import { useFlux } from "@/components/FluxProvider";
import { APP_VERSION } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/", label: "Converter", icon: ImageIcon },
  { href: "/video", label: "Video", icon: Film },
  { href: "/formats", label: "Formats & History", icon: Layers },
  { href: "/docs", label: "Docs", icon: BookOpen },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { items, isProcessing, setSettingsOpen, clearQueue, toasts, dismissToast } = useFlux();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isActive = (href: string) => {
    if (href === "/") return pathname === "/";
    return pathname?.startsWith(href);
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#workspace-main"
        className="skip-link fixed left-3 top-3 z-[100] rounded-lg bg-[#6366F1] px-4 py-2 text-sm font-semibold text-white shadow-lg"
      >
        Skip to workspace
      </a>

      {/* Persistent Top Navigation Bar */}
      <header className="sticky top-0 z-40 border-b border-[#1F2937] bg-[#0B0F19]/90 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[1380px] items-center justify-between gap-3 px-4 sm:px-6">
          {/* Left: Logo + Center-Left Tabs */}
          <div className="flex min-w-0 items-center gap-5 lg:gap-7">
            <Link href="/" className="flex shrink-0 items-center gap-2.5 group">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-[#6366F1] to-[#06B6D4] shadow-[0_0_20px_-4px_rgba(99,102,241,0.65)] transition group-hover:scale-105">
                <Zap className="h-4.5 w-4.5 fill-white text-white" aria-hidden="true" />
              </span>
              <span className="flex items-center gap-2">
                <span className="text-[15px] font-bold tracking-tight text-[#F8FAFC]">
                  FluxWebP
                </span>
                <span className="rounded-md border border-[#06B6D4]/40 bg-[#06B6D4]/15 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wider text-[#06B6D4]">
                  PRO
                </span>
              </span>
            </Link>

            <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
              {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
                const active = isActive(href);
                return (
                  <Link
                    key={href}
                    href={href}
                    aria-current={active ? "page" : undefined}
                    className={`inline-flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                      active
                        ? "flux-nav-active border border-[#6366F1]/40 bg-[#6366F1]/15 text-[#F8FAFC]"
                        : "border border-transparent text-[#94A3B8] hover:bg-[#111827] hover:text-[#F8FAFC]"
                    }`}
                  >
                    {active ? (
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 rounded-full bg-[#06B6D4] shadow-[0_0_8px_#06B6D4]"
                      />
                    ) : (
                      <Icon className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />
                    )}
                    {label}
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Right Utility Controls */}
          <div className="flex shrink-0 items-center gap-2">
            {/* Live status pill */}
            <div
              role="status"
              aria-live="polite"
              className={`hidden items-center gap-2 rounded-full border px-2.5 py-1 text-xs font-medium sm:inline-flex ${
                isProcessing
                  ? "border-[#06B6D4]/40 bg-[#06B6D4]/10 text-[#06B6D4]"
                  : "border-[#10B981]/30 bg-[#10B981]/10 text-[#10B981]"
              }`}
            >
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${
                  isProcessing ? "animate-pulse bg-[#06B6D4]" : "bg-[#10B981]"
                }`}
              />
              {isProcessing ? "Processing..." : "Ready"}
            </div>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#1F2937] bg-[#111827] px-2.5 py-1.5 text-xs font-medium text-[#F8FAFC] transition hover:border-[#263248] hover:bg-[#172033]"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#06B6D4]" aria-hidden="true" />
              <span className="hidden lg:inline">Advanced Settings</span>
              <span className="lg:hidden sr-only sm:not-sr-only">Settings</span>
            </button>

            <button
              type="button"
              onClick={clearQueue}
              disabled={items.length === 0}
              className="hidden items-center gap-1.5 rounded-lg border border-[#1F2937] bg-[#111827] px-2.5 py-1.5 text-xs font-medium text-[#94A3B8] transition hover:border-[#263248] hover:text-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-40 sm:inline-flex"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden xl:inline">Clear Queue</span>
            </button>

            <span className="hidden rounded-md border border-[#1F2937] bg-[#0F1624] px-2 py-1 font-mono text-[11px] text-[#64748B] xl:inline-flex">
              {APP_VERSION}
            </span>

            {/* Mobile Nav Menu Trigger */}
            <button
              type="button"
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#1F2937] bg-[#111827] text-[#F8FAFC] md:hidden"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Dropdown Navigation */}
        {mobileMenuOpen && (
          <nav
            aria-label="Mobile navigation"
            className="border-t border-[#1F2937] bg-[#0F1624] px-4 py-3 md:hidden"
          >
            <div className="grid gap-1">
              {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
                const active = isActive(href);
                return (
                  <Link
                    key={href}
                    href={href}
                    aria-current={active ? "page" : undefined}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                      active
                        ? "border border-[#6366F1]/40 bg-[#6366F1]/15 text-[#F8FAFC]"
                        : "text-[#94A3B8] hover:bg-[#111827] hover:text-[#F8FAFC]"
                    }`}
                  >
                    <Icon className="h-4 w-4 text-[#06B6D4]" aria-hidden="true" />
                    {label}
                  </Link>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  clearQueue();
                  setMobileMenuOpen(false);
                }}
                disabled={items.length === 0}
                className="mt-1 flex items-center gap-2.5 rounded-lg border border-[#1F2937] bg-[#111827] px-3 py-2 text-left text-xs font-medium text-[#94A3B8] disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Clear Queue ({items.length})
              </button>
            </div>
          </nav>
        )}
      </header>

      {/* Main Content */}
      <main id="workspace-main" tabIndex={-1} className="mx-auto w-full max-w-[1380px] flex-1 px-4 py-6 sm:px-6">
        {children}
      </main>

      {/* Persistent Bottom Status Bar */}
      <footer className="sticky bottom-0 z-30 border-t border-[#1F2937] bg-[#0B0F19]/92 backdrop-blur-lg">
        <div className="mx-auto flex max-w-[1380px] flex-wrap items-center justify-center gap-x-2.5 gap-y-1 px-4 py-2 font-mono text-[11px] text-[#64748B] sm:px-6">
          <span className="inline-flex items-center gap-1.5 text-[#94A3B8]">
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-full ${isProcessing ? "animate-pulse bg-[#06B6D4]" : "bg-[#10B981]"}`}
            />
            {items.length} {items.length === 1 ? "file" : "files"} queued
          </span>
          <span aria-hidden="true">•</span>
          <span>Client-Side WebAssembly</span>
          <span aria-hidden="true">•</span>
          <span>Privacy Guaranteed (No data leaves your device)</span>
          <span aria-hidden="true">•</span>
          <span className="text-[#94A3B8]">{APP_VERSION}</span>
        </div>
      </footer>

      {/* Advanced Settings Slide-Over Drawer */}
      <AdvancedSettingsDrawer />

      {/* Toast Stack */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          aria-atomic="false"
          className="pointer-events-none fixed bottom-12 right-4 z-50 flex max-w-sm flex-col gap-2 sm:right-6"
        >
          {toasts.map((t) => {
            const Icon =
              t.tone === "success"
                ? CheckCircle2
                : t.tone === "error" || t.tone === "warning"
                ? AlertCircle
                : Info;
            const toneClass =
              t.tone === "success"
                ? "border-[#10B981]/40 text-[#F8FAFC]"
                : t.tone === "error"
                ? "border-rose-500/40 text-[#F8FAFC]"
                : t.tone === "warning"
                ? "border-amber-500/40 text-[#F8FAFC]"
                : "border-[#06B6D4]/40 text-[#F8FAFC]";
            const iconColor =
              t.tone === "success"
                ? "text-[#10B981]"
                : t.tone === "error"
                ? "text-rose-400"
                : t.tone === "warning"
                ? "text-amber-400"
                : "text-[#06B6D4]";

            return (
              <div
                key={t.id}
                className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border bg-[#111827]/95 px-3.5 py-2.5 text-xs shadow-2xl backdrop-blur-md ${toneClass}`}
              >
                <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} aria-hidden="true" />
                <span className="flex-1 leading-relaxed">{t.message}</span>
                <button
                  type="button"
                  onClick={() => dismissToast(t.id)}
                  aria-label="Dismiss notification"
                  className="text-[#64748B] hover:text-[#F8FAFC]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
