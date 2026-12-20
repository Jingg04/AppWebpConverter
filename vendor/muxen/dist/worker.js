// src/worker.ts
var scope = globalThis;
var isNode = typeof process !== "undefined" && !!process.versions?.node && typeof window === "undefined" && typeof globalThis.WorkerGlobalScope === "undefined";
var mod;
var heapView;
var sources = /* @__PURE__ */ new Map();
var sinks = /* @__PURE__ */ new Map();
var nextIoId = 1;
var waiting = /* @__PURE__ */ new Map();
var early = /* @__PURE__ */ new Map();
var starting;
var jobOf = /* @__PURE__ */ new Map();
function heap() {
  const buf = mod.wasmMemory.buffer;
  if (!heapView || heapView.buffer !== buf) heapView = new Uint8Array(buf);
  return heapView;
}
function post(m, transfer = []) {
  scope.postMessage(m, transfer);
}
function blobSource(blob) {
  const reader = new FileReaderSync();
  return {
    size: blob.size,
    read(offset, length) {
      return new Uint8Array(reader.readAsArrayBuffer(blob.slice(offset, offset + length)));
    }
  };
}
function bytesSource(data) {
  return { size: data.length, read: (o, l) => data.subarray(o, o + l) };
}
function httpSource(url, size) {
  return {
    size,
    read(offset, length) {
      const xhr = new XMLHttpRequest();
      xhr.open("GET", url, false);
      xhr.responseType = "arraybuffer";
      xhr.setRequestHeader("Range", `bytes=${offset}-${Math.min(size, offset + length) - 1}`);
      xhr.send();
      if (xhr.status !== 206 && xhr.status !== 200) return null;
      const buf = new Uint8Array(xhr.response);
      return xhr.status === 200 ? buf.subarray(offset, offset + length) : buf;
    }
  };
}
function nativeInput(i) {
  if (i.kind === "path") return { kind: "url", url: i.path, ...i.format ? { format: i.format } : {} };
  const id = nextIoId++;
  const src = i.kind === "blob" ? blobSource(i.blob) : i.kind === "bytes" ? bytesSource(i.data) : httpSource(i.url, i.size);
  sources.set(id, src);
  return { kind: "js", id, size: src.size, ...i.format ? { format: i.format } : {} };
}
function chunkSink(jobId) {
  let parts = [];
  let bytes = 0;
  const flush = () => {
    if (!bytes) return;
    const out = new Uint8Array(bytes);
    let o = 0;
    for (const p of parts) {
      out.set(p, o);
      o += p.length;
    }
    parts = [];
    bytes = 0;
    post({ t: "chunk", id: jobId, data: out }, [out.buffer]);
  };
  return {
    seekable: false,
    write(data) {
      parts.push(data.slice());
      bytes += data.length;
      if (bytes >= 1 << 20) flush();
    },
    finish: flush
  };
}
async function opfsSink(handle2) {
  const access = await handle2.createSyncAccessHandle();
  access.truncate(0);
  let pos = 0;
  return {
    seekable: true,
    write(data) {
      access.write(data, { at: pos });
      pos += data.length;
    },
    seek(p) {
      pos = p;
    },
    finish() {
      access.flush();
      access.close();
    }
  };
}
async function nativeOutput(o, jobId) {
  if (!o) return { json: null };
  const format = o.format ? { format: o.format } : {};
  if (o.kind === "memory") return { json: { kind: "memory", ...format } };
  const sink = o.kind === "opfs" ? await opfsSink(o.handle) : chunkSink(jobId);
  const id = nextIoId++;
  sinks.set(id, sink);
  return { json: { kind: "sink", id, seekable: sink.seekable, ...format }, sink, id };
}
function hasWebCodecs() {
  return typeof globalThis.VideoEncoder === "function" && typeof globalThis.VideoFrame === "function";
}
var AVC_LEVELS = [
  [30, 1620, 40500, 1e4],
  [31, 3600, 108e3, 14e3],
  [32, 5120, 216e3, 2e4],
  [40, 8192, 245760, 2e4],
  [41, 8192, 245760, 5e4],
  [42, 8704, 522240, 5e4],
  [50, 22080, 589824, 135e3],
  [51, 36864, 983040, 24e4],
  [52, 36864, 2073600, 24e4],
  [60, 139264, 4177920, 24e4],
  [61, 139264, 8355840, 48e4],
  [62, 139264, 16711680, 8e5]
];
function avcCodecString(profile, width, height, fps, bitrate) {
  const mbs = Math.ceil(width / 16) * Math.ceil(height / 16);
  const kbps = bitrate / 1e3 / (profile === "high" ? 1.25 : 1);
  const side = Math.max(Math.ceil(width / 16), Math.ceil(height / 16));
  const level = AVC_LEVELS.find(([, fs, mbps, br]) => mbs <= fs && mbs * fps <= mbps && kbps <= br && side * side <= fs * 8)?.[0] ?? 62;
  const [idc, constraints] = profile === "baseline" ? [66, 224] : profile === "main" ? [77, 64] : [100, 0];
  const hex = (n) => n.toString(16).padStart(2, "0");
  return `avc1.${hex(idc)}${hex(constraints)}${hex(level)}`;
}
async function encoderConfig(cfg, mode) {
  const profiles = cfg.profile ? [cfg.profile] : ["high", "main", "baseline"];
  const accels = mode === "require" ? ["prefer-hardware"] : ["prefer-hardware", "no-preference"];
  for (const accel of accels) {
    for (const profile of profiles) {
      const config = {
        codec: avcCodecString(profile, cfg.width, cfg.height, cfg.frameRate, cfg.bitrate),
        width: cfg.width,
        height: cfg.height,
        bitrate: cfg.bitrate,
        framerate: cfg.frameRate,
        bitrateMode: "variable",
        latencyMode: "quality",
        // "realtime" may drop frames
        hardwareAcceleration: accel,
        avc: { format: "avc" }
      };
      try {
        const r = await VideoEncoder.isConfigSupported(config);
        if (r.supported) return { config, hardware: accel === "prefer-hardware" };
      } catch {
      }
    }
  }
  return null;
}
async function transcodeWithWebCodecs(m, inputs, out) {
  const M = mod;
  starting = m.id;
  const sid = withStrings(
    [JSON.stringify(inputs), JSON.stringify(out.json), m.options, jobJson(m.job)],
    (i, o, opt, j) => M._ffb_session_open(i, o, opt, j)
  );
  starting = void 0;
  jobOf.set(sid, m.id);
  nativeOf.set(m.id, sid);
  let encoder;
  const call = async (fn) => {
    fn();
    const [ok, json, data, code] = await await_(sid);
    if (!ok) throw Object.assign(new Error(json), { code });
    return { json, data };
  };
  try {
    const cfg = JSON.parse((await call(() => {
    })).json);
    let chosen = null;
    if (cfg) {
      chosen = await encoderConfig(cfg, m.job.webcodecs);
      if (!chosen) {
        if (m.job.webcodecs === "require")
          return { ok: false, code: "UNSUPPORTED", json: `this browser has no hardware H.264 encoder for ${cfg.width}\xD7${cfg.height} at ${cfg.frameRate} fps (WebCodecs)` };
        log(m, "info", `[muxen] WebCodecs can't encode ${cfg.width}\xD7${cfg.height} H.264 here: the WebAssembly encoder does`);
        return null;
      }
      let failure;
      let first = true;
      let wake;
      const enc = new VideoEncoder({
        output(chunk, meta) {
          if (failure) return;
          const bytes = new Uint8Array(chunk.byteLength);
          chunk.copyTo(bytes);
          const p = M._ffb_malloc(bytes.length) >>> 0;
          heap().set(bytes, p);
          let cp = 0, cl = 0;
          const desc = first ? meta?.decoderConfig?.description : void 0;
          if (desc) {
            const d = desc instanceof ArrayBuffer || typeof SharedArrayBuffer !== "undefined" && desc instanceof SharedArrayBuffer ? new Uint8Array(desc) : new Uint8Array(desc.buffer, desc.byteOffset, desc.byteLength);
            cl = d.length;
            cp = M._ffb_malloc(cl) >>> 0;
            heap().set(d, cp);
          }
          first = false;
          M._ffb_session_packet(sid, p, bytes.length, chunk.timestamp, chunk.type === "key" ? 1 : 0, cp, cl);
        },
        error(e) {
          failure ??= e;
          wake?.();
        }
      });
      encoder = enc;
      enc.configure(chosen.config);
      const roomy = () => enc.encodeQueueSize <= 2 || failure || enc.state !== "configured";
      const room = () => new Promise((resolve) => {
        const done = () => {
          clearTimeout(timer);
          enc.removeEventListener?.("dequeue", done);
          wake = void 0;
          resolve();
        };
        const timer = setTimeout(done, 4);
        wake = done;
        enc.addEventListener?.("dequeue", done);
      });
      const colorSpace = {
        ...cfg.colour.primaries ? { primaries: cfg.colour.primaries } : {},
        ...cfg.colour.transfer ? { transfer: cfg.colour.transfer } : {},
        ...cfg.colour.matrix ? { matrix: cfg.colour.matrix } : {},
        fullRange: cfg.colour.fullRange
      };
      while (true) {
        const { json, data } = await call(() => M._ffb_session_next(sid));
        if (failure) throw failure;
        if (json === "null") break;
        const f = JSON.parse(json);
        const frame = new VideoFrame(data, {
          format: "I420",
          codedWidth: f.width,
          codedHeight: f.height,
          timestamp: f.timestamp,
          duration: f.duration,
          colorSpace
        });
        try {
          enc.encode(frame, { keyFrame: f.keyframe });
        } finally {
          frame.close();
        }
        while (!roomy()) await room();
        if (failure) throw failure;
      }
      await enc.flush();
      if (failure) throw failure;
      enc.close();
      encoder = void 0;
    } else {
      await call(() => M._ffb_session_next(sid));
    }
    const name = str(cfg ? "webcodecs" : "");
    const r = await call(() => M._ffb_session_finish(sid, name, chosen?.hardware ? 1 : 0)).finally(() => M._ffb_free(name));
    return { ok: true, json: r.json, ...r.data ? { data: r.data } : {}, code: "" };
  } catch (e) {
    const err = e;
    const code = err.code ?? (err.name === "AbortError" ? "ABORTED" : "INTERNAL");
    if (code === "UNSUPPORTED" && /reorders frames/.test(err.message) && m.job.webcodecs === "prefer" && m.output?.kind !== "chunks") {
      log(m, "info", `[muxen] ${err.message}: the WebAssembly encoder makes it instead`);
      return null;
    }
    return { ok: false, json: err.message, code };
  } finally {
    try {
      encoder?.close();
    } catch {
    }
    jobOf.delete(sid);
    nativeOf.delete(m.id);
    M._ffb_session_close(sid);
  }
}
function log(m, level, message) {
  if (m.job.log) post({ t: "log", id: m.id, level, message });
}
function str(s) {
  return mod.stringToNewUTF8(s);
}
function withStrings(values, fn) {
  const ptrs = values.map(str);
  try {
    return fn(...ptrs);
  } finally {
    for (const p of ptrs) mod._ffb_free(p);
  }
}
function await_(nativeId) {
  const e = early.get(nativeId);
  if (e) {
    early.delete(nativeId);
    return Promise.resolve(e);
  }
  return new Promise((resolve) => waiting.set(nativeId, (ok, json, data, code) => resolve([ok, json, data, code])));
}
async function load(variant, base) {
  let create;
  if (base) {
    const url = new URL(`muxen-${variant}.mjs`, base).href;
    create = (await import(
      /* @vite-ignore */
      /* webpackIgnore: true */
      url
    )).default;
  } else {
    create = variant === "mt" ? (
      // @ts-ignore: generated by Emscripten, untyped
      (await import("../wasm/muxen-mt.mjs")).default
    ) : (
      // @ts-ignore: generated by Emscripten, untyped
      (await import("../wasm/muxen-st.mjs")).default
    );
  }
  const level = (n) => n <= 16 ? "error" : n <= 24 ? "warning" : n <= 32 ? "info" : n <= 40 ? "verbose" : "debug";
  mod = await create({
    ...base ? { locateFile: (f) => new URL(f, base).href } : {},
    // The module aborted (out of memory, a trap): nothing on it can run again.
    onAbort(what) {
      fatal(`aborted: ${String(what)}`);
    },
    ffbSourceRead(id, offset, dst, len) {
      const s = sources.get(id);
      if (!s) return -1;
      try {
        const bytes = s.read(offset, len);
        if (!bytes) return -1;
        heap().set(bytes, dst);
        return bytes.length;
      } catch {
        return -1;
      }
    },
    ffbSinkWrite(id, src, len) {
      const s = sinks.get(id);
      if (!s) return -1;
      try {
        s.write(heap().subarray(src, src + len));
        return 0;
      } catch {
        return -1;
      }
    },
    ffbSinkSeek(id, pos) {
      const s = sinks.get(id);
      if (!s?.seek) return -1;
      s.seek(pos);
      return pos;
    },
    ffbEvent(nativeId, kind, text) {
      const msg = mod.UTF8ToString(text);
      mod._ffb_free(text);
      const id = jobOf.get(nativeId) ?? starting;
      if (id === void 0) return;
      if (kind === 0) post({ t: "progress", id, progress: JSON.parse(msg) });
      else {
        const tab = msg.indexOf("	");
        post({ t: "log", id, level: level(Number(msg.slice(0, tab))), message: msg.slice(tab + 1) });
      }
    },
    ffbComplete(nativeId, ok, json, data, len, code) {
      const text = mod.UTF8ToString(json);
      const c = mod.UTF8ToString(code);
      const bytes = len > 0 ? heap().slice(data, data + len) : void 0;
      mod._ffb_free(json);
      mod._ffb_free(code);
      if (data) mod._ffb_free(data);
      const w = waiting.get(nativeId);
      if (w) {
        waiting.delete(nativeId);
        w(ok === 1, text, bytes, c);
      } else {
        early.set(nativeId, [ok === 1, text, bytes, c]);
      }
    }
  });
}
var nativeOf = /* @__PURE__ */ new Map();
var LEVELS = { quiet: -8, error: 16, warning: 24, info: 32, verbose: 40, debug: 48 };
function jobJson(job) {
  return JSON.stringify({
    threads: job.threads,
    progressInterval: job.progressInterval,
    logLevel: LEVELS[job.logLevel] ?? 24,
    progress: job.progress,
    log: job.log
  });
}
async function handle(m) {
  switch (m.t) {
    case "init": {
      try {
        await load(m.variant, m.base);
        const p = mod._ffb_version();
        const version = mod.UTF8ToString(p);
        mod._ffb_free(p);
        post({ t: "ready", version });
        if (m.warm) mod._ffb_warm?.(m.warm);
      } catch (e) {
        post({ t: "error", id: -1, code: "INTERNAL", message: `can't load the WebAssembly module: ${e.message}` });
      }
      return;
    }
    case "caps": {
      const p = mod._ffb_capabilities();
      const json = mod.UTF8ToString(p);
      mod._ffb_free(p);
      post({ t: "done", id: m.id, json });
      return;
    }
    case "run": {
      const ioIds = [];
      let out;
      try {
        const inputs = m.inputs.map((i) => {
          const n = nativeInput(i);
          if (n.id) ioIds.push(n.id);
          return n;
        });
        out = await nativeOutput(m.output, m.id);
        const kinds = ["probe", "transcode", "thumbnail", "waveform"];
        if (!kinds.includes(m.task)) throw new Error(`unknown task ${m.task}`);
        if (m.task === "transcode" && m.job.webcodecs && hasWebCodecs()) {
          const r = await transcodeWithWebCodecs(m, inputs, out);
          if (r) {
            out.sink?.finish?.();
            if (r.ok) post({ t: "done", id: m.id, json: r.json, ...r.data ? { data: r.data } : {} }, r.data ? [r.data.buffer] : []);
            else post({ t: "error", id: m.id, code: r.code, message: r.json });
            return;
          }
          out.sink?.finish?.();
          if (out.id) sinks.delete(out.id);
          for (const id of ioIds.splice(0)) sources.delete(id);
          inputs.splice(0, inputs.length, ...m.inputs.map((i) => {
            const n = nativeInput(i);
            if (n.id) ioIds.push(n.id);
            return n;
          }));
          out = await nativeOutput(m.output, m.id);
        }
        starting = m.id;
        const nativeId = withStrings(
          [m.task, JSON.stringify(inputs), JSON.stringify(out.json), m.options, jobJson(m.job)],
          (k, i, o, opt, j) => mod._ffb_start(k, i, o, opt, j)
        );
        starting = void 0;
        jobOf.set(nativeId, m.id);
        nativeOf.set(m.id, nativeId);
        const [ok, json, data, code] = await await_(nativeId);
        jobOf.delete(nativeId);
        nativeOf.delete(m.id);
        out.sink?.finish?.();
        if (ok) post({ t: "done", id: m.id, json, ...data ? { data } : {} }, data ? [data.buffer] : []);
        else post({ t: "error", id: m.id, code, message: json });
      } catch (e) {
        if (e instanceof WebAssembly.RuntimeError) throw e;
        post({ t: "error", id: m.id, code: "INTERNAL", message: e.message });
      } finally {
        for (const id of ioIds) sources.delete(id);
        if (out?.id) sinks.delete(out.id);
      }
      return;
    }
    case "cancel": {
      const n = nativeOf.get(m.id);
      if (n !== void 0) mod._ffb_cancel(n);
      return;
    }
    case "open": {
      const n = nativeInput(m.input);
      const nativeId = withStrings([m.kind, JSON.stringify(n), m.options, jobJson(m.job)], (k, i, o, j) => mod._ffb_reader_open(k, i, o, j));
      nativeOf.set(m.id, nativeId);
      readerIo.set(m.id, n.id);
      const [ok, json, , code] = await await_(nativeId);
      if (ok) post({ t: "done", id: m.id, json });
      else post({ t: "error", id: m.id, code, message: json });
      return;
    }
    case "next": {
      const nativeId = nativeOf.get(m.reader);
      if (nativeId === void 0) return post({ t: "done", id: m.id, json: "null" });
      mod._ffb_reader_next(nativeId);
      const [ok, json, data, code] = await await_(nativeId);
      if (ok) post({ t: "done", id: m.id, json, ...data ? { data } : {} }, data ? [data.buffer] : []);
      else post({ t: "error", id: m.id, code, message: json });
      return;
    }
    case "close": {
      const nativeId = nativeOf.get(m.reader);
      if (nativeId !== void 0) mod._ffb_reader_close(nativeId);
      nativeOf.delete(m.reader);
      const io = readerIo.get(m.reader);
      if (io) sources.delete(io);
      readerIo.delete(m.reader);
      post({ t: "done", id: m.id, json: "null" });
      return;
    }
  }
}
var readerIo = /* @__PURE__ */ new Map();
var dead = false;
function fatal(message) {
  if (dead) return;
  dead = true;
  post({ t: "fatal", message });
}
async function safely(m) {
  try {
    if (dead) throw new Error("the module aborted");
    await handle(m);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (e instanceof WebAssembly.RuntimeError || /^Aborted\(/.test(message)) fatal(message);
    else if ("id" in m) post({ t: "error", id: m.id, code: "INTERNAL", message });
    else fatal(message);
  }
}
if (isNode) {
  const { parentPort } = await import(
    /* @vite-ignore */
    "worker_threads"
  );
  scope.postMessage = (m, t) => parentPort.postMessage(m, t);
  parentPort.on("message", (m) => void safely(m));
} else {
  scope.onmessage = (e) => void safely(e.data);
}
export {
  avcCodecString
};
//# sourceMappingURL=worker.js.map