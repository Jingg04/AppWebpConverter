// src/index.ts
import {
  AbortError,
  commonOutput,
  createApi,
  InternalError,
  isBlob,
  makeError
} from "./core.js";
export * from "./core.js";
var config = { maxWorkers: 2 };
function configure(c) {
  const respawn = ["threads", "wasmBase", "worker"].some((k) => k in c && c[k] !== config[k]);
  Object.assign(config, c);
  if (respawn) {
    if (shared) {
      shared.retire();
      shared = void 0;
    }
    for (const h of pool.splice(0)) h.retire();
  }
  pump();
}
var isNode = typeof process !== "undefined" && !!process.versions?.node && typeof window === "undefined";
function threaded() {
  if (config.threads !== void 0) return config.threads;
  if (isNode) return true;
  return typeof SharedArrayBuffer !== "undefined" && globalThis.crossOriginIsolated === true;
}
function threadsPerJob() {
  return Math.min(cores(), config.threadsPerJob ?? 8);
}
function cores() {
  const n = typeof navigator !== "undefined" ? navigator.hardwareConcurrency : 4;
  return Math.max(1, n || 4);
}
var nextId = 1;
var Host = class _Host {
  constructor(variant) {
    this.variant = variant;
    this.worker = _Host.spawn();
    this.ready = new Promise((resolve, reject) => {
      const onMessage = (m) => {
        if (m.t === "ready") resolve();
        else if (m.t === "fatal") {
          reject(new InternalError(`the FFmpeg worker crashed: ${m.message}`));
          this.dispatch(m);
        } else if (m.t === "error" && m.id === -1) reject(makeError(m.code, m.message));
        else this.dispatch(m);
      };
      listen(this.worker, onMessage, (e) => {
        const err = new InternalError(`the FFmpeg worker failed: ${e}`);
        reject(err);
        this.kill(err);
      });
    });
    this.ready.catch(() => {
    }).finally(() => {
      this.starting = false;
      this.hold();
    });
    this.hold();
    const warm = variant === "mt" ? 2 * threadsPerJob() + 2 : 0;
    this.send({ t: "init", variant, ...config.wasmBase ? { base: config.wasmBase } : {}, ...warm ? { warm } : {} });
  }
  variant;
  worker;
  ready;
  pending = /* @__PURE__ */ new Map();
  busy = 0;
  dead = false;
  starting = true;
  /** Replaced (configure()): stops once nothing runs on it. */
  retired = false;
  /** Stops now if idle, else when its last job ends. */
  retire() {
    this.retired = true;
    if (this.busy === 0 && this.pending.size === 0) this.kill(new AbortError("terminated"));
  }
  static spawn() {
    const w = config.worker;
    if (typeof w === "function") return w();
    if (w) return new Worker(w, { type: "module" });
    if (isNode) {
      const nodeUrl = new URL(["./worker", "js"].join("."), import.meta.url);
      return nodeWorker(nodeUrl);
    }
    return new Worker(new URL("./worker.js", import.meta.url), { type: "module", name: "muxen" });
  }
  send(m, transfer = []) {
    this.worker.postMessage(m, transfer);
  }
  request(m, p, transfer = []) {
    return new Promise((resolve, reject) => {
      this.pending.set(m.id, { ...p, resolve, reject });
      this.hold();
      this.send(m, transfer);
    });
  }
  /** Under Node, the worker keeps the process alive only while it has work. */
  hold() {
    const w = this.worker;
    if (this.dead) return;
    if (this.starting || this.pending.size > 0) w.ref?.();
    else w.unref?.();
  }
  dispatch(m) {
    if (m.t === "ready") return;
    if (m.t === "fatal") return void this.kill(new InternalError(`the FFmpeg worker crashed: ${m.message}`));
    const p = this.pending.get(m.id);
    if (!p) return;
    switch (m.t) {
      case "progress":
        p.onProgress?.(m.progress);
        break;
      case "log":
        p.onLog?.(m.level, m.message);
        break;
      case "chunk":
        p.onChunk?.(m.data);
        break;
      case "done":
        this.pending.delete(m.id);
        this.hold();
        p.resolve(m);
        break;
      case "error":
        this.pending.delete(m.id);
        this.hold();
        p.reject(makeError(m.code, m.message));
        break;
    }
  }
  /** Rejects everything in flight and stops the worker. */
  kill(reason) {
    if (this.dead) return;
    this.dead = true;
    const pending = [...this.pending.values()];
    this.pending.clear();
    for (const p of pending) p.reject(reason);
    void Promise.resolve(this.worker.terminate()).catch(() => {
    });
    if (this.variant === "st") {
      const i = pool.indexOf(this);
      if (i >= 0) pool.splice(i, 1);
    }
    if (shared === this) shared = void 0;
    queueMicrotask(pump);
  }
};
function listen(w, onMessage, onError) {
  if ("on" in w && typeof w.on === "function") {
    w.on("message", onMessage);
    w.on("error", (e) => onError(e.message));
    w.on("exit", (code) => onError(`exited (${code})`));
  } else {
    w.onmessage = (e) => onMessage(e.data);
    w.onerror = (e) => onError(e.message);
  }
}
function nodeWorker(url) {
  const req = globalThis.process?.getBuiltinModule?.("node:worker_threads");
  if (!req) throw new InternalError("node:worker_threads is unavailable");
  const w = new req.Worker(url);
  w.unref?.();
  return w;
}
var shared;
var pool = [];
var queue = [];
async function acquire(signal) {
  if (signal?.aborted) throw new AbortError();
  let h;
  if (threaded()) {
    if (!shared || shared.dead) shared = new Host("mt");
    h = shared;
    h.busy++;
  } else {
    h = await new Promise((resolve, reject) => {
      const w = {
        grant: (host) => {
          signal?.removeEventListener("abort", onAbort);
          resolve(host);
        },
        fail: (e) => {
          signal?.removeEventListener("abort", onAbort);
          reject(e);
        }
      };
      const onAbort = () => {
        const i = queue.indexOf(w);
        if (i >= 0) queue.splice(i, 1);
        reject(new AbortError());
      };
      signal?.addEventListener("abort", onAbort, { once: true });
      queue.push(w);
      pump();
    });
  }
  try {
    await h.ready;
  } catch (e) {
    release(h);
    throw e;
  }
  if (signal?.aborted) {
    release(h);
    throw new AbortError();
  }
  return h;
}
function pump() {
  while (queue.length > 0) {
    for (let i = pool.length - 1; i >= 0; i--) if (pool[i].dead) pool.splice(i, 1);
    let h = pool.find((x) => x.busy === 0 && !x.dead);
    if (!h) {
      if (pool.length >= Math.max(1, config.maxWorkers)) return;
      h = new Host("st");
      pool.push(h);
    }
    h.busy++;
    queue.shift().grant(h);
  }
}
function release(h) {
  h.busy = Math.max(0, h.busy - 1);
  if (h.retired && h.busy === 0) h.kill(new AbortError("terminated"));
  if (h.variant === "st") pump();
}
function abortable(p, signal, onAbort) {
  if (!signal) return p;
  if (signal.aborted) {
    onAbort?.();
    return Promise.reject(new AbortError());
  }
  return new Promise((resolve, reject) => {
    const abort = () => {
      onAbort?.();
      reject(new AbortError());
    };
    signal.addEventListener("abort", abort, { once: true });
    p.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}
async function toWorkerInput(i, signal) {
  const fmt = i.format ? { format: i.format } : {};
  switch (i.kind) {
    case "native":
      return i.value;
    case "bytes":
      return { kind: "bytes", data: i.data.slice(), ...fmt };
    case "url": {
      if (/^https?:/i.test(i.url) && !isNode) {
        const size = await httpSize(i.url, signal);
        if (size > 0) return { kind: "http", url: i.url, size, ...fmt };
      }
      const res = await fetch(i.url, signal ? { signal } : {});
      if (!res.ok) throw makeError("IO", `HTTP ${res.status} for ${i.url}`);
      return blobInput(await res.blob(), i.format);
    }
    case "random": {
      const parts = [];
      for (let o = 0; o < i.size; o += 8 << 20) parts.push((await abortable(Promise.resolve(i.read(o, Math.min(8 << 20, i.size - o))), signal)).slice());
      return blobInput(new Blob(parts), i.format);
    }
    case "stream": {
      const parts = [];
      const next = () => abortable(i.read(), signal, () => i.cancel?.());
      for (let c = await next(); c; c = await next()) parts.push(c.slice());
      return blobInput(new Blob(parts), i.format);
    }
  }
}
async function blobInput(blob, format) {
  const fmt = format ? { format } : {};
  if (isNode) return { kind: "bytes", data: new Uint8Array(await blob.arrayBuffer()), ...fmt };
  return { kind: "blob", blob, ...fmt };
}
async function httpSize(url, signal) {
  try {
    const r = await fetch(url, { headers: { Range: "bytes=0-0" }, ...signal ? { signal } : {} });
    await r.body?.cancel().catch(() => {
    });
    const cr = r.headers.get("content-range");
    if (r.status === 206 && cr) return Number(cr.split("/")[1]) || -1;
  } catch (e) {
    if (signal?.aborted) throw e;
  }
  return -1;
}
function isFileHandle(v) {
  return v != null && typeof v === "object" && v.kind === "file" && typeof v.createWritable === "function";
}
async function inOpfs(h) {
  try {
    const root = await navigator.storage?.getDirectory?.();
    return !!root && await root.resolve(h) !== null;
  } catch {
    return false;
  }
}
function workerJob(job) {
  return {
    threads: job.threads || (threaded() ? threadsPerJob() : 1),
    progressInterval: job.progressInterval,
    logLevel: job.logLevel,
    progress: !!job.onProgress,
    log: !!job.onLog
  };
}
function webCodecs(task, options) {
  if (task !== "transcode" || config.webCodecs === false) return {};
  try {
    const hw = JSON.parse(options)?.video?.hardware;
    return hw === "prefer" || hw === "require" ? { webcodecs: hw } : {};
  } catch {
    return {};
  }
}
var engine = {
  name: "wasm",
  async input(src) {
    const format = src && typeof src === "object" && "format" in src ? src.format : void 0;
    const blob = isBlob(src) ? src : src && typeof src === "object" && "blob" in src && isBlob(src.blob) ? src.blob : void 0;
    if (blob) return { kind: "native", value: await blobInput(blob, format) };
    let s = src;
    if (src && typeof src === "object" && !(src instanceof URL) && "url" in src) s = src.url;
    if (src && typeof src === "object" && !(src instanceof URL) && "path" in src) s = src.path;
    if (s instanceof URL) s = s.href;
    if (typeof s === "string") {
      if (isNode && !/^[a-z]+:/i.test(s)) {
        const fs = globalThis.process.getBuiltinModule("node:fs/promises");
        return { kind: "native", value: { kind: "bytes", data: new Uint8Array(await fs.readFile(s)), ...format ? { format } : {} } };
      }
      const abs = typeof location !== "undefined" ? new URL(s, location.href).href : s;
      return { kind: "url", url: abs, ...format ? { format } : {} };
    }
    return null;
  },
  async output(target, format) {
    if (isFileHandle(target)) {
      if (await inOpfs(target)) return { output: { kind: "native", value: { kind: "opfs", handle: target }, ...format ? { format } : {} } };
      return commonOutput(await target.createWritable(), format);
    }
    if (typeof target === "string" || target instanceof URL)
      throw makeError("INVALID_ARGUMENT", "in the browser, output goes to memory (omit output), a stream, a sink or a FileSystemFileHandle");
    return null;
  },
  async run(task, inputs, output, options, job) {
    const signal = job.signal;
    if (signal?.aborted) throw new AbortError();
    const winputs = await Promise.all(inputs.map((i) => toWorkerInput(i, signal)));
    let wout = null;
    let sink;
    if (output) {
      const fmt = output.format ? { format: output.format } : {};
      if (output.kind === "memory") wout = { kind: "memory", ...fmt };
      else if (output.kind === "native") wout = { ...output.value, ...fmt };
      else if (output.kind === "sink") {
        wout = { kind: "chunks", ...fmt };
        sink = output;
      } else throw makeError("INVALID_ARGUMENT", "unsupported output in the browser");
    }
    const host = await acquire(signal);
    const id = nextId++;
    const stop = (reason) => {
      if (host.variant === "mt") host.send({ t: "cancel", id });
      else host.kill(reason);
    };
    let writes = Promise.resolve();
    let writeError;
    const onAbort = () => stop(new AbortError());
    signal?.addEventListener("abort", onAbort, { once: true });
    try {
      const transfer = winputs.flatMap((i) => i.kind === "bytes" ? [i.data.buffer] : []);
      const done = await host.request(
        { t: "run", id, task, inputs: winputs, output: wout, options, job: { ...workerJob(job), ...webCodecs(task, options) } },
        {
          ...job.onProgress ? { onProgress: job.onProgress } : {},
          ...job.onLog ? { onLog: (l, m) => job.onLog(l, m) } : {},
          ...sink ? {
            onChunk: (d) => {
              if (writeError) return;
              writes = writes.then(() => sink.write(d)).catch((e) => {
                if (!writeError) {
                  writeError = { e };
                  stop(makeError("IO", "writing the output failed"));
                }
              });
            }
          } : {}
        },
        transfer
      );
      await writes;
      if (writeError) throw writeError.e;
      return { json: done.json, ...done.data ? { data: done.data } : {} };
    } catch (e) {
      if (signal?.aborted) throw new AbortError();
      await writes;
      if (writeError) throw writeError.e;
      throw e;
    } finally {
      signal?.removeEventListener("abort", onAbort);
      release(host);
    }
  },
  async open(kind, input, options, job) {
    const winput = await toWorkerInput(input, job.signal);
    const host = await acquire(job.signal);
    const id = nextId++;
    let closed = false;
    const close = async () => {
      if (closed) return;
      closed = true;
      job.signal?.removeEventListener("abort", onAbort);
      if (!host.dead) await host.request({ t: "close", id: nextId++, reader: id }, {}).catch(() => {
      });
      release(host);
    };
    const onAbort = () => {
      void close();
    };
    job.signal?.addEventListener("abort", onAbort, { once: true });
    let info;
    try {
      info = (await host.request({ t: "open", id, kind, input: winput, options, job: workerJob(job) }, {}, winput.kind === "bytes" ? [winput.data.buffer] : [])).json;
    } catch (e) {
      await close();
      if (job.signal?.aborted) throw new AbortError();
      throw e;
    }
    let chain = Promise.resolve();
    return {
      info,
      next() {
        const p = chain.then(async () => {
          if (job.signal?.aborted) throw new AbortError();
          if (closed) return null;
          const r = await host.request({ t: "next", id: nextId++, reader: id }, {});
          if (r.json === "null") return null;
          const meta = JSON.parse(r.json);
          return { ...meta, data: r.data ?? new Uint8Array() };
        });
        chain = p.catch(() => {
        });
        return p;
      },
      close
    };
  },
  async capabilities() {
    const host = await acquire();
    try {
      return (await host.request({ t: "caps", id: nextId++ }, {})).json;
    } finally {
      release(host);
    }
  },
  async extraCapabilities() {
    const webCodecs2 = [];
    const VE = globalThis.VideoEncoder;
    if (VE) {
      const tries = [["h264", "avc1.42001f"], ["hevc", "hvc1.1.6.L93.B0"], ["vp9", "vp09.00.10.08"], ["av1", "av01.0.04M.08"], ["vp8", "vp8"]];
      for (const [name, codec] of tries) {
        try {
          const r = await VE.isConfigSupported({ codec, width: 1280, height: 720, bitrate: 2e6, framerate: 30 });
          if (r.supported) webCodecs2.push(name);
        } catch {
        }
      }
    }
    return { threads: threaded(), webCodecs: webCodecs2 };
  }
};
var api = createApi(engine);
var {
  probe,
  transcode,
  thumbnail,
  thumbnails,
  waveform,
  frames,
  samples,
  remux,
  trim,
  extractAudio,
  concat,
  capabilities,
  canEncode,
  canDecode
} = api;
async function preload() {
  release(await acquire());
}
function terminate() {
  const reason = new AbortError("terminated");
  for (const w of queue.splice(0)) w.fail(reason);
  shared?.kill(reason);
  shared = void 0;
  for (const h of pool.splice(0)) h.kill(reason);
}
var index_default = api;
export {
  canDecode,
  canEncode,
  capabilities,
  concat,
  configure,
  index_default as default,
  extractAudio,
  frames,
  preload,
  probe,
  remux,
  samples,
  terminate,
  thumbnail,
  thumbnails,
  transcode,
  trim,
  waveform
};
//# sourceMappingURL=index.js.map