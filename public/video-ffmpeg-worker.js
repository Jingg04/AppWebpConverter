/* File-based video processing. The core and all media stay on the device. */
let corePromise;

function getCore() {
  if (!corePromise) {
    corePromise = (async () => {
      const directory = "vendor/ffmpeg-core/";
      const coreUrl = new URL(directory + "ffmpeg-core.js", self.location.href).href;
      const wasmUrl = new URL(directory + "ffmpeg-core.wasm", self.location.href).href;
      importScripts(coreUrl);
      return self.createFFmpegCore({
        mainScriptUrlOrBlob: `${coreUrl}#${btoa(JSON.stringify({ wasmURL: wasmUrl }))}`
      });
    })();
  }
  return corePromise;
}

self.onmessage = async ({ data }) => {
  let core;
  let mounted = false;
  const logs = [];
  try {
    core = await getCore();
    self.postMessage({ type: "ready" });
    core.setLogger(({ message }) => {
      logs.push(message);
      if (logs.length > 30) logs.shift();
    });
    let lastUpdate = 0;
    let passIndex = 0;
    const passCount = data.passes?.length || 1;
    core.setProgress((progress) => {
      const now = Date.now();
      if (now - lastUpdate > 200) {
        lastUpdate = now;
        self.postMessage({ type: "progress", ...progress, passIndex, passCount });
      }
    });
    const extension = String(data.file.name || "").split(".").pop().toLowerCase();
    const safeExtension = /^[a-z0-9]{1,8}$/.test(extension) ? extension : "bin";
    const input = `/input/source.${safeExtension}`;
    const source = new File([data.file], `source.${safeExtension}`);
    core.FS.mkdir("/input");
    if (!core.FS.filesystems.WORKERFS) throw new Error("This browser cannot mount local video files.");
    core.FS.mount(core.FS.filesystems.WORKERFS, { files: [source] }, "/input");
    mounted = true;

    if (data.type === "probe") {
      core.ffprobe("-v", "error", "-show_format", "-show_streams", "-of", "json", "-o", "/probe.json", input);
      const code = core.ret;
      core.reset();
      if (code !== 0 && !core.FS.analyzePath("/probe.json").exists) throw new Error(`The video could not be inspected (${code}).`);
      const probe = JSON.parse(core.FS.readFile("/probe.json", { encoding: "utf8" }));
      core.FS.unlink("/probe.json");
      self.postMessage({ type: "probe", probe });
    } else if (data.type === "encode") {
      const output = `/output.${data.extension}`;
      for (const pass of data.passes) {
        self.postMessage({ type: "pass", passIndex, passCount });
        const args = pass.map((arg) => arg === "@INPUT" ? input : arg === "@OUTPUT" ? output : arg);
        core.exec(...args);
        const code = core.ret;
        core.reset();
        if (code !== 0) throw new Error("FFmpeg could not finish encoding this video.");
        passIndex++;
      }
      const bytes = core.FS.readFile(output);
      if (!bytes.byteLength) throw new Error("FFmpeg produced an empty output file.");
      core.FS.unlink(output);
      self.postMessage({ type: "encoded", bytes }, [bytes.buffer]);
    } else {
      throw new Error("Unknown video processing operation.");
    }
  } catch (error) {
    self.postMessage({ type: "error", message: error.message || String(error), details: logs.slice(-8).join("\n") });
  } finally {
    if (mounted) {
      try { core.FS.unmount("/input"); } catch (_) { }
      try { core.FS.rmdir("/input"); } catch (_) { }
    }
  }
};
