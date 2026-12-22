"use client";

import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Film,
  Image as ImageIcon,
  Info,
  Layers,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import React from "react";
import { AdvancedSettingsDrawer } from "@/components/AdvancedSettingsDrawer";
import { useFlux } from "@/components/FluxProvider";
import { LuckyLogo } from "@/components/LuckyLogo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { APP_VERSION } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/", label: "Images", desktopLabel: "Images", icon: ImageIcon },
  { href: "/video", label: "Video", desktopLabel: "Video", icon: Film },
  { href: "/formats", label: "Library", desktopLabel: "Library", icon: Layers },
  { href: "/docs", label: "Help", desktopLabel: "Help", icon: BookOpen },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { items, isProcessing, setSettingsOpen, toasts, dismissToast } = useFlux();

  const isActive = (href: string) => {
    if (href === "/") return pathname === "/";
    return Boolean(pathname?.startsWith(href));
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#workspace-main"
        className="skip-link fixed left-3 top-3 z-[100] rounded-xl bg-indigo-accent px-4 py-2.5 text-sm font-semibold text-white shadow-lg"
      >
        Skip to workspace
      </a>

      {/* Clean Persistent Top Header (Desktop tabs + compact mobile utility bar) */}
      <header className="safe-top-bar sticky top-0 z-40 border-b border-border-subtle bg-[var(--bg-header)] backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-[1280px] items-center justify-between gap-2 px-3 sm:h-16 sm:px-6">
          {/* Brand */}
          <div className="flex min-w-0 items-center gap-6">
            <Link href="/" className="group flex min-h-11 shrink-0 items-center gap-2.5">
              <LuckyLogo className="h-8 w-8 shrink-0 rounded-[9px] shadow-[0_0_18px_-4px_rgba(16,185,129,0.5)] transition group-hover:scale-105" />
              <span className="flex items-center gap-1.5 whitespace-nowrap">
                <span className="text-[15px] font-bold tracking-tight text-text-primary sm:text-base">
                  Lucky
                </span>
                <span className="rounded-md border border-emerald-accent/35 bg-emerald-accent/12 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-accent">
                  Convertor
                </span>
              </span>
            </Link>

            {/* Desktop Primary Navigation */}
            <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
              {NAV_ITEMS.map(({ href, desktopLabel, icon: Icon }) => {
                const active = isActive(href);
                return (
                  <Link
                    key={href}
                    href={href}
                    aria-current={active ? "page" : undefined}
                    className={`inline-flex min-h-9 items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-1.5 text-sm font-medium transition ${
                      active
                        ? "flux-nav-active border border-indigo-accent/35 bg-indigo-accent/12 text-text-primary"
                        : "border border-transparent text-text-secondary hover:bg-surface-2 hover:text-text-primary"
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 ${active ? "text-cyan-accent" : "opacity-75"}`}
                      aria-hidden="true"
                    />
                    {desktopLabel}
                    {href === "/" && items.length > 0 && (
                      <span className="rounded-full bg-cyan-accent/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-cyan-accent">
                        {items.length}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Right Utilities */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {/* Compact Status Indicator */}
            <div
              role="status"
              aria-live="polite"
              className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium lg:inline-flex ${
                isProcessing
                  ? "border-cyan-accent/40 bg-cyan-accent/10 text-cyan-accent"
                  : "border-emerald-accent/30 bg-emerald-accent/10 text-emerald-accent"
              }`}
            >
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${
                  isProcessing ? "animate-pulse bg-cyan-accent" : "bg-emerald-accent"
                }`}
              />
              {isProcessing ? "Working…" : "Private"}
            </div>

            <ThemeToggle />

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Open advanced settings"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border-subtle bg-surface text-text-primary transition hover:border-border-hover hover:bg-surface-hover sm:h-9 sm:w-auto sm:gap-1.5 sm:px-3 sm:text-xs sm:font-medium"
            >
              <SlidersHorizontal className="h-4 w-4 text-cyan-accent sm:h-3.5 sm:w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Settings</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content (padded at bottom on mobile so bottom tab bar never overlaps) */}
      <main
        id="workspace-main"
        tabIndex={-1}
        className="mx-auto w-full max-w-[1280px] flex-1 px-3.5 pb-28 pt-4 sm:px-6 sm:pt-6 md:pb-10"
      >
        {children}
      </main>

      {/* Quiet, Non-Sticky Desktop Footer */}
      <footer className="hidden border-t border-border-subtle bg-[var(--bg-footer)] md:block">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-2 px-6 py-4 text-xs text-text-muted">
          <div className="inline-flex items-center gap-2 text-text-secondary">
            <ShieldCheck className="h-4 w-4 text-emerald-accent" aria-hidden="true" />
            <span>100% private on your device • Files are never uploaded to any server</span>
          </div>
          <div className="inline-flex items-center gap-3 font-mono text-[11px]">
            <span>
              {items.length} {items.length === 1 ? "file" : "files"} in queue
            </span>
            <span aria-hidden="true">•</span>
            <span>{APP_VERSION}</span>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Tab Navigation (thumb-friendly, safe-area padded) */}
      <nav
        aria-label="Mobile navigation"
        className="mobile-bottom-nav fixed inset-x-0 bottom-0 z-40 border-t border-border-subtle bg-[var(--bg-header)] backdrop-blur-xl md:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-4 gap-1 pt-1.5">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const active = isActive(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={`relative flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-[11px] font-medium transition ${
                  active
                    ? "bg-indigo-accent/12 text-text-primary"
                    : "text-text-secondary active:bg-surface-2"
                }`}
              >
                <span className="relative inline-flex">
                  <Icon
                    className={`h-5 w-5 ${active ? "text-cyan-accent" : "text-text-muted"}`}
                    aria-hidden="true"
                  />
                  {href === "/" && items.length > 0 && (
                    <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-cyan-accent px-1 font-mono text-[9px] font-bold text-[#041016]">
                      {items.length > 9 ? "9+" : items.length}
                    </span>
                  )}
                </span>
                <span className={active ? "font-semibold" : ""}>{label}</span>
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Advanced Settings Slide-Over Drawer */}
      <AdvancedSettingsDrawer />

      {/* Toast Stack (positioned cleanly above mobile bottom bar) */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          aria-atomic="false"
          className="pointer-events-none fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] z-50 flex flex-col gap-2 sm:inset-x-auto sm:right-6 sm:w-full sm:max-w-sm md:bottom-6"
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
                ? "border-emerald-accent/40 text-text-primary"
                : t.tone === "error"
                ? "border-rose-500/40 text-text-primary"
                : t.tone === "warning"
                ? "border-amber-500/40 text-text-primary"
                : "border-cyan-accent/40 text-text-primary";
            const iconColor =
              t.tone === "success"
                ? "text-emerald-accent"
                : t.tone === "error"
                ? "text-rose-text"
                : t.tone === "warning"
                ? "text-amber-text"
                : "text-cyan-accent";

            return (
              <div
                key={t.id}
                className={`pointer-events-auto flex items-start gap-2.5 rounded-2xl border bg-surface/95 px-4 py-3 text-xs shadow-2xl backdrop-blur-md ${toneClass}`}
              >
                <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} aria-hidden="true" />
                <span className="flex-1 leading-relaxed">{t.message}</span>
                <button
                  type="button"
                  onClick={() => dismissToast(t.id)}
                  aria-label="Dismiss notification"
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-text-muted hover:bg-surface-2 hover:text-text-primary"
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
