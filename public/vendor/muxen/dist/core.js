// src/errors.ts
var FFmpegError = class extends Error {
  /** Stable: switch on this, not on the message. */
  code;
  /** FFmpeg's last warning/error log lines, when there were any. */
  log;
  constructor(code, message, log = "") {
    super(message);
    this.name = "FFmpegError";
    this.code = code;
    this.log = log;
  }
};
var InvalidArgumentError = class extends FFmpegError {
  constructor(message, log = "") {
    super("INVALID_ARGUMENT", message, log);
    this.name = "InvalidArgumentError";
  }
};
var InvalidInputError = class extends FFmpegError {
  constructor(message, log = "") {
    super("INVALID_INPUT", message, log);
    this.name = "InvalidInputError";
  }
};
var NoStreamError = class extends FFmpegError {
  constructor(message, log = "") {
    super("NO_STREAM", message, log);
    this.name = "NoStreamError";
  }
};
var UnsupportedError = class extends FFmpegError {
  constructor(message, log = "") {
    super("UNSUPPORTED", message, log);
    this.name = "UnsupportedError";
  }
};
var AbortError = class extends FFmpegError {
  constructor(message = "aborted", log = "") {
    super("ABORTED", message, log);
    this.name = "AbortError";
  }
};
var LimitError = class extends FFmpegError {
  constructor(message, log = "") {
    super("LIMIT", message, log);
    this.name = "LimitError";
  }
};
var IoError = class extends FFmpegError {
  constructor(message, log = "") {
    super("IO", message, log);
    this.name = "IoError";
  }
};
var InternalError = class extends FFmpegError {
  constructor(message, log = "") {
    super("INTERNAL", message, log);
    this.name = "InternalError";
  }
};
var CLASSES = {
  INVALID_ARGUMENT: InvalidArgumentError,
  INVALID_INPUT: InvalidInputError,
  NO_STREAM: NoStreamError,
  UNSUPPORTED: UnsupportedError,
  ABORTED: AbortError,
  LIMIT: LimitError,
  IO: IoError,
  INTERNAL: InternalError
};
function makeError(code, message) {
  const Cls = CLASSES[code] ?? InternalError;
  const nl = message.indexOf("\n");
  return nl < 0 ? new Cls(message) : new Cls(message.slice(0, nl), message.slice(nl + 1));
}
function toError(e) {
  if (e instanceof FFmpegError) return e;
  if (e && typeof e === "object" && "code" in e && typeof e.code === "string" && e.code in CLASSES) {
    return makeError(e.code, String(e.message ?? ""));
  }
  const text = e instanceof Error ? e.message : String(e);
  const m = /^([A-Z_]+): ([\s\S]*)$/.exec(text);
  if (m && m[1] in CLASSES) return makeError(m[1], m[2]);
  if (e instanceof Error && e.name === "AbortError") return new AbortError(e.message);
  return e instanceof Error ? e : new InternalError(text);
}

// src/engine.ts
var LOG_LEVELS = { quiet: -8, error: 16, warning: 24, info: 32, verbose: 40, debug: 48 };
function logLevelName(n) {
  if (n <= 16) return "error";
  if (n <= 24) return "warning";
  if (n <= 32) return "info";
  if (n <= 40) return "verbose";
  return "debug";
}

