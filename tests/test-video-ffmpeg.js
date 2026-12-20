// Run with Node.js, Playwright, Chrome, and ffmpeg/ffprobe on PATH.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

let playwright;
try { playwright = require(process.env.PLAYWRIGHT_MODULE || "playwright"); }
catch (_) {
  playwright = require("C:/Users/Jing/AppData/Local/Programs/Antigravity IDE/resources/app/node_modules/playwright");
}
const root = path.resolve(__dirname, "..");
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "flux-video-test-"));
const source = path.join(temp, "source.mp4");
const alternate = path.join(temp, "source.avi");
const delayedAudio = path.join(temp, "delayed.mp4");
const run = (command, args) => execFileSync(command, args, { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
const inspect = (file) => JSON.parse(run("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", file]));
const decode = (file) => run("ffmpeg", ["-v", "error", "-xerror", "-i", file, "-f", "null", "-"]);
const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".wasm": "application/wasm", ".mjs": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".mp4": "video/mp4" };

const server = http.createServer((req, res) => {
  const pathname = new URL(req.url, "http://localhost").pathname;
  let file = path.join(root, pathname === "/" ? "index.html" : decodeURIComponent(pathname));
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
  res.setHeader("Content-Type", mime[path.extname(file)] || "application/octet-stream");
  fs.createReadStream(file).on("error", () => { res.statusCode = 404; res.end(); }).pipe(res);
});

