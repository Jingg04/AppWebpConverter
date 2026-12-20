import type { ConverterSettings, HistoryRecord, QueueItem } from "@/types";

const DB_NAME = "FluxWebPPro_DB_v3";
const DB_VERSION = 1;
const STORE_QUEUE = "queue";
const STORE_HISTORY = "history";
const HISTORY_LS_KEY = "fluxwebp-pro-history-v3";
const SETTINGS_LS_KEY = "fluxwebp-pro-settings-v3";
const MAX_HISTORY_RECORDS = 500;

export const DEFAULT_SETTINGS: ConverterSettings = {
  format: "webp",
  quality: 82,
  lossless: false,
  autoOptimize: true,
  preserveExif: true,
  keepOriginalIfLarger: true,
  maxWidth: 0,
  maxHeight: 0,
  maintainAspect: true,
  preserveIcc: true,
  stripGps: true,
  concurrency:
    typeof navigator !== "undefined" && navigator.hardwareConcurrency
      ? Math.min(4, Math.max(2, Math.floor(navigator.hardwareConcurrency / 2)))
      : 2,
  filenamePattern: "{name}",
};

interface StoredQueueRecord {
  id: string;
  order: number;
  name: string;
  sourceExt: string;
  sourceCategory: QueueItem["sourceCategory"];
  file: File;
  originalSize: number;
  originalWidth: number;
  originalHeight: number;
  previewBlob: Blob | null;
  outputBlob: Blob | null;
  outputSize: number;
  outputWidth: number;
  outputHeight: number;
  outputFormat: QueueItem["outputFormat"];
  savedBytes: number;
  savedPercent: number;
  keptOriginal: boolean;
  isCameraPreview: boolean;
  previewLabel: string | null;
  usedWorker: boolean;
  status: QueueItem["status"];
  progress: number;
  error: string | null;
  selected: boolean;
  createdAt: number;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDB(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_QUEUE)) {
          const store = db.createObjectStore(STORE_QUEUE, { keyPath: "id" });
          store.createIndex("order", "order", { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_HISTORY)) {
          const hStore = db.createObjectStore(STORE_HISTORY, { keyPath: "id" });
          hStore.createIndex("timestamp", "timestamp", { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

function toStoredRecord(item: QueueItem, order: number): StoredQueueRecord {
  return {
    id: item.id,
    order,
    name: item.name,
    sourceExt: item.sourceExt,
    sourceCategory: item.sourceCategory,
    file: item.file,
    originalSize: item.originalSize,
    originalWidth: item.originalWidth,
    originalHeight: item.originalHeight,
    previewBlob: item.previewBlob,
    outputBlob: item.outputBlob,
    outputSize: item.outputSize,
    outputWidth: item.outputWidth,
    outputHeight: item.outputHeight,
    outputFormat: item.outputFormat,
    savedBytes: item.savedBytes,
    savedPercent: item.savedPercent,
    keptOriginal: item.keptOriginal,
    isCameraPreview: item.isCameraPreview,
    previewLabel: item.previewLabel,
    usedWorker: item.usedWorker,
    status: item.status === "processing" ? "queued" : item.status,
    progress: item.status === "completed" ? 100 : 0,
    error: item.error,
    selected: item.selected,
    createdAt: item.createdAt,
  };
}

export async function loadQueueItems(): Promise<QueueItem[]> {
  const db = await openDB();
  if (!db) return [];

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_QUEUE, "readonly");
      const req = tx.objectStore(STORE_QUEUE).getAll();
      req.onsuccess = () => {
        const records = (req.result || []) as StoredQueueRecord[];
        records.sort((a, b) => (a.order || 0) - (b.order || 0));
        const items: QueueItem[] = records.map((r) => ({
          id: r.id,
          name: r.name,
          sourceExt: r.sourceExt,
          sourceCategory: r.sourceCategory,
          file: r.file,
          originalSize: r.originalSize,
          originalWidth: r.originalWidth,
          originalHeight: r.originalHeight,
          originalUrl: r.file ? URL.createObjectURL(r.file) : "",
          previewBlob: r.previewBlob,
          previewUrl: r.previewBlob ? URL.createObjectURL(r.previewBlob) : "",
          outputBlob: r.outputBlob,
          outputUrl: r.outputBlob ? URL.createObjectURL(r.outputBlob) : "",
          outputSize: r.outputSize,
          outputWidth: r.outputWidth,
          outputHeight: r.outputHeight,
          outputFormat: r.outputFormat,
          savedBytes: r.savedBytes,
          savedPercent: r.savedPercent,
          keptOriginal: r.keptOriginal,
          isCameraPreview: r.isCameraPreview,
          previewLabel: r.previewLabel,
          usedWorker: r.usedWorker,
          status: r.status,
          progress: r.progress,
          error: r.error,
          selected: false,
          createdAt: r.createdAt,
        }));
        resolve(items);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function saveQueueItem(item: QueueItem, order = 0): Promise<void> {
  const db = await openDB();
  if (!db) return;
  try {
    const tx = db.transaction(STORE_QUEUE, "readwrite");
    tx.objectStore(STORE_QUEUE).put(toStoredRecord(item, order));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export async function removeQueueItemDB(id: string): Promise<void> {
  const db = await openDB();
  if (!db) return;
  try {
    const tx = db.transaction(STORE_QUEUE, "readwrite");
    tx.objectStore(STORE_QUEUE).delete(id);
  } catch {
    // Ignore
  }
}

export async function clearQueueDB(): Promise<void> {
  const db = await openDB();
  if (!db) return;
  try {
    const tx = db.transaction(STORE_QUEUE, "readwrite");
    tx.objectStore(STORE_QUEUE).clear();
  } catch {
    // Ignore
  }
}

export async function loadHistoryRecords(): Promise<HistoryRecord[]> {
  const db = await openDB();
  if (db) {
    const idbItems = await new Promise<HistoryRecord[]>((resolve) => {
      try {
        const tx = db.transaction(STORE_HISTORY, "readonly");
        const req = tx.objectStore(STORE_HISTORY).getAll();
        req.onsuccess = () => {
          const rows = (req.result || []) as HistoryRecord[];
          rows.sort((a, b) => b.timestamp - a.timestamp);
          resolve(rows);
        };
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });
    if (idbItems.length > 0) return idbItems;
  }

  if (typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem(HISTORY_LS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as HistoryRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function addHistoryRecord(record: HistoryRecord): Promise<void> {
  const db = await openDB();
  if (db) {
    try {
      const tx = db.transaction(STORE_HISTORY, "readwrite");
      tx.objectStore(STORE_HISTORY).put(record);
    } catch {
      // Fall through to localStorage
    }
  }
  if (typeof localStorage !== "undefined") {
    try {
      const existing = JSON.parse(localStorage.getItem(HISTORY_LS_KEY) || "[]") as HistoryRecord[];
      const next = [record, ...existing.filter((r) => r.id !== record.id)].slice(0, MAX_HISTORY_RECORDS);
      localStorage.setItem(HISTORY_LS_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota
    }
  }
}

export async function clearHistoryRecords(): Promise<void> {
  const db = await openDB();
  if (db) {
    try {
      const tx = db.transaction(STORE_HISTORY, "readwrite");
      tx.objectStore(STORE_HISTORY).clear();
    } catch {
      // Ignore
    }
  }
  if (typeof localStorage !== "undefined") {
    try {
      localStorage.removeItem(HISTORY_LS_KEY);
    } catch {
      // Ignore
    }
  }
}

export function loadSettings(): ConverterSettings {
  if (typeof localStorage === "undefined") return DEFAULT_SETTINGS;
  try {
    const raw = localStorage.getItem(SETTINGS_LS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<ConverterSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: ConverterSettings): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(SETTINGS_LS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore
  }
}
