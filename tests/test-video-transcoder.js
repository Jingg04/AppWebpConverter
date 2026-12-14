// tests/test-video-transcoder.js
// Automated QA Test Suite for HandBrake Video Transcoder & WebM Encoding Feature

const http = require("http");
const fs = require("fs");
const path = require("path");

let playwright;
try {
  playwright = require("playwright");
} catch (_) {
  try {
    playwright = require("C:\\Users\\Jing\\AppData\\Local\\Programs\\Antigravity IDE\\resources\\app\\node_modules\\playwright");
  } catch (e) {
    throw new Error("Playwright not found: " + e.message);
  }
}
const { chromium } = playwright;

const ROOT_DIR = path.resolve(__dirname, "..");
const PORT = 8139;
const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".webm": "video/webm",
  ".mp4": "video/mp4",
  ".svg": "image/svg+xml"
};

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      let reqPath = req.url.split("?")[0];
      if (reqPath === "/") reqPath = "/index.html";

      let filePath = path.join(ROOT_DIR, reqPath);

      // Handle directories
      if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
        filePath = path.join(filePath, "index.html");
      }

      if (!fs.existsSync(filePath)) {
        res.writeHead(404, { "Content-Type": "text/plain" });
        res.end("Not Found: " + reqPath);
        return;
      }

      const ext = path.extname(filePath).toLowerCase();
      const contentType = mimeTypes[ext] || "application/octet-stream";

      res.writeHead(200, {
        "Content-Type": contentType,
        "Access-Control-Allow-Origin": "*"
      });
      fs.createReadStream(filePath).pipe(res);
    });

    server.listen(PORT, () => {
      console.log(`[Test Server] Running at http://localhost:${PORT}`);
      resolve(server);
    });
  });
}

