"use client";

import { useRouter } from "next/navigation";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  DEFAULT_SETTINGS,
  addHistoryRecord,
  clearHistoryRecords,
  clearQueueDB,
  loadHistoryRecords,
  loadQueueItems,
  loadSettings,
  removeQueueItemDB,
  saveQueueItem,
  saveSettings,
} from "@/lib/db";
import { ImageWorkerRunner } from "@/lib/image/engine";
import { generateSample1080pPhoto } from "@/lib/sample-photo";
import {
  MAX_IMAGE_SIZE_BYTES,
  buildOutputFilename,
  detectAvifEncodeSupport,
  formatBytes,
  getExtension,
  getFormatCategory,
  isAcceptedImageFile,
  isVideoFile,
  makeId,
  sanitizeFilename,
  triggerBlobDownload,
} from "@/lib/utils";
import type { ConverterSettings, HistoryRecord, QueueItem, ToastMessage } from "@/types";

interface FluxContextValue {
  items: QueueItem[];
  selectedId: string | null;
  setSelectedId: (id: string | null) => void;
  selectedItem: QueueItem | null;
  settings: ConverterSettings;
  updateSettings: (patch: Partial<ConverterSettings>, reconvert?: boolean) => void;
  resetSettings: () => void;
  history: HistoryRecord[];
  avifSupported: boolean;
  isProcessing: boolean;
  isPaused: boolean;
  togglePause: () => void;
  isSettingsOpen: boolean;
  setSettingsOpen: (open: boolean) => void;
  pendingVideoFile: File | null;
  consumePendingVideoFile: () => File | null;
  addFiles: (files: FileList | File[]) => void;
  loadSamplePhoto: () => Promise<void>;
  removeItem: (id: string) => void;
  removeSelected: () => void;
  toggleSelectItem: (id: string) => void;
  selectAllItems: () => void;
  retryItem: (id: string) => void;
  retryFailed: () => void;
  clearQueue: () => void;
  clearHistory: () => Promise<void>;
  downloadItem: (id: string) => void;
  downloadZip: () => Promise<void>;
  toasts: ToastMessage[];
  notify: (message: string, tone?: ToastMessage["tone"]) => void;
  dismissToast: (id: string) => void;
}

const FluxContext = createContext<FluxContextValue | null>(null);

function revokeItemUrls(item: QueueItem) {
  if (item.originalUrl) URL.revokeObjectURL(item.originalUrl);
  if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
  if (item.outputUrl) URL.revokeObjectURL(item.outputUrl);
}

