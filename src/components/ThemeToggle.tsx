"use client";

import { Moon, Sun } from "lucide-react";
import React, { useEffect } from "react";

const STORAGE_KEY = "color-scheme";

function getSystemScheme(): "light" | "dark" {
  if (typeof window === "undefined") return "dark";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function getEffectiveScheme(): "light" | "dark" {
  if (typeof document === "undefined") return "dark";
  const meta = document.querySelector('meta[name="color-scheme"]');
  const content = meta?.getAttribute("content");
  if (content === "light" || content === "dark") return content;
  return getSystemScheme();
}

function applyMetaScheme(value: "light" | "dark" | "light dark") {
  let meta = document.querySelector('meta[name="color-scheme"]');
  if (!meta) {
    meta = document.createElement("meta");
    meta.setAttribute("name", "color-scheme");
    document.head.appendChild(meta);
  }
  meta.setAttribute("content", value);
}

/**
 * Two-state light/dark toggle backed by <meta name="color-scheme"> ("light dark" | "light" | "dark").
 * Stores an explicit override in localStorage only when it differs from the current OS preference;
 * toggling back to match the OS removes the override so the site follows the system again.
 */
export function ThemeToggle() {
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY) return;
      const val = e.newValue;
      applyMetaScheme(val === "light" || val === "dark" ? val : "light dark");
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const handleToggle = () => {
    const current = getEffectiveScheme();
    const target: "light" | "dark" = current === "dark" ? "light" : "dark";
    const system = getSystemScheme();

    if (target === system) {
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        // Ignore storage errors (e.g. blocked site data)
      }
      applyMetaScheme("light dark");
    } else {
      try {
        localStorage.setItem(STORAGE_KEY, target);
      } catch {
        // Ignore storage errors; still apply visually
      }
      applyMetaScheme(target);
    }
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      title="Toggle light and dark theme"
      className="theme-toggle inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-surface text-text-primary transition hover:border-border-hover hover:bg-surface-hover sm:h-auto sm:w-auto sm:gap-1.5 sm:px-2.5 sm:py-1.5 sm:text-xs sm:font-medium"
    >
      <span className="when-dark items-center gap-1.5">
        <Sun className="h-3.5 w-3.5 text-amber-text" aria-hidden="true" />
        <span className="sr-only sm:not-sr-only">Light</span>
        <span className="sr-only"> (switch to light theme)</span>
      </span>
      <span className="when-light items-center gap-1.5">
        <Moon className="h-3.5 w-3.5 text-indigo-accent" aria-hidden="true" />
        <span className="sr-only sm:not-sr-only">Dark</span>
        <span className="sr-only"> (switch to dark theme)</span>
      </span>
    </button>
  );
}