// src/io.ts
function isBlob(v) {
  return typeof Blob !== "undefined" && v instanceof Blob;
}
function isReadableStream(v) {
  return typeof ReadableStream !== "undefined" && v instanceof ReadableStream;
}
function isAsyncIterable(v) {
  return v != null && typeof v[Symbol.asyncIterator] === "function";
}
function isRandomAccess(v) {
  return v != null && typeof v === "object" && typeof v.read === "function" && typeof v.size === "number";
}
function toBytes(v) {
  if (v instanceof Uint8Array) return v;
  if (ArrayBuffer.isView(v)) return new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
  return new Uint8Array(v);
}
function blobSource(blob) {
  return {
    size: blob.size,
    async read(offset, length) {
      return new Uint8Array(await blob.slice(offset, offset + length).arrayBuffer());
    }
  };
}
function chunkBytes(value) {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) return toBytes(value);
  const what = value === null ? "null" : typeof value === "object" ? value.constructor?.name ?? "object" : typeof value;
  throw new InvalidArgumentError(`the input stream yielded ${what}, not bytes (Uint8Array, ArrayBuffer or a typed array)`);
}
function streamReader(src) {
  let cancelled = false;
  if (isReadableStream(src)) {
    const reader = src.getReader();
    return {
      async read() {
        if (cancelled) return null;
        const { value, done } = await reader.read();
        return done ? null : chunkBytes(value);
      },
      cancel() {
        if (cancelled) return;
        cancelled = true;
        reader.cancel().catch(() => {
        });
      }
    };
  }
  const it = src[Symbol.asyncIterator]();
  return {
    async read() {
      if (cancelled) return null;
      const { value, done } = await it.next();
      return done ? null : chunkBytes(value);
    },
    cancel() {
      if (cancelled) return;
      cancelled = true;
      try {
        Promise.resolve(it.return?.()).catch(() => {
        });
      } catch {
      }
    }
  };
}
function commonInput(src) {
  if (src == null) throw new InvalidArgumentError("no input given");
  if (typeof src === "string" || src instanceof URL) return null;
  if (src instanceof ArrayBuffer || ArrayBuffer.isView(src)) return { kind: "bytes", data: toBytes(src) };
  if (isBlob(src)) return { kind: "random", ...blobSource(src) };
  if (isReadableStream(src)) return { kind: "stream", ...streamReader(src) };
  if (isRandomAccess(src)) return { kind: "random", size: src.size, read: src.read.bind(src) };
  if (typeof src === "object") {
    const d = src;
    const format = typeof d.format === "string" ? d.format : void 0;
    const withFormat = (n) => n && format ? { ...n, format } : n;
    if ("data" in d && d.data != null) return withFormat({ kind: "bytes", data: toBytes(d.data) });
    if ("blob" in d && isBlob(d.blob)) return withFormat({ kind: "random", ...blobSource(d.blob) });
    if ("source" in d && isRandomAccess(d.source)) return withFormat({ kind: "random", size: d.source.size, read: d.source.read.bind(d.source) });
    if ("stream" in d && d.stream != null) {
      const r = streamReader(d.stream);
      return withFormat({ kind: "stream", ...r, ...typeof d.size === "number" ? { size: d.size } : {} });
    }
    if (isAsyncIterable(src)) return { kind: "stream", ...streamReader(src) };
    if ("path" in d || "url" in d) return null;
  }
  throw new InvalidArgumentError("unsupported input: pass a path, URL, bytes, Blob, stream or { source }");
}
function descriptorFormat(src) {
  if (src && typeof src === "object" && !(src instanceof URL) && "format" in src && typeof src.format === "string") {
    return src.format;
  }
  return void 0;
}
function commonOutput(target, format) {
  if (typeof target === "string" || target instanceof URL) return null;
  if (typeof WritableStream !== "undefined" && target instanceof WritableStream) {
    const writer = target.getWriter();
    return {
      output: { kind: "sink", ...format ? { format } : {}, write: (chunk) => writer.write(chunk.slice()) },
      finish: () => writer.close(),
      fail: (e) => writer.abort(e).catch(() => {
      })
    };
  }
  const sink = target;
  if (sink && typeof sink.write === "function") {
    return {
      output: {
        kind: "sink",
        ...format ? { format } : {},
        write: (chunk) => {
          const r = sink.write(chunk.slice());
          return typeof r === "boolean" ? void 0 : r;
        },
        ...sink.seek ? { seek: (p) => sink.seek(p) } : {}
      },
      finish: async () => {
        await sink.close?.();
      },
      fail: async () => {
        await sink.close?.();
      }
    };
  }
  return null;
}
function extensionOf(path) {
  const clean = path.split(/[?#]/)[0] ?? "";
  const m = /\.([a-z0-9]+)$/i.exec(clean);
  return m ? m[1].toLowerCase() : void 0;
}
var MIME = {
  mp4: "video/mp4",
  mov: "video/quicktime",
  ipod: "audio/mp4",
  m4a: "audio/mp4",
  "3gp": "video/3gpp",
  webm: "video/webm",
  matroska: "video/x-matroska",
  mkv: "video/x-matroska",
  ogg: "audio/ogg",
  opus: "audio/ogg; codecs=opus",
  mp3: "audio/mpeg",
  adts: "audio/aac",
  aac: "audio/aac",
  wav: "audio/wav",
  flac: "audio/flac",
  aiff: "audio/aiff",
  caf: "audio/x-caf",
  gif: "image/gif",
  apng: "image/apng",
  webp: "image/webp",
  mpegts: "video/mp2t",
  ivf: "video/x-ivf",
  image2: "image/jpeg",
  image2pipe: "image/jpeg",
  mjpeg: "image/jpeg",
  png: "image/png"
};
function mimeTypeFor(format, hasVideo) {
  if (!hasVideo) {
    if (format === "mp4" || format === "mov") return "audio/mp4";
    if (format === "webm") return "audio/webm";
    if (format === "matroska") return "audio/x-matroska";
  }
  return MIME[format] ?? "application/octet-stream";
}
async function httpInput(url, format, init) {
  const fmt = format ? { format } : {};
  const headers = (extra) => ({ ...init?.headers, ...extra });
  const aborted = () => init?.signal?.aborted === true;
  let size = -1;
  let ranges = false;
  try {
    const head = await fetch(url, { ...init, method: "HEAD" });
    if (head.ok) {
      size = Number(head.headers.get("content-length") ?? -1);
      ranges = (head.headers.get("accept-ranges") ?? "").includes("bytes");
    }
  } catch (e) {
    if (aborted()) throw e;
  }
  if (!ranges || !(size > 0)) {
    const probe = await fetch(url, { ...init, headers: headers({ Range: "bytes=0-0" }) });
    const cr = probe.headers.get("content-range");
    if (probe.status === 206 && cr) {
      const total = Number(cr.split("/")[1]);
      if (total > 0) {
        size = total;
        ranges = true;
      }
    } else {
      ranges = false;
    }
    await probe.body?.cancel().catch(() => {
    });
  }
  if (ranges && size > 0) {
    return {
      kind: "random",
      size,
      ...fmt,
      async read(offset, length) {
        const end = Math.min(size, offset + length) - 1;
        if (end < offset) return new Uint8Array();
        const r = await fetch(url, { ...init, headers: headers({ Range: `bytes=${offset}-${end}` }) });
        if (r.status === 416) {
          await r.body?.cancel().catch(() => {
          });
          return new Uint8Array();
        }
        if (!r.ok) {
          await r.body?.cancel().catch(() => {
          });
          throw new IoError(`HTTP ${r.status} reading ${url}`);
        }
        if (r.status === 206) return new Uint8Array(await r.arrayBuffer());
        return sliceOfBody(r, offset, end + 1 - offset);
      }
    };
  }
  const res = await fetch(url, init);
  if (!res.ok || !res.body) {
    await res.body?.cancel().catch(() => {
    });
    throw new IoError(`HTTP ${res.status} for ${url}`);
  }
  return { kind: "stream", ...streamReader(res.body), ...size > 0 ? { size } : {}, ...fmt };
}
async function sliceOfBody(r, offset, length) {
  if (!r.body) return new Uint8Array();
  const out = new Uint8Array(length);
  let filled = 0;
  let at = 0;
  const reader = r.body.getReader();
  try {
    while (filled < length) {
      const { value, done } = await reader.read();
      if (done) break;
      const from = Math.max(0, offset - at);
      if (from < value.length) {
        const part = value.subarray(from, Math.min(value.length, from + length - filled));
        out.set(part, filled);
        filled += part.length;
      }
      at += value.length;
    }
  } finally {
    reader.cancel().catch(() => {
    });
  }
  return out.subarray(0, filled);
}
function isHttpUrl(s) {
  return /^https?:\/\//i.test(s);
}

// src/api.ts
var JOB_KEYS = /* @__PURE__ */ new Set(["signal", "onProgress", "progressInterval", "onLog", "logLevel", "threads", "output"]);
function optionsJson(options) {
  if (!options) return "{}";
  return JSON.stringify(options, (key, value) => JOB_KEYS.has(key) ? void 0 : value);
}
function jobFrom(options) {
  const level = options?.logLevel ?? "warning";
  if (!(level in LOG_LEVELS)) throw new InvalidArgumentError(`logLevel must be one of ${Object.keys(LOG_LEVELS).join(", ")}`);
  const threads = options?.threads ?? 0;
  if (!Number.isInteger(threads) || threads < 0) throw new InvalidArgumentError("threads must be a whole number \u2265 0");
  const onProgress = options?.onProgress;
  const onLog = options?.onLog;
  return {
    signal: options?.signal,
    onProgress: onProgress ? (p) => {
      try {
        onProgress(p);
      } catch {
      }
    } : void 0,
    progressInterval: options?.progressInterval ?? 100,
    onLog: onLog ? (lvl, message) => {
      try {
        onLog({ level: lvl, message });
      } catch {
      }
    } : void 0,
    logLevel: level,
    threads
  };
}
function seconds(t) {
  if (typeof t === "number") {
    if (!Number.isFinite(t)) throw new InvalidArgumentError(`${t} is not a time`);
    return t;
  }
  const s = typeof t === "string" ? t.trim() : "";
  const bad = () => new InvalidArgumentError(`'${String(t)}' is not a time (seconds, "1:02.5" or "1500ms")`);
  if (s.endsWith("ms")) {
    const ms = s.slice(0, -2).trim();
    if (ms === "" || !Number.isFinite(Number(ms))) throw bad();
    return Number(ms) / 1e3;
  }
  const parts = s.split(":");
  if (parts.length > 3 || parts.some((p) => p.trim() === "" || !Number.isFinite(Number(p)))) throw bad();
  return parts.map(Number).reduce((acc, p) => acc * 60 + p, 0);
}
function fault(f, where, e) {
  if (f.error === void 0) {
    f.error = e;
    f.where = where;
  }
  return e;
}
function guardInput(i, f) {
  if (i.kind === "random") {
    const read = i.read;
    return {
      ...i,
      async read(offset, length) {
        try {
          return chunkBytes(await read(offset, length));
        } catch (e) {
          throw fault(f, "input", e);
        }
      }
    };
  }
  if (i.kind === "stream") {
    const read = i.read;
    return {
      ...i,
      async read() {
        try {
          const c = await read();
          return c == null ? null : chunkBytes(c);
        } catch (e) {
          throw fault(f, "input", e);
        }
      }
    };
  }
  return i;
}
function guardOutput(p, f) {
  const o = p.output;
  if (o.kind !== "sink") return p;
  const write = o.write, seek = o.seek;
  return {
    ...p,
    output: {
      ...o,
      write(chunk) {
        try {
          const r = write(chunk);
          return r && typeof r.then === "function" ? Promise.resolve(r).catch((e) => {
            throw fault(f, "output", e);
          }) : r;
        } catch (e) {
          throw fault(f, "output", e);
        }
      },
      ...seek ? {
        seek(pos) {
          try {
            const r = seek(pos);
            return r && typeof r.then === "function" ? Promise.resolve(r).catch((e) => {
              throw fault(f, "output", e);
            }) : r;
          } catch (e) {
            throw fault(f, "output", e);
          }
        }
      } : {}
    }
  };
}
function jobError(e, f) {
  const err = toError(e);
  if (f.error === void 0 || err instanceof FFmpegError && err.code === "ABORTED") return err;
  if (f.error instanceof FFmpegError) return f.error;
  const msg = f.error instanceof Error ? f.error.message : String(f.error);
  const out = new IoError(f.where === "output" ? `writing the output failed: ${msg}` : `reading the input failed: ${msg}`);
  out.cause = f.error;
  return out;
}
function release(inputs) {
  for (const i of inputs) if (i.kind === "stream") try {
    i.cancel?.();
  } catch {
  }
}
var abandoned = typeof FinalizationRegistry !== "undefined" ? new FinalizationRegistry((close) => close()) : void 0;
function readerState(signal) {
  const abort = new AbortController();
  const onAbort = () => abort.abort();
  if (signal?.aborted) abort.abort();
  else signal?.addEventListener("abort", onAbort, { once: true });
  return { done: false, abort, unlink: () => signal?.removeEventListener("abort", onAbort) };
}
function closeReader(st) {
  if (st.closing) return st.closing;
  st.done = true;
  abandoned?.unregister(st);
  st.unlink();
  const opened = st.opened;
  st.closing = (async () => {
    st.abort.abort();
    if (!opened) return;
    const r = await opened.catch(() => null);
    try {
      await r?.close();
    } finally {
      if (st.input) release([st.input]);
    }
  })();
  return st.closing;
}
function finalizer(st) {
  return () => {
    void closeReader(st).catch(() => {
    });
  };
}
function createApi(engine) {
  async function input(src, signal) {
    const own = engine.input ? await engine.input(src, signal) : null;
    if (own) return own;
    const common = commonInput(src);
    if (common) return common;
    const format = descriptorFormat(src);
    let url;
    if (typeof src === "string") url = src;
    else if (src instanceof URL) url = src.href;
    else if (src && typeof src === "object" && "path" in src) url = src.path;
    else if (src && typeof src === "object" && "url" in src) url = String(src.url);
    else throw new InvalidArgumentError("unsupported input");
    return { kind: "url", url, ...format ? { format } : {} };
  }
  async function output(target, format) {
    if (target === void 0) return { output: { kind: "memory", ...format ? { format } : {} } };
    const own = engine.output ? await engine.output(target, format) : null;
    if (own) return own;
    const common = commonOutput(target, format);
    if (common) return common;
    if (typeof target === "string" || target instanceof URL) {
      const url = typeof target === "string" ? target : target.href;
      return { output: { kind: "url", url, ...format ? { format } : {} } };
    }
    throw new InvalidArgumentError("unsupported output: pass a path, a WritableStream or { write(chunk) }");
  }
  function checkSignal(options) {
    if (options?.signal?.aborted) throw new AbortError();
  }
  async function run(fn) {
    try {
      return await fn();
    } catch (e) {
      throw toError(e);
    }
  }
  async function execute(task, sources, options, coreOptions, target) {
    checkSignal(options);
    const signal = options?.signal;
    const f = {};
    const inputs = [];
    try {
      const settled = await Promise.allSettled(sources.map((s) => input(s, signal)));
      for (const r of settled) if (r.status === "fulfilled") inputs.push(r.value);
      for (const r of settled) if (r.status === "rejected") throw r.reason;
      const job = jobFrom(options);
      const prepared = target ? guardOutput(await target(), f) : void 0;
      try {
        checkSignal(options);
        const r = await engine.run(task, inputs.map((i) => guardInput(i, f)), prepared?.output ?? null, optionsJson(coreOptions), job);
        await prepared?.finish?.();
        return r;
      } catch (e) {
        const err = jobError(e, f);
        await prepared?.fail?.(err);
        throw err;
      }
    } catch (e) {
      if (signal?.aborted) throw new AbortError();
      throw e;
    } finally {
      release(inputs);
    }
  }
  const api = {
    engine: engine.name,
    probe(src, options) {
      return run(async () => {
        const r = await execute("probe", [src], options, options);
        return JSON.parse(r.json);
      });
    },
    transcode(src, options = {}) {
      if (isGraphJob(src)) return graphTranscode(src);
      return run(async () => {
        const sources = Array.isArray(src) ? src : [src];
        if (sources.length === 0) throw new InvalidArgumentError("transcode needs at least one input");
        const format = options.format;
        const opts = { ...options };
        if (typeof opts.video === "string") opts.video = { codec: opts.video };
        if (typeof opts.audio === "string") opts.audio = { codec: opts.audio };
        const r = await execute("transcode", sources, options, opts, () => output(options.output, format));
        const result = JSON.parse(r.json);
        if (r.data) result.data = r.data;
        result.mimeType = mimeTypeFor(result.format, result.video != null);
        return result;
      });
    },
    thumbnail(src, options) {
      return run(async () => {
        const r = await execute("thumbnail", [src], options, options);
        const meta = JSON.parse(r.json);
        return { ...meta, data: r.data ?? new Uint8Array() };
      });
    },
    thumbnails(src, options) {
      return run(async () => {
        checkSignal(options);
        const { count, times, ...rest } = options;
        if (times) {
          if (!Array.isArray(times)) throw new InvalidArgumentError("times must be an array");
          times.forEach(seconds);
          if (times.length === 0) return [];
          if (times.length > 1e3) throw new InvalidArgumentError("at most 1000 times");
        } else if (count !== void 0 && (!Number.isInteger(count) || count < 1 || count > 1e3)) {
          throw new InvalidArgumentError("count must be 1\u20131000");
        }
        const r = await execute("thumbnail", [src], options, times ? { ...rest, times } : { ...rest, count: count ?? 8 });
        const meta = JSON.parse(r.json);
        const bytes = r.data ?? new Uint8Array();
        let at = 0;
        return meta.images.map(({ size, ...m }) => {
          const data = bytes.slice(at, at + size);
          at += size;
          return { ...m, data };
        });
      });
    },
    waveform(src, options) {
      return run(async () => {
        const r = await execute("waveform", [src], options, options);
        const meta = JSON.parse(r.json);
        const bytes = r.data ?? new Uint8Array(meta.buckets * 8);
        const all = new Float32Array(meta.buckets * 2);
        new Uint8Array(all.buffer).set(bytes.subarray(0, meta.buckets * 8));
        return {
          peaks: all.subarray(0, meta.buckets),
          rms: all.subarray(meta.buckets),
          duration: meta.duration,
          sampleRate: meta.sampleRate,
          channels: meta.channels
        };
      });
    },
    frames(src, options) {
      return reader("frames", src, options, (f) => ({
        time: f.time,
        duration: f.duration,
        width: f.width,
        height: f.height,
        pixelFormat: f.format,
        keyframe: f.keyframe,
        data: f.data,
        planes: f.planes
      }));
    },
    samples(src, options) {
      return reader("samples", src, options, (f) => {
        const aligned = f.data.byteOffset % 4 === 0 ? f.data : f.data.slice();
        const data = f.format === "s16" ? new Int16Array(aligned.buffer, aligned.byteOffset, aligned.byteLength / 2) : new Float32Array(aligned.buffer, aligned.byteOffset, aligned.byteLength / 4);
        return { time: f.time, duration: f.duration, sampleRate: f.sampleRate, channels: f.channels, samples: f.samples, format: f.format, data };
      });
    },
    remux(src, options = {}) {
      return api.transcode(src, { ...options, video: options.video ?? "copy", audio: options.audio ?? "copy" });
    },
    trim(src, options) {
      const { exact = true, ...rest } = options;
      if (rest.start === void 0 && rest.end === void 0 && rest.duration === void 0)
        return Promise.reject(new InvalidArgumentError("trim needs start, end or duration"));
      return api.transcode(src, exact ? rest : { ...rest, video: rest.video ?? "copy", audio: rest.audio ?? "copy" });
    },
    extractAudio(src, options = {}) {
      const format = options.format ?? (typeof options.output === "string" ? void 0 : "m4a");
      return api.transcode(src, { ...options, ...format ? { format } : {}, video: false });
    },
    concat(inputs, options) {
      if (!Array.isArray(inputs) || inputs.length === 0) return Promise.reject(new InvalidArgumentError("concat needs inputs"));
      return api.transcode(inputs, options);
    },
    async capabilities() {
      return capsPromise ??= (async () => {
        const core = JSON.parse(await engine.capabilities());
        const extra = engine.extraCapabilities ? await engine.extraCapabilities() : {};
        return { engine: engine.name, ...core, ...extra };
      })();
    },
    async canEncode(codec) {
      const caps = await api.capabilities();
      const c = codec.toLowerCase();
      const alias = { h265: "hevc", avc: "h264", mp3: "mp3", jpeg: "mjpeg", jpg: "mjpeg" };
      const want = alias[c] ?? c;
      return caps.encoders.some((e) => e.name === c || e.codec === want);
    },
    async canDecode(codec) {
      const caps = await api.capabilities();
      const c = codec.toLowerCase();
      return caps.decoders.some((d) => d.name === c || d.codec === c);
    }
  };
  let capsPromise;
  function graphTranscode(job) {
    return run(async () => {
      const { inputs, files = {}, ...options } = job;
      if (!Array.isArray(inputs) || inputs.length === 0) throw new InvalidArgumentError("inputs must be a non-empty array");
      if (options.graph !== void 0 && typeof options.graph !== "string") throw new InvalidArgumentError("graph must be a string");
      if (typeof files !== "object" || files === null || Array.isArray(files)) throw new InvalidArgumentError("files must be an object of name \u2192 source");
      const list = inputs.map((i) => isGraphInput(i) ? i : { input: i });
      const names = Object.keys(files);
      const sources = [...list.map((i) => i.input), ...names.map((n) => files[n])];
      const opts = { ...options };
      if (typeof opts.video === "string") opts.video = { codec: opts.video };
      if (typeof opts.audio === "string") opts.audio = { codec: opts.audio };
      const core = { ...opts, inputs: list.map(({ input: _i, ...rest }) => rest), files: names };
      const r = await execute("transcode", sources, options, core, () => output(options.output, options.format));
      const result = JSON.parse(r.json);
      if (r.data) result.data = r.data;
      result.mimeType = mimeTypeFor(result.format, result.video != null);
      return result;
    });
  }
  function reader(kind, src, options, map) {
    let st = readerState(options?.signal);
    let opts = options;
    let closed = false;
    const endAbs = options?.end !== void 0 ? seconds(options.end) : options?.duration !== void 0 ? seconds(options.start ?? 0) + seconds(options.duration) : void 0;
    const open = (s) => s.opened ??= (async () => {
      checkSignal(opts);
      const f = {};
      try {
        const job = jobFrom(opts);
        s.input = await input(src, s.abort.signal);
        if (s.abort.signal.aborted) throw new AbortError();
        return await engine.open(kind, guardInput(s.input, f), optionsJson(opts), { ...job, signal: s.abort.signal });
      } catch (e) {
        if (s.abort.signal.aborted) throw new AbortError();
        throw jobError(e, f);
      }
    })();
    const close = () => {
      closed = true;
      return closeReader(st);
    };
    const it = {
      async info() {
        return JSON.parse((await open(st)).info);
      },
      async next() {
        while (true) {
          const s = st;
          if (s.done) return { value: void 0, done: true };
          try {
            const r = await open(s);
            if (s !== st) continue;
            if (s.done) return { value: void 0, done: true };
            const f = await r.next();
            if (s !== st) continue;
            if (!f) {
              await closeReader(s);
              return { value: void 0, done: true };
            }
            return { value: map(f), done: false };
          } catch (e) {
            if (s !== st) continue;
            await closeReader(s);
            throw toError(e);
          }
        }
      },
      async seek(time) {
        if (closed) throw new InvalidArgumentError("the reader is closed");
        const t = seconds(time);
        if (t < 0) throw new InvalidArgumentError("seek: the time must be \u2265 0");
        if (st.input?.kind === "stream")
          throw new InvalidArgumentError("seek needs an input that can be read again: a path, URL, bytes, Blob or random-access source");
        checkSignal(options);
        const old = st;
        st = readerState(options?.signal);
        if (endAbs !== void 0 && t >= endAbs) st.done = true;
        abandoned?.register(it, finalizer(st), st);
        opts = { ...options, start: t, end: endAbs, duration: void 0 };
        await closeReader(old);
      },
      async return() {
        await close();
        return { value: void 0, done: true };
      },
      close,
      [Symbol.asyncIterator]() {
        return it;
      }
    };
    abandoned?.register(it, finalizer(st), st);
    return it;
  }
  return api;
}
function isGraphJob(x) {
  return typeof x === "object" && x !== null && !Array.isArray(x) && Array.isArray(x.inputs);
}
function isGraphInput(x) {
  return typeof x === "object" && x !== null && !ArrayBuffer.isView(x) && "input" in x;
}
function formatFromPath(path) {
  const ext = extensionOf(path);
  return ext === "m4a" ? "ipod" : ext === "mkv" ? "matroska" : ext;
}

// src/presets.ts
var presets = {
  /** MP4 that plays everywhere: H.264 ≤ 1080p ≤ 30 fps, AAC 128 kb/s, index first. */
  web: {
    format: "mp4",
    video: { codec: "h264", maxSize: 1920, maxFps: 30, quality: 65, preset: "balanced" },
    audio: { codec: "aac", bitrate: 128e3, channels: 2 },
    faststart: true
  },
  /** Phone upload: 720p H.264 at a modest bitrate, stripped of location and device tags. */
  upload: {
    format: "mp4",
    video: { codec: "h264", maxSize: 1280, maxFps: 30, quality: 55, preset: "fast" },
    audio: { codec: "aac", bitrate: 96e3, channels: 2 },
    metadata: "strip",
    faststart: true
  },
  /** Small, quick previews: 480p, fast settings. */
  preview: {
    format: "mp4",
    video: { codec: "h264", maxSize: 854, maxFps: 30, quality: 45, preset: "fastest" },
    audio: { codec: "aac", bitrate: 64e3, channels: 1 },
    faststart: true
  },
  /** Open web formats: VP9 + Opus in WebM. */
  webm: {
    format: "webm",
    video: { codec: "vp9", maxSize: 1920, quality: 65, preset: "fast" },
    audio: { codec: "opus", bitrate: 96e3 }
  },
  /** Speech: mono Opus at 32 kb/s. */
  voice: {
    format: "ogg",
    video: false,
    audio: { codec: "opus", bitrate: 32e3, channels: 1, sampleRate: 48e3 }
  },
  /** Music for the web: AAC 192 kb/s in M4A. */
  music: {
    format: "m4a",
    video: false,
    audio: { codec: "aac", bitrate: 192e3 }
  },
  /** A looping GIF: 12 fps, 480 px wide, palette per clip. */
  gif: {
    format: "gif",
    video: { codec: "gif", width: 480, fps: 12 },
    audio: false
  }
};
export {
  AbortError,
  FFmpegError,
  InternalError,
  InvalidArgumentError,
  InvalidInputError,
  IoError,
  LOG_LEVELS,
  LimitError,
  NoStreamError,
  UnsupportedError,
  blobSource,
  chunkBytes,
  commonInput,
  commonOutput,
  createApi,
  descriptorFormat,
  extensionOf,
  formatFromPath,
  httpInput,
  isAsyncIterable,
  isBlob,
  isHttpUrl,
  isRandomAccess,
  isReadableStream,
  logLevelName,
  makeError,
  mimeTypeFor,
  presets,
  seconds,
  streamReader,
  toBytes,
  toError
};
//# sourceMappingURL=index.js.map