export function FluxProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [items, setItems] = useState<QueueItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [settings, setSettings] = useState<ConverterSettings>(DEFAULT_SETTINGS);
  const [history, setHistory] = useState<HistoryRecord[]>([]);
  const [avifSupported, setAvifSupported] = useState(true);
  const [isPaused, setIsPaused] = useState(false);
  const [isSettingsOpen, setSettingsOpen] = useState(false);
  const [pendingVideoFile, setPendingVideoFile] = useState<File | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const itemsRef = useRef<QueueItem[]>([]);
  const settingsRef = useRef<ConverterSettings>(DEFAULT_SETTINGS);
  const pausedRef = useRef(false);
  const avifRef = useRef(true);
  const activeCountRef = useRef(0);
  const inFlightRef = useRef<Set<string>>(new Set());
  const versionRef = useRef(0);
  const runnerPoolRef = useRef<ImageWorkerRunner[]>([]);
  const reconvertTimerRef = useRef<number | null>(null);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    pausedRef.current = isPaused;
  }, [isPaused]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback((message: string, tone: ToastMessage["tone"] = "info") => {
    const id = makeId();
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const pumpQueue = useCallback(() => {
    if (pausedRef.current) return;
    const maxWorkers = Math.max(1, Math.min(8, settingsRef.current.concurrency || 2));

    while (runnerPoolRef.current.length < maxWorkers) {
      runnerPoolRef.current.push(new ImageWorkerRunner());
    }

    const launchNext = () => {
      if (pausedRef.current) return;
      if (activeCountRef.current >= maxWorkers) return;

      const next = itemsRef.current.find(
        (it) => it.status === "queued" && !inFlightRef.current.has(it.id)
      );
      if (!next) return;

      const runVersion = versionRef.current;
      const runSettings = { ...settingsRef.current };
      const runnerIndex = activeCountRef.current % runnerPoolRef.current.length;
      const runner = runnerPoolRef.current[runnerIndex];

      inFlightRef.current.add(next.id);
      activeCountRef.current += 1;

      setItems((prev) =>
        prev.map((it) => (it.id === next.id ? { ...it, status: "processing", progress: 22, error: null } : it))
      );

      void (async () => {
        try {
          const outcome = await runner.convert(next.id, next.file, runSettings, avifRef.current);
          if (runVersion !== versionRef.current) return;

          const outputUrl = URL.createObjectURL(outcome.blob);
          const previewUrl = outcome.previewBlob ? URL.createObjectURL(outcome.previewBlob) : "";
          const order = itemsRef.current.findIndex((x) => x.id === next.id);

          let updatedItem: QueueItem | null = null;
          setItems((prev) =>
            prev.map((it) => {
              if (it.id !== next.id) return it;
              if (it.outputUrl) URL.revokeObjectURL(it.outputUrl);
              if (previewUrl && it.previewUrl) URL.revokeObjectURL(it.previewUrl);
              updatedItem = {
                ...it,
                originalWidth: outcome.originalWidth,
                originalHeight: outcome.originalHeight,
                outputBlob: outcome.blob,
                outputUrl,
                previewBlob: outcome.previewBlob || it.previewBlob,
                previewUrl: previewUrl || it.previewUrl,
                outputSize: outcome.outputSize,
                outputWidth: outcome.outputWidth,
                outputHeight: outcome.outputHeight,
                outputFormat: outcome.outputFormat,
                savedBytes: outcome.savedBytes,
                savedPercent: outcome.savedPercent,
                keptOriginal: outcome.keptOriginal,
                isCameraPreview: outcome.isCameraPreview,
                previewLabel: outcome.previewLabel,
                usedWorker: outcome.usedWorker,
                status: "completed",
                progress: 100,
                error: null,
              };
              return updatedItem;
            })
          );

          if (updatedItem) {
            const finalItem: QueueItem = updatedItem;
            void saveQueueItem(finalItem, Math.max(0, order));
            const record: HistoryRecord = {
              id: makeId(),
              fileName: finalItem.name,
              sourceFormat: finalItem.sourceExt.toUpperCase() || "IMG",
              outputFormat: finalItem.outputFormat,
              timestamp: Date.now(),
              originalSize: finalItem.originalSize,
              compressedSize: finalItem.outputSize,
              savedBytes: finalItem.savedBytes,
              savedPercent: finalItem.savedPercent,
              status: finalItem.keptOriginal ? "kept_original" : "completed",
            };
            setHistory((prev) => [record, ...prev].slice(0, 500));
            void addHistoryRecord(record);
          }
        } catch (err) {
          if (runVersion !== versionRef.current) return;
          const message = err instanceof Error ? err.message : "Failed to decode or convert image.";
          setItems((prev) =>
            prev.map((it) =>
              it.id === next.id ? { ...it, status: "failed", progress: 0, error: message } : it
            )
          );
          const failRecord: HistoryRecord = {
            id: makeId(),
            fileName: next.name,
            sourceFormat: next.sourceExt.toUpperCase() || "IMG",
            outputFormat: runSettings.format,
            timestamp: Date.now(),
            originalSize: next.originalSize,
            compressedSize: 0,
            savedBytes: 0,
            savedPercent: 0,
            status: "failed",
          };
          setHistory((prev) => [failRecord, ...prev].slice(0, 500));
          void addHistoryRecord(failRecord);
        } finally {
          inFlightRef.current.delete(next.id);
          activeCountRef.current = Math.max(0, activeCountRef.current - 1);
          launchNext();
        }
      })();

      if (activeCountRef.current < maxWorkers) {
        launchNext();
      }
    };

    launchNext();
  }, []);

  // Hydrate persisted settings, AVIF check, queue items, and history on mount
  useEffect(() => {
    const saved = loadSettings();
    setSettings(saved);
    settingsRef.current = saved;

    const avifOk = detectAvifEncodeSupport();
    setAvifSupported(avifOk);
    avifRef.current = avifOk;

    let cancelled = false;
    void (async () => {
      const [restoredQueue, restoredHistory] = await Promise.all([
        loadQueueItems(),
        loadHistoryRecords(),
      ]);
      if (cancelled) {
        restoredQueue.forEach(revokeItemUrls);
        return;
      }
      if (restoredQueue.length > 0) {
        setItems(restoredQueue);
        itemsRef.current = restoredQueue;
        setSelectedId((prev) => prev || restoredQueue[0].id);
        if (restoredQueue.some((i) => i.status === "queued")) {
          window.setTimeout(() => pumpQueue(), 60);
        }
      }
      if (restoredHistory.length > 0) {
        setHistory(restoredHistory);
      }
    })();

    return () => {
      cancelled = true;
      if (reconvertTimerRef.current) clearTimeout(reconvertTimerRef.current);
      itemsRef.current.forEach(revokeItemUrls);
      runnerPoolRef.current.forEach((r) => r.terminate());
      runnerPoolRef.current = [];
    };
  }, [pumpQueue]);

  const scheduleReconvert = useCallback(() => {
    if (reconvertTimerRef.current) clearTimeout(reconvertTimerRef.current);
    reconvertTimerRef.current = window.setTimeout(() => {
      if (!itemsRef.current.length) return;
      versionRef.current += 1;
      inFlightRef.current.clear();
      setItems((prev) => {
        const next = prev.map((it) => {
          if (it.outputUrl) URL.revokeObjectURL(it.outputUrl);
          return {
            ...it,
            outputBlob: null,
            outputUrl: "",
            outputSize: 0,
            outputWidth: 0,
            outputHeight: 0,
            outputFormat: settingsRef.current.format,
            savedBytes: 0,
            savedPercent: 0,
            keptOriginal: false,
            status: "queued" as const,
            progress: 0,
            error: null,
          };
        });
        itemsRef.current = next;
        return next;
      });
      window.setTimeout(() => pumpQueue(), 30);
    }, 220);
  }, [pumpQueue]);

  const updateSettings = useCallback(
    (patch: Partial<ConverterSettings>, reconvert = false) => {
      setSettings((prev) => {
        const next = { ...prev, ...patch };
        settingsRef.current = next;
        saveSettings(next);
        return next;
      });
      if (reconvert && itemsRef.current.length > 0) {
        scheduleReconvert();
      }
    },
    [scheduleReconvert]
  );

  const resetSettings = useCallback(() => {
    setSettings(DEFAULT_SETTINGS);
    settingsRef.current = DEFAULT_SETTINGS;
    saveSettings(DEFAULT_SETTINGS);
    notify("Optimization settings restored to defaults.", "info");
    if (itemsRef.current.length > 0) scheduleReconvert();
  }, [notify, scheduleReconvert]);

  const addFiles = useCallback(
    (fileList: FileList | File[]) => {
      const incoming = Array.from(fileList || []);
      if (!incoming.length) return;

      const added: QueueItem[] = [];
      let routedVideo: File | null = null;

      for (const file of incoming) {
        if (!file) continue;
        if (file.size === 0) {
          notify(`Skipped "${file.name}" (empty 0-byte file).`, "warning");
          continue;
        }
        if (isVideoFile(file)) {
          routedVideo = file;
          continue;
        }
        if (!isAcceptedImageFile(file)) {
          notify(`Unsupported format: "${file.name}".`, "warning");
          continue;
        }
        if (file.size > MAX_IMAGE_SIZE_BYTES) {
          notify(`"${file.name}" exceeds the 50 MB image limit (${formatBytes(file.size)}).`, "warning");
          continue;
        }

        const duplicate = itemsRef.current.some(
          (x) =>
            x.name === file.name &&
            x.originalSize === file.size &&
            x.file.lastModified === file.lastModified
        );
        if (duplicate) continue;

        const ext = getExtension(file.name) || "img";
        added.push({
          id: makeId(),
          name: file.name || `clipboard-${Date.now()}.png`,
          sourceExt: ext,
          sourceCategory: getFormatCategory(file.name),
          file,
          originalSize: file.size,
          originalWidth: 0,
          originalHeight: 0,
          originalUrl: URL.createObjectURL(file),
          previewBlob: null,
          previewUrl: "",
          outputBlob: null,
          outputUrl: "",
          outputSize: 0,
          outputWidth: 0,
          outputHeight: 0,
          outputFormat: settingsRef.current.format,
          savedBytes: 0,
          savedPercent: 0,
          keptOriginal: false,
          isCameraPreview: false,
          previewLabel: null,
          usedWorker: false,
          status: "queued",
          progress: 0,
          error: null,
          selected: false,
          createdAt: Date.now(),
        });
      }

      if (routedVideo) {
        setPendingVideoFile(routedVideo);
        notify(`Loaded "${routedVideo.name}" in HandBrake Video Engine.`, "info");
        router.push("/video");
      }

      if (added.length > 0) {
        setItems((prev) => {
          const next = [...prev, ...added];
          itemsRef.current = next;
          return next;
        });
        setSelectedId((prev) => prev || added[0].id);
        window.setTimeout(() => pumpQueue(), 20);
        notify(
          `Queued ${added.length} image${added.length > 1 ? "s" : ""} for on-device conversion.`,
          "success"
        );
      }
    },
    [notify, pumpQueue, router]
  );

  const loadSamplePhoto = useCallback(async () => {
    try {
      const sampleFile = await generateSample1080pPhoto();
      addFiles([sampleFile]);
    } catch {
      notify("Unable to generate sample photo in this browser.", "error");
    }
  }, [addFiles, notify]);

  const consumePendingVideoFile = useCallback(() => {
    const f = pendingVideoFile;
    setPendingVideoFile(null);
    return f;
  }, [pendingVideoFile]);

  const removeItem = useCallback((id: string) => {
    setItems((prev) => {
      const target = prev.find((x) => x.id === id);
      if (target) revokeItemUrls(target);
      const next = prev.filter((x) => x.id !== id);
      itemsRef.current = next;
      setSelectedId((cur) => (cur === id ? next[0]?.id || null : cur));
      return next;
    });
    void removeQueueItemDB(id);
  }, []);

  const removeSelected = useCallback(() => {
    const toRemove = itemsRef.current.filter((x) => x.selected);
    if (!toRemove.length) {
      notify("Select one or more queue rows first.", "info");
      return;
    }
    const ids = new Set(toRemove.map((x) => x.id));
    toRemove.forEach((x) => {
      revokeItemUrls(x);
      void removeQueueItemDB(x.id);
    });
    setItems((prev) => {
      const next = prev.filter((x) => !ids.has(x.id));
      itemsRef.current = next;
      setSelectedId((cur) => (cur && ids.has(cur) ? next[0]?.id || null : cur));
      return next;
    });
    notify(`Removed ${toRemove.length} item${toRemove.length > 1 ? "s" : ""}.`, "info");
  }, [notify]);

  const toggleSelectItem = useCallback((id: string) => {
    setItems((prev) =>
      prev.map((x) => (x.id === id ? { ...x, selected: !x.selected } : x))
    );
  }, []);

  const selectAllItems = useCallback(() => {
    setItems((prev) => {
      if (!prev.length) return prev;
      const allSelected = prev.every((x) => x.selected);
      return prev.map((x) => ({ ...x, selected: !allSelected }));
    });
  }, []);

  const togglePause = useCallback(() => {
    setIsPaused((prev) => {
      const next = !prev;
      pausedRef.current = next;
      if (!next) {
        window.setTimeout(() => pumpQueue(), 20);
      }
      return next;
    });
  }, [pumpQueue]);

  const retryItem = useCallback(
    (id: string) => {
      setItems((prev) => {
        const next = prev.map((x) =>
          x.id === id ? { ...x, status: "queued" as const, error: null, progress: 0 } : x
        );
        itemsRef.current = next;
        return next;
      });
      window.setTimeout(() => pumpQueue(), 20);
    },
    [pumpQueue]
  );

  const retryFailed = useCallback(() => {
    const failedCount = itemsRef.current.filter((x) => x.status === "failed").length;
    if (!failedCount) {
      notify("No failed items to retry.", "info");
      return;
    }
    setItems((prev) => {
      const next = prev.map((x) =>
        x.status === "failed" ? { ...x, status: "queued" as const, error: null, progress: 0 } : x
      );
      itemsRef.current = next;
      return next;
    });
    window.setTimeout(() => pumpQueue(), 20);
    notify(`Retrying ${failedCount} failed file${failedCount > 1 ? "s" : ""}.`, "info");
  }, [notify, pumpQueue]);

  const clearQueue = useCallback(() => {
    if (!itemsRef.current.length) return;
    versionRef.current += 1;
    inFlightRef.current.clear();
    itemsRef.current.forEach(revokeItemUrls);
    setItems([]);
    itemsRef.current = [];
    setSelectedId(null);
    void clearQueueDB();
    notify("Queue cleared and object URLs released from memory.", "info");
  }, [notify]);

  const clearHistory = useCallback(async () => {
    setHistory([]);
    await clearHistoryRecords();
    notify("Local conversion history cleared.", "info");
  }, [notify]);

  const downloadItem = useCallback(
    (id: string) => {
      const item = itemsRef.current.find((x) => x.id === id);
      if (!item || !item.outputBlob) return;
      const fileName = buildOutputFilename(
        item.name,
        item.outputFormat,
        settingsRef.current.filenamePattern,
        item.keptOriginal
      );
      triggerBlobDownload(item.outputBlob, fileName);
    },
    []
  );

  const downloadZip = useCallback(async () => {
    const completed = itemsRef.current.filter((x) => x.status === "completed" && x.outputBlob);
    if (!completed.length) {
      notify("No completed files ready to archive.", "warning");
      return;
    }
    try {
      const JSZip = (await import("jszip")).default;
      const zip = new JSZip();
      const usedNames = new Set<string>();

      for (const item of completed) {
        let name = buildOutputFilename(
          item.name,
          item.outputFormat,
          settingsRef.current.filenamePattern,
          item.keptOriginal
        );
        if (usedNames.has(name)) {
          const dot = name.lastIndexOf(".");
          const stem = dot > 0 ? name.slice(0, dot) : name;
          const ext = dot > 0 ? name.slice(dot) : "";
          let n = 2;
          while (usedNames.has(`${stem} (${n})${ext}`)) n++;
          name = `${stem} (${n})${ext}`;
        }
        usedNames.add(name);
        zip.file(sanitizeFilename(name), item.outputBlob!);
      }

      const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
      triggerBlobDownload(blob, `lucky-convertor-batch-${completed.length}-files.zip`);
      notify(`Downloaded ZIP archive with ${completed.length} optimized files.`, "success");
    } catch {
      notify("Failed to generate ZIP archive.", "error");
    }
  }, [notify]);

  const selectedItem = useMemo(
    () => items.find((i) => i.id === selectedId) || items[0] || null,
    [items, selectedId]
  );

  const isProcessing = useMemo(
    () => items.some((i) => i.status === "processing"),
    [items]
  );

  const value = useMemo<FluxContextValue>(
    () => ({
      items,
      selectedId: selectedItem?.id || null,
      setSelectedId,
      selectedItem,
      settings,
      updateSettings,
      resetSettings,
      history,
      avifSupported,
      isProcessing,
      isPaused,
      togglePause,
      isSettingsOpen,
      setSettingsOpen,
      pendingVideoFile,
      consumePendingVideoFile,
      addFiles,
      loadSamplePhoto,
      removeItem,
      removeSelected,
      toggleSelectItem,
      selectAllItems,
      retryItem,
      retryFailed,
      clearQueue,
      clearHistory,
      downloadItem,
      downloadZip,
      toasts,
      notify,
      dismissToast,
    }),
    [
      items,
      selectedItem,
      settings,
      updateSettings,
      resetSettings,
      history,
      avifSupported,
      isProcessing,
      isPaused,
      togglePause,
      isSettingsOpen,
      pendingVideoFile,
      consumePendingVideoFile,
      addFiles,
      loadSamplePhoto,
      removeItem,
      removeSelected,
      toggleSelectItem,
      selectAllItems,
      retryItem,
      retryFailed,
      clearQueue,
      clearHistory,
      downloadItem,
      downloadZip,
      toasts,
      notify,
      dismissToast,
    ]
  );

  return <FluxContext.Provider value={value}>{children}</FluxContext.Provider>;
}

export function useFlux() {
  const ctx = useContext(FluxContext);
  if (!ctx) throw new Error("useFlux must be used inside FluxProvider");
  return ctx;
}