async function main() {
  run("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc2=size=320x180:rate=24",
    "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000", "-t", "2",
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-y", source]);
  run("ffmpeg", ["-v", "error", "-i", source, "-c:v", "mpeg4", "-c:a", "libmp3lame", "-y", alternate]);
  run("ffmpeg", ["-v", "error", "-i", source, "-itsoffset", "0.5", "-i", source,
    "-map", "0:v:0", "-map", "1:a:0", "-c", "copy", "-y", delayedAudio]);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const browser = await playwright.chromium.launch({
    executablePath: process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true
  });
  try {
    const page = await browser.newPage({ acceptDownloads: true });
    const dialogs = [];
    page.on("dialog", async (dialog) => { dialogs.push(dialog.message()); await dialog.dismiss(); });
    await page.goto(`http://127.0.0.1:${server.address().port}/#/video`, { waitUntil: "domcontentloaded" });
    await page.locator("#hbFileInput").setInputFiles(source);
    await page.waitForFunction(() => !document.querySelector("#hbBtnStartTranscode").disabled, null, { timeout: 90000 });
    assert.equal(await page.locator("#hbFormatSelect").inputValue(), "mp4");
    assert.equal(await page.locator("#hbFpsSelect").inputValue(), "source");
    await page.locator("#hbBtnStartTranscode").click();
    await page.locator("#hbResultStage").waitFor({ state: "visible", timeout: 120000 });
    const downloadPromise = page.waitForEvent("download");
    await page.locator("#hbBtnDownloadWebm").click();
    const download = await downloadPromise;
    const mp4 = path.join(temp, "converted.mp4");
    await download.saveAs(mp4);
    const mp4Info = inspect(mp4);
    assert.equal(mp4Info.streams.find((s) => s.codec_type === "video").codec_name, "h264");
    assert.equal(mp4Info.streams.find((s) => s.codec_type === "audio").codec_name, "aac");
    assert.equal(mp4Info.streams[0].width, 320);
    assert.equal(mp4Info.streams[0].avg_frame_rate, "24/1");
    decode(mp4);
    const mp4Encoder = await page.evaluate(() => window.FluxVideoTranscoder.getInstance().engine.lastResult.encoder);
    if (process.env.REQUIRE_WEBCODECS === "1") assert.equal(mp4Encoder, "WebCodecs");
    console.log(`MP4 encoder: ${mp4Encoder}`);
    await page.locator("button.hb-tab-btn[data-tab='range']").click();
    await page.locator("#hbTrimStartInput").fill("00:00.5");
    await page.locator("#hbTrimStartInput").blur();
    assert.equal(await page.locator("#hbTrimSliderStart").inputValue(), "0.5");
    await page.locator("#hbTrimStartInput").fill("00:00");
    await page.locator("#hbTrimStartInput").blur();

    async function convert(options, filename) {
      const resultData = await page.evaluate(async (options) => {
        const engine = window.FluxVideoTranscoder.getInstance().engine;
        let result;
        try { result = await engine.transcode(options); }
        catch (error) { throw new Error(error.message + "\\n" + (error.details || "")); }
        const bytes = Array.from(new Uint8Array(await result.blob.arrayBuffer()));
        URL.revokeObjectURL(result.url);
        return { bytes, encoder: result.encoder };
      }, options);
      const out = path.join(temp, filename);
      fs.writeFileSync(out, Buffer.from(resultData.bytes));
      decode(out);
      return { file: out, info: inspect(out), encoder: resultData.encoder };
    }
    const base = { resolution: "source", fps: "source", qualityMode: "crf", crf: 22,
      audioBitrateKbps: 128, audioCodec: "aac", volume: 1, fit: "contain" };
    const trimmedMp4 = await convert({ ...base, format: "mp4", codec: "h264", startTime: 0.5,
      endTime: 1.5, rotation: 90, volume: 0.4 }, "trimmed.mp4");
    assert.equal(trimmedMp4.info.streams.find((s) => s.codec_type === "video").width, 180);
    assert.equal(trimmedMp4.info.streams.find((s) => s.codec_type === "audio").codec_name, "aac");
    assert.ok(Math.abs(Number(trimmedMp4.info.format.duration) - 1) < 0.15);
    const fixedFps = await convert({ ...base, format: "mp4", codec: "h264", fps: 12 }, "fixed-fps.mp4");
    assert.equal(fixedFps.info.streams.find((s) => s.codec_type === "video").avg_frame_rate, "12/1");
    const webm = await convert({ ...base, format: "webm", codec: "vp9", audioCodec: "opus",
      startTime: 0.5, endTime: 1.5, rotation: 90 }, "trimmed.webm");
    if (process.env.REQUIRE_WEBCODECS === "1") assert.equal(webm.encoder, "WebCodecs");
    console.log(`VP9 encoder: ${webm.encoder}`);
    const video = webm.info.streams.find((s) => s.codec_type === "video");
    assert.equal(video.codec_name, "vp9");
    assert.equal(video.width, 180);
    assert.equal(video.height, 320);
    assert.equal(webm.info.streams.find((s) => s.codec_type === "audio").codec_name, "opus");
    assert.ok(Math.abs(Number(webm.info.format.duration) - 1) < 0.15);

    await page.evaluate(() => {
      const engine = window.FluxVideoTranscoder.getInstance().engine;
      engine.savedWebCodecsMethod = engine._transcodeWebCodecsFromFrames;
      engine._transcodeWebCodecsFromFrames = async () => { throw new Error("Encoder unavailable"); };
    });
    try {
      const fallback = await convert({ ...base, format: "mp4", codec: "h264" }, "fallback.mp4");
      assert.equal(fallback.encoder, "FFmpeg");
      assert.equal(fallback.info.streams.find((s) => s.codec_type === "video").codec_name, "h264");
    } finally {
      await page.evaluate(() => {
        const engine = window.FluxVideoTranscoder.getInstance().engine;
        engine._transcodeWebCodecsFromFrames = engine.savedWebCodecsMethod;
        delete engine.savedWebCodecsMethod;
      });
    }

    const target = await convert({ ...base, format: "mp4", codec: "h264", qualityMode: "target-size",
      targetSizeMB: 0.04 }, "target.mp4");
    assert.ok(fs.statSync(target.file).size <= 0.04 * 1024 * 1024);
    const webmTarget = await convert({ ...base, format: "webm", codec: "vp9", audioCodec: "opus",
      qualityMode: "target-size", targetSizeMB: 0.05 }, "target.webm");
    assert.ok(fs.statSync(webmTarget.file).size <= 0.05 * 1024 * 1024);
    const vp8 = await convert({ ...base, format: "webm", codec: "vp8", audioCodec: "mute" }, "vp8.webm");
    assert.equal(vp8.info.streams.length, 1);
    assert.equal(vp8.info.streams[0].codec_name, "vp8");
    const audio = await convert({ ...base, format: "mp4", codec: "audio-only" }, "audio.m4a");
    assert.equal(audio.info.streams.length, 1);
    assert.equal(audio.info.streams[0].codec_name, "aac");
    const opus = await convert({ ...base, format: "webm", codec: "audio-only" }, "audio.webm");
    assert.equal(opus.info.streams[0].codec_name, "opus");
    const av1Supported = await page.evaluate(async () => {
      if (typeof VideoEncoder === "undefined" || typeof AudioEncoder === "undefined") return false;
      const result = await VideoEncoder.isConfigSupported({
        codec: "av01.0.08M.08", width: 320, height: 180, bitrate: 2000000, framerate: 24
      });
      return result.supported;
    });
    if (av1Supported) {
      const av1 = await convert({ ...base, format: "webm", codec: "av1", startTime: 0.5, endTime: 1.5 },
        "av1.webm");
      assert.equal(av1.info.streams.find((s) => s.codec_type === "video").codec_name, "av1");
      assert.equal(av1.info.streams.find((s) => s.codec_type === "audio").codec_name, "opus");
      assert.ok(Math.abs(Number(av1.info.format.duration) - 1) < 0.2);
    }
    console.log(`AV1 browser encoder: ${av1Supported ? "tested" : "unavailable"}`);
    const canceled = await page.evaluate(async () => {
      const engine = window.FluxVideoTranscoder.getInstance().engine;
      const job = engine.transcode({ format: "mp4", codec: "h264", resolution: "4k", fps: 60 });
      setTimeout(() => engine.abort(), 20);
      try { await job; return false; } catch (error) { return /aborted/i.test(error.message); }
    });
    assert.equal(canceled, true);
    await page.locator("#hbFileInput").setInputFiles(alternate);
    await page.waitForFunction(() => window.FluxVideoTranscoder.getInstance().engine.metadata?.extension === "avi",
      null, { timeout: 90000 });
    const avi = await convert({ ...base, format: "mp4", codec: "h264" }, "from-avi.mp4");
    assert.equal(avi.info.streams.find((s) => s.codec_type === "video").codec_name, "h264");
    assert.equal(avi.info.streams.find((s) => s.codec_type === "audio").codec_name, "aac");
    await page.locator("#hbFileInput").setInputFiles(delayedAudio);
    await page.waitForFunction(() => window.FluxVideoTranscoder.getInstance().engine.metadata?.name === "delayed.mp4",
      null, { timeout: 90000 });
    const delayed = await convert({ ...base, format: "mp4", codec: "h264" }, "delayed-output.mp4");
    assert.equal(delayed.encoder, "FFmpeg");
    assert.ok(Number(delayed.info.streams.find((s) => s.codec_type === "audio").start_time) > 0.35);
    assert.deepEqual(dialogs, []);
    console.log("Video FFmpeg integration tests passed.");
  } finally {
    await browser.close();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => {
  server.close();
  if (path.dirname(temp) === os.tmpdir() && path.basename(temp).startsWith("flux-video-test-")) {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});
