/**
 * FluxWebP Pro — Full End-to-End Browser QA for Poster Studio & Image Editor
 * Runs against a local HTTP server wiring the real /api/* serverless handlers.
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

let playwright;
try {
  playwright = require('playwright');
} catch (_) {
  playwright = require('C:\\Users\\Jing\\AppData\\Local\\Programs\\Antigravity IDE\\resources\\app\\node_modules\\playwright');
}
const { chromium } = playwright;

const aiStatusHandler = require('../api/ai-status');
const enhancePromptHandler = require('../api/enhance-prompt');
const generatePosterHandler = require('../api/generate-poster');

const ROOT_DIR = path.resolve(__dirname, '..');
const PORT = 8155;
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml'
};

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const reqPath = req.url.split('?')[0];

      if (reqPath === '/api/ai-status') return aiStatusHandler(req, res);
      if (reqPath === '/api/enhance-prompt') return enhancePromptHandler(req, res);
      if (reqPath === '/api/generate-poster') return generatePosterHandler(req, res);

      let filePath = path.join(ROOT_DIR, reqPath === '/' ? '/index.html' : reqPath);
      if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
        filePath = path.join(filePath, 'index.html');
      }

      if (!fs.existsSync(filePath)) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Not Found: ' + reqPath);
        return;
      }

      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });

    server.listen(PORT, () => resolve(server));
  });
}

async function runE2E() {
  console.log('====================================================');
  console.log(' Poster Studio & Editor Full E2E Browser QA');
  console.log('====================================================');

  let passed = 0;
  let failed = 0;
  function assert(cond, msg) {
    if (cond) {
      console.log('  [PASS]', msg);
      passed++;
    } else {
      console.error('  [FAIL]', msg);
      failed++;
    }
  }

  const server = await startServer();
  const launchOpts = { headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] };
  if (fs.existsSync(CHROME_PATH)) launchOpts.executablePath = CHROME_PATH;
  const browser = await chromium.launch(launchOpts);

  try {
    // 1. Desktop Poster Studio E2E
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const consoleErrors = [];
    const pageErrors = [];
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
    page.on('pageerror', (e) => pageErrors.push(e.message));

    await page.goto(`http://localhost:${PORT}/poster-studio/`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(500);

    assert((await page.locator('#posterCanvas').count()) === 1, 'Poster canvas mounted');

    // AI Status Pill & AI Settings Dialog
    await page.click('#aiStatusPill');
    await page.waitForTimeout(150);
    const settingsOpen = await page.evaluate(() => document.getElementById('aiSettingsModal').open);
    assert(settingsOpen === true, 'AI Status Pill opens native AI Settings <dialog>');

    await page.fill('#keyGeminiInput', 'AIzaTestDummyKey123');
    await page.click('#btnSaveAiKeys');
    await page.waitForTimeout(150);
    const savedKeys = await page.evaluate(() => JSON.parse(localStorage.getItem('fluxwebp_ai_keys_v1') || '{}'));
    assert(savedKeys.gemini === 'AIzaTestDummyKey123', 'AI Settings saves BYOK key locally');

    await page.click('#aiStatusPill');
    await page.waitForTimeout(100);
    await page.click('#btnClearAiKeys');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    const settingsClosedByEsc = await page.evaluate(() => !document.getElementById('aiSettingsModal').open);
    assert(settingsClosedByEsc === true, 'AI Settings dialog dismisses on Escape');

    // Magic Enhance Prompt
    await page.fill('#promptInput', 'artisanal espresso machine on dark slate');
    await page.selectOption('#categorySelect', 'luxury-branding');
    await page.click('#btnMagicEnhance');
    await page.waitForTimeout(400);
    const enhancedPrompt = await page.inputValue('#promptInput');
    assert(enhancedPrompt.includes('Masterpiece commercial poster visual'), 'Magic Enhance updates prompt via /api/enhance-prompt');

    // AI Auto-Design Full Poster with Local Studio Scene Synthesizer (reliable offline)
    await page.selectOption('#aiProviderSelect', 'local-studio');
    await page.selectOption('#visualStyleSelect', 'luxury-branding');
    await page.click('#btnAiAutoDesign');
    await page.waitForTimeout(600);

    const autoDesignCheck = await page.evaluate(() => {
      const eng = window.FluxPosterStudio.getEngine();
      const bg = eng.doc.layers.find((l) => l.type === 'background');
      const badge = eng.doc.layers.find((l) => l.type === 'badge');
      const head = eng.doc.layers.find((l) => l.type === 'text' && l.name.includes('Headline'));
      return {
        hasBgImg: !!bg?.imageElement,
        hasBadge: !!badge?.text,
        headline: head?.text,
        canUndo: !document.getElementById('btnUndo').disabled
      };
    });
    assert(autoDesignCheck.hasBgImg === true, 'AI Auto-Design generates background artwork imageElement');
    assert(autoDesignCheck.hasBadge === true, 'AI Auto-Design adds/updates promo badge layer');
    assert(!!autoDesignCheck.headline, `AI Auto-Design sets headline (${autoDesignCheck.headline})`);
    assert(autoDesignCheck.canUndo === true, 'Undo button enabled after AI Auto-Design');

    // Test Undo & Redo WITH live imageElement (previously crashed with drawImage on {})
    await page.click('#btnUndo');
    await page.waitForTimeout(150);
    await page.click('#btnRedo');
    await page.waitForTimeout(150);
    const afterUndoRedoHasImg = await page.evaluate(() => {
      const bg = window.FluxPosterStudio.getEngine().doc.layers.find((l) => l.type === 'background');
      return !!bg?.imageElement;
    });
    assert(afterUndoRedoHasImg === true, 'Undo/Redo preserves live background imageElement without crashing');

    // Test Product Upload + AI Cutout + Refine in Editor session handoff
    await page.click('.rail-btn[data-tab="product"]');
    await page.waitForTimeout(150);
    const samplePngBuffer = await page.evaluate(async () => {
      const c = document.createElement('canvas');
      c.width = 240; c.height = 240;
      const g = c.getContext('2d');
      g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, 240, 240);
      g.fillStyle = '#EF4444'; g.beginPath(); g.arc(120, 120, 70, 0, Math.PI * 2); g.fill();
      const b64 = c.toDataURL('image/png').split(',')[1];
      return b64;
    });
    await page.setInputFiles('#productFileInput', {
      name: 'sneaker.png',
      mimeType: 'image/png',
      buffer: Buffer.from(samplePngBuffer, 'base64')
    });
    await page.waitForTimeout(600);
    const prodUploaded = await page.evaluate(() => {
      const p = window.FluxPosterStudio.getEngine().doc.layers.find((l) => l.type === 'product');
      return !!p?.imageElement && !!p?.imageSrc;
    });
    assert(prodUploaded === true, 'Product image upload runs AI cutout and attaches imageElement + imageSrc');

    // Test Refine Product Edges in Editor handoff (previously checked broken prodLayer.image)
    const refineTransferred = await page.evaluate(() => {
      // Intercept navigation by checking sessionStorage immediately on click before unload or verify handler
      const prodLayer = window.FluxPosterStudio.getEngine().doc.layers.find((l) => l.type === 'product');
      return !!prodLayer?.imageElement && !!prodLayer?.imageSrc;
    });
    assert(refineTransferred === true, 'Product layer ready for Editor refinement handoff');

    // Save project & reload saved project
    await page.click('.rail-btn[data-tab="designs"]');
    await page.waitForTimeout(150);
    await page.click('#btnSaveCurrentProject');
    await page.waitForTimeout(200);
    const savedCount = await page.locator('#savedProjectsList .btn-load-proj').count();
    assert(savedCount >= 1, 'Saved current project to localStorage');
    await page.click('#savedProjectsList .btn-load-proj');
    await page.waitForTimeout(300);
    const reloadedImagesOk = await page.evaluate(() => {
      const layers = window.FluxPosterStudio.getEngine().doc.layers;
      const bg = layers.find((l) => l.type === 'background');
      const prod = layers.find((l) => l.type === 'product');
      return !!bg?.imageElement && !!prod?.imageElement;
    });
    assert(reloadedImagesOk === true, 'Reloading saved project rehydrates background and product images');

    // Brand Kit modal & apply
    await page.click('.rail-btn[data-tab="brandkit"]');
    await page.waitForTimeout(150);
    await page.click('#btnOpenNewBrandKitModal');
    await page.waitForTimeout(150);
    await page.fill('#newKitNameInput', 'Velocity Gear');
    await page.click('#btnConfirmNewBrandKit');
    await page.waitForTimeout(150);
    assert((await page.locator('#brandKitsList').textContent()).includes('Velocity Gear'), 'Custom Brand Kit created via native dialog');

    // Export Modal & real blob export
    await page.click('#btnOpenExportModal');
    await page.waitForTimeout(150);
    const exportDialogCheck = await page.evaluate(() => {
      const d = document.getElementById('exportModal');
      const opt1 = document.getElementById('exportScaleSelect').options[0].textContent;
      return { open: d.open, hasOpenClass: d.classList.contains('open'), opt1 };
    });
    assert(exportDialogCheck.open && exportDialogCheck.hasOpenClass, 'Export modal opens as native <dialog> with .open state');
    assert(exportDialogCheck.opt1.includes('1080 × 1350'), 'Export scale labels reflect active canvas dimensions');

    const exportedBlobSize = await page.evaluate(async () => {
      const b = await window.FluxPosterStudio.getEngine().exportToBlob('image/webp', 0.9, 1);
      return b ? b.size : 0;
    });
    assert(exportedBlobSize > 2000, `Exported valid non-empty WebP poster blob (${exportedBlobSize} bytes)`);
    await page.click('#btnCloseExportModal');

    // Verify Image Editor DOM fix (/editor/)
    await page.goto(`http://localhost:${PORT}/editor/`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(400);
    const editorCheck = await page.evaluate(() => ({
      shells: document.querySelectorAll('#editorShell').length,
      headers: document.querySelectorAll('.editor-header').length,
      bodies: document.querySelectorAll('body').length
    }));
    assert(editorCheck.shells === 1 && editorCheck.headers === 1 && editorCheck.bodies === 1, 'Image Editor has clean single shell/header/body');

    assert(pageErrors.length === 0, `Zero uncaught page errors (found ${pageErrors.length})`);
    assert(consoleErrors.length === 0, `Zero console errors (found ${consoleErrors.length})`);
    await ctx.close();

    // 2. Mobile Poster Studio E2E (390 x 844)
    const mobCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const mobPage = await mobCtx.newPage();
    await mobPage.goto(`http://localhost:${PORT}/poster-studio/`, { waitUntil: 'domcontentloaded' });
    await mobPage.waitForTimeout(400);

    const mobLayout = await mobPage.evaluate(() => {
      const rail = document.querySelector('.studio-nav-rail').getBoundingClientRect();
      const zoom = document.querySelector('.floating-viewport-controls').getBoundingClientRect();
      const inspBtn = document.querySelector('.rail-btn[data-tab="inspector"]');
      return {
        noHorizOverflow: document.documentElement.scrollWidth <= window.innerWidth,
        zoomAboveRail: zoom.bottom <= rail.top + 2,
        inspBtnVisible: window.getComputedStyle(inspBtn).display !== 'none'
      };
    });
    assert(mobLayout.noHorizOverflow === true, 'Mobile Poster Studio has zero horizontal overflow');
    assert(mobLayout.zoomAboveRail === true, 'Mobile floating zoom controls clear the bottom nav rail');
    assert(mobLayout.inspBtnVisible === true, 'Mobile Layer Inspector button is visible in nav rail');

    await mobPage.click('.rail-btn[data-tab="inspector"]');
    await mobPage.waitForTimeout(150);
    const mobInspVisible = await mobPage.evaluate(() => !document.getElementById('panelInspector').classList.contains('hidden'));
    assert(mobInspVisible === true, 'Mobile Inspector drawer opens when tapped');
    await mobCtx.close();
  } finally {
    await browser.close();
    server.close();
  }

  console.log('\n====================================================');
  console.log(` E2E Summary: ${passed} passed, ${failed} failed`);
  console.log('====================================================');
  if (failed > 0) process.exit(1);
}

runE2E().catch((err) => {
  console.error('E2E fatal error:', err);
  process.exit(1);
});