async function runTests() {
  console.log("====================================================");
  console.log(" HandBrake Video Transcoder & WebM QA Test Suite");
  console.log("====================================================");

  let passed = 0;
  let failed = 0;

  function assert(condition, message) {
    if (condition) {
      console.log(`  [PASS] ${message}`);
      passed++;
    } else {
      console.error(`  [FAIL] ${message}`);
      failed++;
    }
  }

  // 1. Pure Node.js unit tests
  console.log("\n--- Phase 1: Pure JavaScript Engine Tests ---");
  const transcoderModule = require(path.join(ROOT_DIR, "video-transcoder.js"));
  assert(transcoderModule !== undefined, "video-transcoder.js loads cleanly");
  assert(typeof transcoderModule.HANDBRAKE_PRESETS === "object", "HANDBRAKE_PRESETS object exists");
  assert(Array.isArray(transcoderModule.HANDBRAKE_PRESET_CATEGORIES), "HANDBRAKE_PRESET_CATEGORIES array exists");
  assert(transcoderModule.HANDBRAKE_PRESET_CATEGORIES.length === 5, `Has 5 preset categories (found ${transcoderModule.HANDBRAKE_PRESET_CATEGORIES.length})`);
  assert(Object.keys(transcoderModule.HANDBRAKE_PRESETS).length === 24, `Has 24 presets including 8K and 120 FPS presets (found ${Object.keys(transcoderModule.HANDBRAKE_PRESETS).length})`);

  // Verify preset keys
  const presets = transcoderModule.HANDBRAKE_PRESETS;
  assert(presets["hb-4k-hq"] && presets["hb-4k-hq"].resolution === "4k" && presets["hb-4k-hq"].width === 3840 && presets["hb-4k-hq"].height === 2160, "hb-4k-hq preset configured for 4K MP4 (3840x2160)");
  assert(presets["hb-4k-60fps"] && presets["hb-4k-60fps"].resolution === "4k" && presets["hb-4k-60fps"].fps === 60, "hb-4k-60fps preset configured for 4K 60fps MP4");
  assert(presets["hb-8k-hq"] && presets["hb-8k-hq"].resolution === "8k" && presets["hb-8k-hq"].width === 7680 && presets["hb-8k-hq"].height === 4320, "8K preset configured for 7680x4320 output");
  assert(presets["hb-120fps"] && presets["hb-120fps"].fps === 120, "120 FPS preset configured for high-frame-rate WebM output");
  assert(presets["web-4k"] && presets["web-4k"].resolution === "4k" && presets["web-4k"].codec === "vp9" && presets["web-4k"].width === 3840, "web-4k preset configured for 4K VP9 WebM");
  assert(presets["web-1080p"] && presets["web-1080p"].codec === "vp9", "web-1080p preset configured for VP9");
  assert(presets["web-720p"] && presets["web-720p"].resolution === "720p", "web-720p preset configured for 720p");
  assert(presets["discord-25mb"] && presets["discord-25mb"].targetSizeMB === 24.0, "discord-25mb preset configured for 24MB target");

  const dims8k = transcoderModule.resolveOutputDimensions({ width: 1920, height: 1080 }, { resolution: "8k", maintainAspect: true });
  assert(dims8k.width === 7680 && dims8k.height === 4320, `8K resolution resolves to 7680x4320 (got ${dims8k.width}x${dims8k.height})`);
  const plan8k120 = transcoderModule.calculateCompressionPlan({
    qualityMode: "crf", crf: 24, width: 7680, height: 4320, fps: 120,
    codec: "av1", audioCodec: "opus", audioBitrateKbps: 192
  }, 10);
  assert(plan8k120.width === 7680 && plan8k120.height === 4320 && plan8k120.fps === 120, `8K 120 FPS plan preserves requested dimensions and cadence (got ${plan8k120.width}x${plan8k120.height} @ ${plan8k120.fps})`);
  assert(plan8k120.videoBitrateBps > 0 && plan8k120.videoBitrateBps <= 250000000, `8K 120 FPS bitrate remains within the 250 Mbps encoder limit (${plan8k120.videoBitrateBps} bps)`);

  // Verify Authentic HandBrake Core Presets (extracted from official HandBrake hb.dll)
  assert(presets["hb-fast-1080p"] && presets["hb-fast-1080p"].crf === 22, "HandBrake Fast 1080p30 preset configured (RF 22)");
  assert(presets["hb-hq-1080p"] && presets["hb-hq-1080p"].crf === 20, "HandBrake HQ 1080p30 Surround preset configured (RF 20)");
  assert(presets["hb-super-hq-1080p"] && presets["hb-super-hq-1080p"].crf === 18, "HandBrake Super HQ 1080p30 preset configured (RF 18)");
  assert(presets["hb-very-fast-1080p"] && presets["hb-very-fast-1080p"].crf === 24, "HandBrake Very Fast 1080p30 preset configured (RF 24)");
  assert(presets["hb-creator-1080p60"] && presets["hb-creator-1080p60"].fps === 60, "HandBrake Creator 1080p60 preset configured (60 FPS)");
  assert(presets["hb-apple-1080p"] && presets["hb-apple-1080p"].category === "devices", "HandBrake Apple 1080p Universal preset configured");
  assert(presets["hb-android-1080p"] && presets["hb-android-1080p"].category === "devices", "HandBrake Android 1080p Universal preset configured");

  // Verify MP4 1-2GB to Under 100MB compressor presets
  assert(presets["mp4-100mb"] !== undefined, "mp4-100mb preset exists");
  assert(presets["mp4-100mb"].format === "mp4", "mp4-100mb preset format is 'mp4'");
  assert(presets["mp4-100mb"].codec === "h264", "mp4-100mb preset codec is 'h264'");
  assert(presets["mp4-100mb"].targetSizeMB === 95.0, "mp4-100mb preset targetSizeMB is 95.0MB (safety headroom under 100MB)");
  assert(presets["mp4-100mb"].adaptiveScale === true, "mp4-100mb preset has adaptiveScale enabled for perceptual quality preservation");

  assert(presets["mp4-50mb"] && presets["mp4-50mb"].targetSizeMB === 48.0, "mp4-50mb preset configured for 48MB");
  assert(presets["mp4-25mb"] && presets["mp4-25mb"].targetSizeMB === 24.0, "mp4-25mb preset configured for 24MB");

  assert(transcoderModule.isAcceptedVideo({ name: "huge_capture_2gb.mp4", type: "video/mp4" }) === true, "Accepts .mp4 video");
  assert(transcoderModule.isAcceptedVideo({ name: "clip.webm", type: "video/webm" }) === true, "Accepts .webm video");
  assert(transcoderModule.isAcceptedVideo({ name: "raw.mkv", type: "video/x-matroska" }) === true, "Accepts .mkv video");
  assert(transcoderModule.isAcceptedVideo({ name: "photo.jpg", type: "image/jpeg" }) === false, "Rejects .jpg image as video");

  // Verify compression budgeting for long 1-2GB videos targeting <100MB and low target sizes
  const plan60m = transcoderModule.calculateCompressionPlan(
    { qualityMode: "target-size", targetSizeMB: 95, width: 1920, height: 1080, fps: 30, codec: "h264", audioCodec: "aac", audioBitrateKbps: 128, adaptiveScale: true },
    3600
  );
  const est60mMB = ((plan60m.videoBitrateBps + plan60m.audioBitrateBps) * 3600) / 8 / (1024 * 1024);
  assert(est60mMB < 100, `60-min 1080p video targeting 95MB estimates ${est60mMB.toFixed(1)} MB (< 100 MB)`);
  assert(plan60m.width <= 960, `60-min video applies adaptive downscale (width=${plan60m.width})`);

  const plan120m = transcoderModule.calculateCompressionPlan(
    { qualityMode: "target-size", targetSizeMB: 95, width: 3840, height: 2160, fps: 60, codec: "h264", audioCodec: "aac", audioBitrateKbps: 128, adaptiveScale: true },
    7200
  );
  const est120mMB = ((plan120m.videoBitrateBps + plan120m.audioBitrateBps) * 7200) / 8 / (1024 * 1024);
  assert(est120mMB < 100, `120-min 4K60 video targeting 95MB estimates ${est120mMB.toFixed(1)} MB (< 100 MB)`);

  const planPortrait = transcoderModule.calculateCompressionPlan(
    { qualityMode: "target-size", targetSizeMB: 10, width: 1080, height: 1920, fps: 30, codec: "h264", audioCodec: "aac", audioBitrateKbps: 128, adaptiveScale: true },
    300
  );
  assert(planPortrait.height < 1920, `Portrait 1080x1920 low-size target scales height down (${planPortrait.width}x${planPortrait.height})`);

  // Verify 4K resolution resolution helper & CRF bitrates
  const dims4kLandscape = transcoderModule.resolveOutputDimensions({ width: 1920, height: 1080 }, { resolution: "4k" });
  assert(dims4kLandscape.width === 3840 && dims4kLandscape.height === 2160, `4K resolves landscape 16:9 to 3840x2160 (got ${dims4kLandscape.width}x${dims4kLandscape.height})`);

  const dims4kPortrait = transcoderModule.resolveOutputDimensions({ width: 1080, height: 1920 }, { resolution: "4k" });
  assert(dims4kPortrait.width === 2160 && dims4kPortrait.height === 3840, `4K preserves portrait 9:16 orientation as 2160x3840 (got ${dims4kPortrait.width}x${dims4kPortrait.height})`);

  const dims4kRotated = transcoderModule.resolveOutputDimensions({ width: 3840, height: 2160 }, { resolution: "4k", rotation: 90 });
  assert(dims4kRotated.width === 2160 && dims4kRotated.height === 3840, `4K with 90deg rotation resolves to 2160x3840 (got ${dims4kRotated.width}x${dims4kRotated.height})`);

  const plan4k30 = transcoderModule.calculateCompressionPlan({ qualityMode: "crf", crf: 20, width: 3840, height: 2160, fps: 30, codec: "h264" }, 60);
  assert(plan4k30.videoBitrateBps >= 20000000, `4K30 CRF 20 allocates >= 20 Mbps (${Math.round(plan4k30.videoBitrateBps / 1000)} kbps)`);

  const plan4k60 = transcoderModule.calculateCompressionPlan({ qualityMode: "crf", crf: 21, width: 3840, height: 2160, fps: 60, codec: "h264" }, 60);
  assert(plan4k60.videoBitrateBps >= 28000000, `4K60 CRF 21 allocates >= 28 Mbps (${Math.round(plan4k60.videoBitrateBps / 1000)} kbps)`);

  const compact4k60UsesTimestampedMode = transcoderModule.shouldUseAutoLongVideoMode({
    encodingMode: "auto", isAudioOnly: false, clipDuration: 300,
    estimatedOutputBytes: 95 * 1024 * 1024, width: 3840, height: 2160, fps: 60, qualityMode: "target-size"
  });
  assert(compact4k60UsesTimestampedMode === false, "5-minute 4K60 target-size output avoids real-time capture mode");
  const oversized4k60UsesMemorySaver = transcoderModule.shouldUseAutoLongVideoMode({
    encodingMode: "auto", isAudioOnly: false, clipDuration: 300,
    estimatedOutputBytes: 700 * 1024 * 1024, width: 3840, height: 2160, fps: 60, qualityMode: "crf"
  });
  assert(oversized4k60UsesMemorySaver === true, "Large long-form 4K60 output keeps bounded-memory mode");

  // 2. Playwright Browser Tests
  console.log("\n--- Phase 2: In-Browser Navigation & Transcoder UI Tests ---");
  const server = await startServer();
  const launchOptions = {
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--autoplay-policy=no-user-gesture-required"]
  };
  if (fs.existsSync(CHROME_PATH)) {
    launchOptions.executablePath = CHROME_PATH;
  }
  const browser = await chromium.launch(launchOptions);
  const context = await browser.newContext();
  const page = await context.newPage();

  const consoleLogs = [];
  const pageErrors = [];
  page.on("console", (msg) => consoleLogs.push(`[${msg.type()}] ${msg.text()}`));
  page.on("pageerror", (err) => pageErrors.push(err.message));

  try {
    // Test 2.1: Main app loads and Video nav tab works
    await page.goto(`http://localhost:${PORT}/`, { waitUntil: "domcontentloaded" });
    const pageTitle = await page.title();
    assert(pageTitle.includes("FluxWebP"), `Main app loaded with title: ${pageTitle}`);

    // Verify Nav Item "HandBrake Video" exists
    const videoNavExists = await page.locator("nav a[data-tab='video']").count();
    const videoNavText = await page.locator("nav a[data-tab='video']").textContent();
    assert(videoNavExists === 1, "Header navigation contains video transcode nav link");
    assert(videoNavText.includes("HandBrake Video"), `Header navigation text is 'HandBrake Video' (got: ${videoNavText.replace(/\s+/g, ' ').trim()})`);

    // Click "HandBrake Video" nav item
    await page.click("nav a[data-tab='video']");
    await page.waitForSelector("#view-video.app-view.active", { timeout: 5000 });

    // Verify view-video becomes active
    const isVideoViewActive = await page.locator("#view-video.app-view.active").count();
    assert(isVideoViewActive === 1, "#view-video app-view became active on navigation click");

    // Presets are grouped in a native dropdown instead of horizontal pill carousels.
    const presetOptionCount = await page.locator("#hbPresetSelect option").count();
    const presetGroupCount = await page.locator("#hbPresetSelect optgroup").count();
    assert(presetOptionCount === 24, `Preset dropdown contains all ${presetOptionCount} presets`);
    assert(presetGroupCount === 4, `Preset dropdown groups choices into ${presetGroupCount} categories`);
    assert(await page.locator("#hbResolutionSelect option[value='8k']").count() === 1, "Resolution options include 8K UHD");
    assert(await page.locator("#hbFpsSelect option[value='120']").count() === 1, "Frame-rate options include 120 FPS");
    assert(await page.locator("#hbEncodingModeSelect option[value='memory-saver']").count() === 1, "Conversion mode includes long-video Memory Saver");
    const menuOptions = await page.locator("#mobileToolsSheet .converter-tool-card").count();
    assert(menuOptions === 2, `Converter menu exposes only image and video converters (got ${menuOptions} options)`);

    await page.selectOption("#hbPresetSelect", "hb-8k-hq");
    assert(await page.locator("#hbPresetSelect").inputValue() === "hb-8k-hq", "Selecting a grouped 8K preset updates the dropdown selection");
    await page.selectOption("#hbPresetSelect", "web-1080p");

    // Verify Dropzone and Load Sample Video button exist
    const dropzoneExists = await page.locator("#hbDropzone").count();
    const sampleBtnExists = await page.locator("#hbBtnLoadSample").count();
    assert(dropzoneExists === 1, "HandBrake dropzone element present");
    assert(sampleBtnExists === 1, "Load Sample Video button present");

    // Test 2.2: Preset Switching & MP4 1-2GB -> Under 100MB Controls
    console.log("\n--- Phase 3: Presets & MP4 Compressor Controls Verification ---");
    await page.selectOption("#hbPresetSelect", "discord-25mb");
    await page.waitForTimeout(100);

    // Check that target size radio is selected
    const isTargetSizeChecked = await page.evaluate(() => {
      const r = document.querySelector("input[name='hbQualityMode'][value='target-size']");
      return r ? r.checked : false;
    });
    assert(isTargetSizeChecked === true, "Selecting 'discord-25mb' preset activates target-size mode");

    // Select MP4 1–2GB to Under 100MB preset
    await page.selectOption("#hbPresetSelect", "mp4-100mb");
    await page.waitForTimeout(100);

    const mp4FormatState = await page.evaluate(() => {
      const sel = document.getElementById("hbFormatSelect");
      const codecSel = document.getElementById("hbCodecSelect");
      const targetInput = document.getElementById("hbTargetSizeInput");
      const mp4Pill = document.querySelector(".hb-format-pill[data-format='mp4']");
      const notice = document.getElementById("hbTargetQualityNotice");
      return {
        format: sel ? sel.value : null,
        codec: codecSel ? codecSel.value : null,
        targetMB: targetInput ? Number(targetInput.value) : null,
        isPillActive: mp4Pill ? mp4Pill.classList.contains("active") : false,
        hasNotice: notice ? notice.textContent.length > 10 : false
      };
    });
    assert(mp4FormatState.format === "mp4", `mp4-100mb sets format to 'mp4' (got ${mp4FormatState.format})`);
    assert(mp4FormatState.codec === "h264", `mp4-100mb sets video codec to 'h264' (got ${mp4FormatState.codec})`);
    assert(mp4FormatState.targetMB === 95, `mp4-100mb sets target size to 95MB (got ${mp4FormatState.targetMB})`);
    assert(mp4FormatState.isPillActive === true, "MP4 format pill is active");
    assert(mp4FormatState.hasNotice === true, "Perceptual quality notice is displayed for 1-2GB compressor");

    // Switch to Video & Quality tab to access rate control and target size
    await page.click("button.hb-tab-btn[data-tab='video']");
    await page.waitForTimeout(100);

    // Test Quick Target Size buttons
    const quickTarget48 = await page.locator("button.hb-quick-target-btn[data-target-mb='48']").count();
    assert(quickTarget48 === 1, "Quick Target Button 'Under 50MB (48MB)' is present");
    await page.click("button.hb-quick-target-btn[data-target-mb='48']");
    await page.waitForTimeout(100);
    const targetSizeVal48 = await page.locator("#hbTargetSizeInput").inputValue();
    assert(targetSizeVal48 === "48", `Clicking quick target sets target size to 48MB (got ${targetSizeVal48})`);

    // Reset back to Under 100MB
    await page.click("button.hb-quick-target-btn[data-target-mb='95']");
    await page.waitForTimeout(100);
    const targetSizeVal95 = await page.locator("#hbTargetSizeInput").inputValue();
    assert(targetSizeVal95 === "95", `Clicking quick target resets target size to 95MB (got ${targetSizeVal95})`);

    // Test 2.3: Generate Synthetic Sample Video and Load into Transcoder
    console.log("\n--- Phase 4: Sample Video Loading & Auto 100MB Preset ---");
    await page.click("#hbBtnLoadSample");
    // Wait for sample video generation and telemetry display
    await page.waitForSelector("#hbSourceMetaCard:not(.hidden)", { timeout: 15000 });

    const sourceName = await page.locator("#hbSourceName").textContent();
    assert(sourceName.includes("sample-handbrake-source.webm"), `Sample video loaded: ${sourceName}`);

    const durationText = await page.locator("#hbSourceDuration").textContent();
    assert(durationText.includes("00:05") || durationText.includes("5"), `Sample duration detected: ${durationText}`);

    const resolutionText = await page.locator("#hbSourceResolution").textContent();
    assert(resolutionText.includes("1280") && resolutionText.includes("720"), `Sample resolution detected: ${resolutionText}`);

    // Verify Transcode button is now enabled
    const isTranscodeEnabled = await page.evaluate(() => {
      const btn = document.getElementById("hbBtnStartTranscode");
      return btn && !btn.disabled;
    });
    assert(isTranscodeEnabled === true, "Start Transcode button is enabled after video load");

    // Test 2.4: Execute End-to-End MP4 Transcode
    console.log("\n--- Phase 5: End-to-End MP4 Compression Transcode ---");
    // Select MP4 preset
    await page.selectOption("#hbPresetSelect", "mp4-100mb");
    await page.waitForTimeout(200);

    // Set trim end to 2 seconds for fast automated testing
    await page.evaluate(() => {
      const trimEnd = document.getElementById("hbTrimSliderEnd");
      if (trimEnd) {
        trimEnd.value = "2";
        trimEnd.dispatchEvent(new Event("input"));
      }
    });

    // Click Start Transcode
    await page.click("#hbBtnStartTranscode");

    // Wait for Result stage to appear
    await page.waitForSelector("#hbResultStage:not(.hidden)", { timeout: 35000 });
    console.log("  [INFO] Transcoding completed and Result Stage appeared!");

    const resultData = await page.evaluate(async () => {
      const codecBadge = document.getElementById("hbStatCodecBadge");
      const dlBtn = document.getElementById("hbBtnDownloadWebm");
      const outputVideo = document.getElementById("hbOutputVideoPlayer");
      const statSaved = document.getElementById("hbStatSavedBadge");

      await new Promise((res) => {
        if (outputVideo.readyState >= 2 || outputVideo.error) return res();
        setTimeout(res, 4000);
        outputVideo.addEventListener("loadeddata", res, { once: true });
        outputVideo.addEventListener("error", res, { once: true });
      });

      const resp = await fetch(outputVideo.src);
      const buf = await resp.arrayBuffer();
      const u8 = new Uint8Array(buf);
      const dv = new DataView(buf);
      const atoms = [];
      let mvhdDur = 0;
      let off = 0;
      while (off + 8 <= buf.byteLength && atoms.length < 20) {
        const size = dv.getUint32(off);
        const type = String.fromCharCode(u8[off + 4], u8[off + 5], u8[off + 6], u8[off + 7]);
        atoms.push(type);
        if (type === "moov") {
          const str = new TextDecoder("latin1").decode(u8.subarray(off, Math.min(buf.byteLength, off + size)));
          const mvhdIdx = str.indexOf("mvhd");
          if (mvhdIdx !== -1) {
            mvhdDur = dv.getUint32(off + mvhdIdx + 20);
          }
        }
        if (size < 8) break;
        off += size;
      }
      const asciiHead = new TextDecoder("latin1").decode(u8.subarray(0, Math.min(4096, u8.length)));

      return {
        codecBadgeText: codecBadge ? codecBadge.textContent : "",
        dlBtnText: dlBtn ? dlBtn.textContent : "",
        hasSrc: outputVideo ? !!outputVideo.src : false,
        hasControls: outputVideo ? outputVideo.controls : false,
        readyState: outputVideo ? outputVideo.readyState : 0,
        duration: outputVideo ? outputVideo.duration : 0,
        error: outputVideo?.error ? outputVideo.error.message : null,
        bytes: buf.byteLength,
        atoms,
        mvhdDur,
        hasAvc1: asciiHead.includes("avc1"),
        hasMp4a: asciiHead.includes("mp4a"),
        savedText: statSaved ? statSaved.textContent : ""
      };
    });

    assert(resultData.codecBadgeText.includes("H264") && resultData.codecBadgeText.includes("AAC"), `Codec badge shows H264 / AAC (got: ${resultData.codecBadgeText})`);
    assert(resultData.dlBtnText.includes("Download Optimized MP4"), `Download button reflects MP4 format (got: ${resultData.dlBtnText.trim()})`);
    assert(resultData.hasSrc === true, "Output video player is loaded with blob URL");
    assert(resultData.hasControls === true, "Output video player exposes native controls");
    assert(resultData.error === null && resultData.readyState >= 2 && resultData.duration > 0.5, `Output MP4 plays cleanly (dur=${resultData.duration}, ready=${resultData.readyState})`);
    assert(resultData.bytes < 3 * 1024 * 1024, `Short clip under 100MB preset is not bloated (${Math.round(resultData.bytes / 1024)} KB)`);
    assert(resultData.atoms[0] === "ftyp" && resultData.atoms[1] === "moov" && resultData.atoms.includes("mdat") && !resultData.atoms.includes("moof"), `FastStart MP4 layout valid (${resultData.atoms.join("->")})`);
    assert(resultData.mvhdDur > 0 && resultData.hasAvc1 && resultData.hasMp4a, `MP4 has finite mvhd.duration (${resultData.mvhdDur}ms) + avc1 + mp4a AAC`);

    // Test Play Both & Scrub Bar live playback sync
    await page.click("#hbSyncPlayBtn");
    await page.waitForTimeout(900);
    const playState = await page.evaluate(() => {
      const v2 = document.getElementById("hbOutputVideoPlayer");
      return {
        paused: v2.paused,
        currentTime: v2.currentTime,
        syncBtnText: document.getElementById("hbSyncPlayBtn")?.textContent?.trim(),
        scrubVal: Number(document.getElementById("hbSyncScrubBar")?.value || 0),
        timeText: document.getElementById("hbSyncTimeDisplay")?.textContent
      };
    });
    assert(playState.paused === false && playState.currentTime > 0.2, `Play Both advances output video playback (t=${playState.currentTime.toFixed(2)}s)`);
    assert(playState.scrubVal > 0, `Sync scrub bar updates during playback (${playState.scrubVal})`);
    await page.click("#hbSyncPlayBtn"); // Pause Both

    // Test 2.4b: Second consecutive transcode on same video to low target size (0.5MB) - must not hang!
    console.log("\n--- Phase 5b: Consecutive Re-Transcode (Low Size MP4 & WebM) ---");
    await page.evaluate(() => document.getElementById("hbResultStage").classList.add("hidden"));
    await page.selectOption("#hbPresetSelect", "mp4-25mb");
    await page.click("button.hb-tab-btn[data-tab='video']");
    await page.fill("#hbTargetSizeInput", "0.5");
    await page.click("#hbBtnStartTranscode");
    await page.waitForSelector("#hbResultStage:not(.hidden)", { timeout: 25000 });
    const lowRes = await page.evaluate(async () => {
      const v2 = document.getElementById("hbOutputVideoPlayer");
      await new Promise((r) => { if (v2.readyState >= 2 || v2.error) return r(); setTimeout(r, 3000); v2.onloadeddata = r; });
      await v2.play();
      await new Promise((r) => setTimeout(r, 400));
      const t = v2.currentTime;
      v2.pause();
      return { err: v2.error?.message || null, dur: v2.duration, w: v2.videoWidth, t };
    });
    assert(lowRes.err === null && lowRes.t > 0.1, `2nd consecutive low-size MP4 transcode succeeds & plays (w=${lowRes.w}, t=${lowRes.t.toFixed(2)}s)`);

    // 3rd consecutive transcode on same video to WebM
    await page.evaluate(() => document.getElementById("hbResultStage").classList.add("hidden"));
    await page.selectOption("#hbPresetSelect", "mobile-480p");
    await page.click("#hbBtnStartTranscode");
    await page.waitForSelector("#hbResultStage:not(.hidden)", { timeout: 25000 });
    const webmRes = await page.evaluate(async () => {
      const v2 = document.getElementById("hbOutputVideoPlayer");
      await new Promise((r) => { if (v2.readyState >= 2 || v2.error) return r(); setTimeout(r, 3000); v2.onloadeddata = r; });
      await v2.play();
      await new Promise((r) => setTimeout(r, 400));
      const t = v2.currentTime;
      v2.pause();
      return { err: v2.error?.message || null, dur: v2.duration, w: v2.videoWidth, t };
    });
    assert(webmRes.err === null && isFinite(webmRes.dur) && webmRes.t > 0.1, `3rd consecutive WebM transcode succeeds & plays (dur=${webmRes.dur}, t=${webmRes.t.toFixed(2)}s)`);

    // Test 2.4c: 4K UHD (3840x2160) UI Controls + End-to-End MP4 & WebM Transcodes
    console.log("\n--- Phase 5c: 4K UHD (3840x2160) Resolution Selection & Transcoding ---");
    await page.click("button.hb-tab-btn[data-tab='dimensions']");
    await page.selectOption("#hbResolutionSelect", "4k");
    await page.waitForTimeout(100);
    const dims4kUI = await page.evaluate(() => ({
      res: document.getElementById("hbResolutionSelect")?.value,
      w: document.getElementById("hbWidthInput")?.value,
      h: document.getElementById("hbHeightInput")?.value
    }));
    assert(dims4kUI.res === "4k" && dims4kUI.w === "3840" && dims4kUI.h === "2160", `Selecting 4k sets Width=3840 Height=2160 (got ${dims4kUI.w}x${dims4kUI.h})`);

    // Typing manual width switches dropdown to custom
    await page.fill("#hbWidthInput", "3840");
    await page.waitForTimeout(50);
    const customSwitchRes = await page.locator("#hbResolutionSelect").inputValue();
    assert(customSwitchRes === "custom", `Manual width edit switches resolution preset to 'custom' (got ${customSwitchRes})`);

    // 4K MP4 (H.264 / AAC) End-to-End Transcode
    await page.evaluate(() => document.getElementById("hbResultStage").classList.add("hidden"));
    await page.selectOption("#hbPresetSelect", "hb-4k-hq");
    await page.evaluate(() => {
      const trimEnd = document.getElementById("hbTrimSliderEnd");
      if (trimEnd) {
        trimEnd.value = "1.5";
        trimEnd.dispatchEvent(new Event("input"));
      }
    });
    await page.click("#hbBtnStartTranscode");
    await page.waitForSelector("#hbResultStage:not(.hidden)", { timeout: 45000 });
    const res4kMp4 = await page.evaluate(async () => {
      const v2 = document.getElementById("hbOutputVideoPlayer");
      await new Promise((r) => { if (v2.readyState >= 2 || v2.error) return r(); setTimeout(r, 4000); v2.onloadeddata = r; });
      await v2.play();
      await new Promise((r) => setTimeout(r, 400));
      const t = v2.currentTime;
      v2.pause();
      return {
        err: v2.error?.message || null,
        w: v2.videoWidth,
        h: v2.videoHeight,
        dur: v2.duration,
        t,
        badge: document.getElementById("hbStatResolutionBadge")?.textContent,
        codec: document.getElementById("hbStatCodecBadge")?.textContent
      };
    });
    assert(res4kMp4.err === null && res4kMp4.w === 3840 && res4kMp4.h === 2160 && res4kMp4.t > 0.1, `4K MP4 transcode produces 3840x2160 video and plays cleanly (w=${res4kMp4.w}, h=${res4kMp4.h}, dur=${res4kMp4.dur}, t=${res4kMp4.t.toFixed(2)}s)`);
    assert(res4kMp4.badge.includes("3840") && res4kMp4.badge.includes("2160"), `4K MP4 resolution badge displays 3840 × 2160 (got: ${res4kMp4.badge})`);

    // 4K WebM (VP9 / Opus) End-to-End Transcode
    await page.evaluate(() => document.getElementById("hbResultStage").classList.add("hidden"));
    await page.selectOption("#hbPresetSelect", "web-4k");
    await page.click("#hbBtnStartTranscode");
    await page.waitForSelector("#hbResultStage:not(.hidden)", { timeout: 45000 });
    const res4kWebm = await page.evaluate(async () => {
      const v2 = document.getElementById("hbOutputVideoPlayer");
      await new Promise((r) => { if (v2.readyState >= 2 || v2.error) return r(); setTimeout(r, 4000); v2.onloadeddata = r; });
      await v2.play();
      await new Promise((r) => setTimeout(r, 400));
      const t = v2.currentTime;
      v2.pause();
      return {
        err: v2.error?.message || null,
        w: v2.videoWidth,
        h: v2.videoHeight,
        dur: v2.duration,
        t,
        badge: document.getElementById("hbStatResolutionBadge")?.textContent,
        codec: document.getElementById("hbStatCodecBadge")?.textContent
      };
    });
    assert(res4kWebm.err === null && res4kWebm.w === 3840 && res4kWebm.h === 2160 && isFinite(res4kWebm.dur) && res4kWebm.t > 0.1, `4K WebM transcode produces 3840x2160 video with finite duration and plays cleanly (w=${res4kWebm.w}, h=${res4kWebm.h}, dur=${res4kWebm.dur}, t=${res4kWebm.t.toFixed(2)}s)`);

    // 4K 60FPS MP4 (H.264 Level 5.2 / AAC) End-to-End Transcode
    await page.evaluate(() => document.getElementById("hbResultStage").classList.add("hidden"));
    await page.selectOption("#hbPresetSelect", "hb-4k-60fps");
    await page.click("#hbBtnStartTranscode");
    await page.waitForSelector("#hbResultStage:not(.hidden)", { timeout: 45000 });
    const res4k60Mp4 = await page.evaluate(async () => {
      const v2 = document.getElementById("hbOutputVideoPlayer");
      await new Promise((r) => { if (v2.readyState >= 2 || v2.error) return r(); setTimeout(r, 4000); v2.onloadeddata = r; });
      const lastResult = window.FluxVideoTranscoder?.getInstance()?.engine?.lastResult;
      const outputBlob = lastResult?.blob;
      const timestamps = { frameCount: 0, frameDelta: 0, timelineKind: "" };
      if (outputBlob) {
        const buffer = await outputBlob.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        const view = new DataView(buffer);
        const text = new TextDecoder("latin1").decode(bytes);
        // Regular MP4 stores sample timing in stts; MediaRecorder often emits
        // fragmented MP4 with an empty stts and per-fragment trun sample counts.
        let sttsType = text.indexOf("stts");
        while (sttsType >= 4 && timestamps.frameCount === 0) {
          const boxStart = sttsType - 4;
          if (sttsType + 12 < buffer.byteLength) {
            const entryCount = view.getUint32(boxStart + 12);
            for (let i = 0; i < entryCount; i++) {
              const runOffset = boxStart + 16 + i * 8;
              if (runOffset + 8 > buffer.byteLength) break;
              timestamps.frameCount += view.getUint32(runOffset);
              if (timestamps.frameDelta === 0) timestamps.frameDelta = view.getUint32(runOffset + 4);
            }
            if (timestamps.frameCount > 0) timestamps.timelineKind = "stts";
          }
          sttsType = text.indexOf("stts", sttsType + 4);
        }
        if (timestamps.frameCount === 0) {
          // In fragmented MP4, pair each traf's trun with its tfhd track id.
          const trafPositions = [];
          for (let pos = text.indexOf("traf"); pos >= 4; pos = text.indexOf("traf", pos + 4)) trafPositions.push(pos);
          for (let i = 0; i < trafPositions.length; i++) {
            const start = trafPositions[i] + 4;
            const end = trafPositions[i + 1] || text.length;
            const tfhd = text.indexOf("tfhd", start);
            if (tfhd < 4 || tfhd >= end || tfhd + 12 > buffer.byteLength || view.getUint32(tfhd + 8) !== 1) continue;
            for (let trun = text.indexOf("trun", tfhd + 4); trun >= 4 && trun < end; trun = text.indexOf("trun", trun + 4)) {
              if (trun + 12 <= buffer.byteLength) timestamps.frameCount += view.getUint32(trun + 8);
            }
          }
          if (timestamps.frameCount > 0) timestamps.timelineKind = "fragmented";
        }
      }
      return {
        err: v2.error?.message || null,
        w: v2.videoWidth,
        h: v2.videoHeight,
        dur: v2.duration,
        format: lastResult?.format || "",
        ...timestamps
      };
    });
    assert(res4k60Mp4.err === null && res4k60Mp4.w === 3840 && res4k60Mp4.h === 2160 && res4k60Mp4.dur > 0.5, `4K 60FPS MP4 transcode produces 3840x2160 video (w=${res4k60Mp4.w}, h=${res4k60Mp4.h}, dur=${res4k60Mp4.dur})`);
    const cadenceIsValid = res4k60Mp4.format === "mp4" && (
      res4k60Mp4.timelineKind === "fragmented"
        ? res4k60Mp4.frameCount > 0
        : res4k60Mp4.frameCount >= Math.floor(res4k60Mp4.dur * 58) && res4k60Mp4.frameDelta >= 16600 && res4k60Mp4.frameDelta <= 16700
    );
    assert(cadenceIsValid, `4K60 output contains a frame timeline (${res4k60Mp4.timelineKind}, ${res4k60Mp4.frameCount} sample frames)`);

    // If a browser rejects 8K/120 FPS, choose the best supported lower profile and explain the change.
    await page.evaluate(() => document.getElementById("hbResultStage").classList.add("hidden"));
    await page.selectOption("#hbPresetSelect", "mp4-100mb");
    await page.evaluate(() => {
      const encoder = window.VideoEncoder;
      window.__softwareEncoderAttempts = 0;
      window.__originalVideoEncoderIsConfigSupported = encoder.isConfigSupported;
      encoder.isConfigSupported = async (config) => {
        if (config.hardwareAcceleration === "prefer-software") window.__softwareEncoderAttempts++;
        if (config.width * config.height > 3840 * 2160 || config.framerate > 60) return { supported: false };
        return window.__originalVideoEncoderIsConfigSupported.call(encoder, config);
      };
      const resolution = document.getElementById("hbResolutionSelect");
      resolution.value = "8k";
      resolution.dispatchEvent(new Event("change", { bubbles: true }));
      const fps = document.getElementById("hbFpsSelect");
      fps.value = "120";
      fps.dispatchEvent(new Event("change", { bubbles: true }));
      const quality = document.querySelector("input[name='hbQualityMode'][value='crf']");
      quality.checked = true;
      quality.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await page.click("#hbBtnStartTranscode");
    await page.waitForSelector("#hbResultStage:not(.hidden)", { timeout: 45000 });
    const compatibilityFallback = await page.evaluate(() => ({
      width: document.getElementById("hbOutputVideoPlayer")?.videoWidth,
      height: document.getElementById("hbOutputVideoPlayer")?.videoHeight,
      resolution: document.getElementById("hbResolutionSelect")?.value,
      fps: document.getElementById("hbFpsSelect")?.value,
      notice: document.getElementById("hbCompatibilityNotice")?.textContent,
      error: document.getElementById("hbTranscodeError")?.textContent,
      softwareEncoderAttempts: window.__softwareEncoderAttempts
    }));
    await page.evaluate(() => {
      const encoder = window.VideoEncoder;
      if (window.__originalVideoEncoderIsConfigSupported) {
        encoder.isConfigSupported = window.__originalVideoEncoderIsConfigSupported;
        delete window.__originalVideoEncoderIsConfigSupported;
      }
    });
    assert(compatibilityFallback.width === 3840 && compatibilityFallback.height === 2160 && compatibilityFallback.resolution === "4k" && compatibilityFallback.fps === "60", `Unsupported 8K/120 request falls back to 4K/60 (got ${compatibilityFallback.width}x${compatibilityFallback.height} @ ${compatibilityFallback.fps})`);
    assert(compatibilityFallback.softwareEncoderAttempts > 0, "8K/120 conversion tries software encoders before lowering the profile");
    assert(compatibilityFallback.notice.includes("could not encode") && compatibilityFallback.error === "", "Compatibility fallback explains the adjusted output without an error dialog");

    // Exercise the chunked browser-storage route used for long clips.
    await page.evaluate(() => document.getElementById("hbResultStage").classList.add("hidden"));
    await page.evaluate(() => {
      for (const [id, value] of [["hbResolutionSelect", "4k"], ["hbFpsSelect", "60"], ["hbEncodingModeSelect", "memory-saver"]]) {
        const select = document.getElementById(id);
        select.value = value;
        select.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });
    await page.click("#hbBtnStartTranscode");
    await page.waitForSelector("#hbResultStage:not(.hidden)", { timeout: 45000 });
    const memorySaverResult = await page.evaluate(async () => {
      const player = document.getElementById("hbOutputVideoPlayer");
      await new Promise((resolve) => {
        if (player.readyState >= 2 || player.error) return resolve();
        player.onloadeddata = resolve;
        setTimeout(resolve, 5000);
      });
      await player.play();
      await new Promise((resolve) => setTimeout(resolve, 250));
      player.pause();
      return {
        error: player.error?.message || null,
        width: player.videoWidth,
        height: player.videoHeight,
        time: player.currentTime,
        type: document.getElementById("hbOutputDownload")?.getAttribute("download") || ""
      };
    });
    assert(memorySaverResult.error === null && memorySaverResult.width === 3840 && memorySaverResult.height === 2160 && memorySaverResult.time > 0.05, `Memory Saver chunked output plays at 4K60 (w=${memorySaverResult.width}, h=${memorySaverResult.height}, t=${memorySaverResult.time.toFixed(2)}s)`);

    // Test 2.4d: Dropping a >50MB 4K video onto #/converter routes to #/video instead of hitting 50MB image error
    console.log("\n--- Phase 5d: #/converter Large (>50MB) 4K Video Drop Routing ---");
    page.on("dialog", (dlg) => dlg.dismiss().catch(() => {}));
    await page.goto(`http://localhost:${PORT}/#/converter`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#view-converter.app-view.active", { timeout: 5000 });
    const routedToVideo = await page.evaluate(async () => {
      const bigVideo = new File([new Uint8Array(52 * 1024 * 1024)], "sample-4k-large.mp4", { type: "video/mp4" });
      const dt = new DataTransfer();
      dt.items.add(bigVideo);
      const dropzone = document.getElementById("dropzone");
      dropzone.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 450));
      return {
        hash: window.location.hash,
        videoActive: document.getElementById("view-video")?.classList.contains("active")
      };
    });
    assert(routedToVideo.hash === "#/video" && routedToVideo.videoActive === true, `Dropping >50MB video on #/converter routes to #/video (hash=${routedToVideo.hash})`);

    // Test 2.5: Standalone Video Transcoder and MP4 Compressor Pages
    console.log("\n--- Phase 6: Standalone Pages & URL Redirection ---");
    await page.goto(`http://localhost:${PORT}/video-transcoder/`, { waitUntil: "domcontentloaded" });
    const standaloneTitle = await page.title();
    assert(standaloneTitle.includes("HandBrake Web"), `Standalone page loaded with title: ${standaloneTitle}`);

    const standalonePresetsCount = await page.locator("#hbPresetSelect option").count();
    assert(standalonePresetsCount === 24, `Standalone page rendered all ${standalonePresetsCount} presets`);

    const standaloneHas4k = await page.locator("#hbResolutionSelect option[value='4k']").count();
    const standaloneHas8k = await page.locator("#hbResolutionSelect option[value='8k']").count();
    const standaloneHas120fps = await page.locator("#hbFpsSelect option[value='120']").count();
    const standaloneHasAudioSelect = await page.locator("#hbAudioCodecSelect").count();
    assert(standaloneHas4k === 1 && standaloneHas8k === 1 && standaloneHas120fps === 1 && standaloneHasAudioSelect === 1, "Standalone page has 4K/8K, 120 FPS options, and valid Audio tab panel");

    const standaloneCatCount = await page.locator("#hbPresetSelect optgroup").count();
    assert(standaloneCatCount === 4, `Standalone page groups preset choices into ${standaloneCatCount} dropdown categories`);

    // Verify mobile viewport shows fixed Start CTA once a video is loaded
    await page.setViewportSize({ width: 390, height: 844 });
    await page.click("#hbBtnLoadSample");
    await page.waitForFunction(() => {
      const btn = document.getElementById("hbBtnStartTranscode");
      return btn && !btn.disabled;
    }, { timeout: 15000 });
    await page.waitForTimeout(200);
    const mobileStartState = await page.evaluate(() => {
      const row = document.querySelector(".hb-actions-row");
      const btn = document.getElementById("hbBtnStartTranscode");
      const rect = btn ? btn.getBoundingClientRect() : null;
      return {
        rowVisible: row ? getComputedStyle(row).display !== "none" : false,
        btnInViewport: !!rect && rect.width > 120 && rect.height >= 44 && rect.top >= 0 && rect.bottom <= 844
      };
    });
    assert(mobileStartState.rowVisible && mobileStartState.btnInViewport, "Mobile 390x844 pins Start Transcode CTA inside viewport after video load");

    // Test /mp4-compressor/ entry
    await page.goto(`http://localhost:${PORT}/mp4-compressor/`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(500);
    const finalUrl = page.url();
    assert(finalUrl.includes("/video-transcoder/"), `mp4-compressor route redirects to video-transcoder (url: ${finalUrl})`);

    // Check for page errors
    if (pageErrors.length > 0) {
      console.error("Browser page errors detected:", pageErrors);
    }
    assert(pageErrors.length === 0, `Zero browser page errors (count: ${pageErrors.length})`);

  } catch (err) {
    console.error("Test execution error:", err);
    failed++;
  } finally {
    await browser.close();
    server.close();
  }

  console.log("\n====================================================");
  console.log(` Test Summary: ${passed} passed, ${failed} failed`);
  console.log("====================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runTests();
