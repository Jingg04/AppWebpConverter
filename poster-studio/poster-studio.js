/**
 * FluxWebP Pro — AI Poster Studio Workspace Controller
 * Connects Multi-Layer Engine, Multi-Provider AI Generation & Auto-Design,
 * AI Background Removal, Template Catalog, Brand Kits, Inspector, and Export Pipeline.
 */

(function () {
  let engine = null;
  let activeGenerationController = null;
  let serverAiStatus = null;

  const AI_KEYS_STORAGE = 'fluxwebp_ai_keys_v1';
  const BRAND_KITS_STORAGE = 'fluxwebp_brand_kits_v1';

  const dom = {
    canvas: document.getElementById('posterCanvas'),
    canvasWrapper: document.getElementById('canvasWrapper'),
    studioViewport: document.getElementById('studioViewport'),
    projectTitleInput: document.getElementById('projectTitleInput'),
    canvasDimPill: document.getElementById('canvasDimPill'),
    aiStatusPill: document.getElementById('aiStatusPill'),
    aiStatusText: document.getElementById('aiStatusText'),
    btnUndo: document.getElementById('btnUndo'),
    btnRedo: document.getElementById('btnRedo'),
    btnOpenInEditor: document.getElementById('btnOpenInEditor'),
    btnOpenExportModal: document.getElementById('btnOpenExportModal'),
    btnCloseExportModal: document.getElementById('btnCloseExportModal'),
    exportModal: document.getElementById('exportModal'),
    btnDownloadExport: document.getElementById('btnDownloadExport'),
    btnSendToCompressor: document.getElementById('btnSendToCompressor'),
    exportFormatSelect: document.getElementById('exportFormatSelect'),
    exportScaleSelect: document.getElementById('exportScaleSelect'),
    exportQualitySlider: document.getElementById('exportQualitySlider'),
    exportQualityVal: document.getElementById('exportQualityVal'),
    // AI Settings Dialog
    aiSettingsModal: document.getElementById('aiSettingsModal'),
    btnOpenAiSettings: document.getElementById('btnOpenAiSettings'),
    aiServerStatusList: document.getElementById('aiServerStatusList'),
    keyGeminiInput: document.getElementById('keyGeminiInput'),
    keyPollinationsInput: document.getElementById('keyPollinationsInput'),
    keyHuggingFaceInput: document.getElementById('keyHuggingFaceInput'),
    keyOpenAiInput: document.getElementById('keyOpenAiInput'),
    keyStabilityInput: document.getElementById('keyStabilityInput'),
    btnSaveAiKeys: document.getElementById('btnSaveAiKeys'),
    btnClearAiKeys: document.getElementById('btnClearAiKeys'),
    // Brand Kit Dialog
    brandKitModal: document.getElementById('brandKitModal'),
    newKitNameInput: document.getElementById('newKitNameInput'),
    newKitPrimaryColor: document.getElementById('newKitPrimaryColor'),
    newKitSecondaryColor: document.getElementById('newKitSecondaryColor'),
    newKitAccentColor: document.getElementById('newKitAccentColor'),
    newKitFontSelect: document.getElementById('newKitFontSelect'),
    btnConfirmNewBrandKit: document.getElementById('btnConfirmNewBrandKit'),
    // Navigation Rail & Panels
    railBtns: document.querySelectorAll('.rail-btn'),
    panels: {
      presets: document.getElementById('panelPresets'),
      generate: document.getElementById('panelGenerate'),
      templates: document.getElementById('panelTemplates'),
      product: document.getElementById('panelProduct'),
      layers: document.getElementById('panelLayers'),
      text: document.getElementById('panelText'),
      inspector: document.getElementById('panelInspector'),
      brandkit: document.getElementById('panelBrandkit'),
      designs: document.getElementById('panelDesigns'),
      history: document.getElementById('panelHistory')
    },
    // Prompt & Generate
    promptInput: document.getElementById('promptInput'),
    categorySelect: document.getElementById('categorySelect'),
    visualStyleSelect: document.getElementById('visualStyleSelect'),
    aiProviderSelect: document.getElementById('aiProviderSelect'),
    btnMagicEnhance: document.getElementById('btnMagicEnhance'),
    btnAiAutoDesign: document.getElementById('btnAiAutoDesign'),
    btnGenerateVisual: document.getElementById('btnGenerateVisual'),
    btnCancelGeneration: document.getElementById('btnCancelGeneration'),
    aiProgressBanner: document.getElementById('aiProgressBanner'),
    // Templates
    templateSearchInput: document.getElementById('templateSearchInput'),
    templateCategoryPills: document.getElementById('templateCategoryPills'),
    templatesCatalogGrid: document.getElementById('templatesCatalogGrid'),
    // Product Upload
    productDropzone: document.getElementById('productDropzone'),
    productFileInput: document.getElementById('productFileInput'),
    autoCutoutCheckbox: document.getElementById('autoCutoutCheckbox'),
    cutoutEngineSelect: document.getElementById('cutoutEngineSelect'),
    productCutoutStatus: document.getElementById('productCutoutStatus'),
    btnManualRefineCutout: document.getElementById('btnManualRefineCutout'),
    // Layers & Inspector
    studioLayersList: document.getElementById('studioLayersList'),
    btnAddTextLayer: document.getElementById('btnAddTextLayer'),
    btnAddBadgeLayer: document.getElementById('btnAddBadgeLayer'),
    btnAddShapeLayer: document.getElementById('btnAddShapeLayer'),
    btnAddNewTextFromPanel: document.getElementById('btnAddNewTextFromPanel'),
    inspectorTitle: document.getElementById('inspectorTitle'),
    inspectorBody: document.getElementById('inspectorBody'),
    mobileInspectorTitle: document.getElementById('mobileInspectorTitle'),
    mobileInspectorBody: document.getElementById('mobileInspectorBody'),
    // Typography Panel
    textLayerInput: document.getElementById('textLayerInput'),
    fontFamilySelect: document.getElementById('fontFamilySelect'),
    fontSizeSlider: document.getElementById('fontSizeSlider'),
    fontSizeVal: document.getElementById('fontSizeVal'),
    textColorPicker: document.getElementById('textColorPicker'),
    // Brand Kits & Saved Designs
    brandKitsList: document.getElementById('brandKitsList'),
    btnOpenNewBrandKitModal: document.getElementById('btnOpenNewBrandKitModal'),
    savedProjectsList: document.getElementById('savedProjectsList'),
    btnSaveCurrentProject: document.getElementById('btnSaveCurrentProject'),
    btnDownloadProjectJson: document.getElementById('btnDownloadProjectJson'),
    btnImportProjectJson: document.getElementById('btnImportProjectJson'),
    importProjectInput: document.getElementById('importProjectInput'),
    generationHistoryList: document.getElementById('generationHistoryList'),
    // Zoom & Viewport
    btnZoomIn: document.getElementById('btnZoomIn'),
    btnZoomOut: document.getElementById('btnZoomOut'),
    btnZoomFit: document.getElementById('btnZoomFit'),
    zoomReadout: document.getElementById('zoomReadout'),
    toastContainer: document.getElementById('toastContainer')
  };

  const DEFAULT_BRAND_KITS = [
    {
      id: 'brand-apex-tech',
      name: 'Apex Neural Systems',
      colors: { primary: '#2563EB', secondary: '#38BDF8', accent: '#F97316' },
      fonts: { heading: 'Space Grotesk', body: 'Inter' }
    },
    {
      id: 'brand-vanguard-luxury',
      name: 'Vanguard Maison Luxe',
      colors: { primary: '#D4AF37', secondary: '#111111', accent: '#F5EBE1' },
      fonts: { heading: 'Cinzel', body: 'Playfair Display' }
    },
    {
      id: 'brand-aeroglide-sports',
      name: 'AeroGlide Athletics',
      colors: { primary: '#EF4444', secondary: '#FACC15', accent: '#0F172A' },
      fonts: { heading: 'Bebas Neue', body: 'Montserrat' }
    }
  ];

  // -------------------------------------------------------------
  // Local Storage Helpers (BYOK Keys & Brand Kits)
  // -------------------------------------------------------------
  function loadAiKeys() {
    try {
      return JSON.parse(localStorage.getItem(AI_KEYS_STORAGE) || '{}') || {};
    } catch (_) {
      return {};
    }
  }

  function saveAiKeys(keys) {
    try {
      localStorage.setItem(AI_KEYS_STORAGE, JSON.stringify(keys));
    } catch (_) {}
  }

  function getActiveCustomKeyForProvider(provider) {
    const keys = loadAiKeys();
    const p = (provider || '').toLowerCase();
    if (p === 'gemini' || p === 'pollinations' || p === 'huggingface' || p === 'openai' || p === 'stability') {
      return (keys[p] || '').trim();
    }
    if (p === 'auto') {
      if (keys.gemini) return { provider: 'gemini', key: keys.gemini.trim() };
      if (keys.pollinations) return { provider: 'pollinations', key: keys.pollinations.trim() };
      if (keys.huggingface) return { provider: 'huggingface', key: keys.huggingface.trim() };
      if (keys.openai) return { provider: 'openai', key: keys.openai.trim() };
      if (keys.stability) return { provider: 'stability', key: keys.stability.trim() };
    }
    return '';
  }

  function getBrandKits() {
    try {
      const custom = JSON.parse(localStorage.getItem(BRAND_KITS_STORAGE) || '[]');
      return Array.isArray(custom) ? [...DEFAULT_BRAND_KITS, ...custom] : [...DEFAULT_BRAND_KITS];
    } catch (_) {
      return [...DEFAULT_BRAND_KITS];
    }
  }

  function saveCustomBrandKit(kit) {
    try {
      const custom = JSON.parse(localStorage.getItem(BRAND_KITS_STORAGE) || '[]');
      const next = Array.isArray(custom) ? [...custom, kit] : [kit];
      localStorage.setItem(BRAND_KITS_STORAGE, JSON.stringify(next));
    } catch (_) {}
  }

  // -------------------------------------------------------------
  // Native Dialog Helpers (including Safari closedby="any" fallback)
  // -------------------------------------------------------------
  function openModalDialog(dialog) {
    if (!dialog) return;
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
    dialog.classList.add('open');
  }

  function closeModalDialog(dialog) {
    if (!dialog) return;
    if (typeof dialog.close === 'function' && dialog.open) {
      dialog.close();
    } else {
      dialog.removeAttribute('open');
    }
    dialog.classList.remove('open');
  }

  function initDialogPolyfills() {
    const dialogs = document.querySelectorAll('dialog.studio-modal-dialog');
    dialogs.forEach((dlg) => {
      dlg.addEventListener('close', () => {
        dlg.classList.remove('open');
        dlg.returnValue = '';
      });
    });

    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e, dialog) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
        let pressedOutside = false;
        dialog.addEventListener('pointerdown', (e) => {
          pressedOutside = outside(e, dialog);
        });
        dialog.addEventListener('pointerup', (e) => {
          if (pressedOutside && outside(e, dialog)) closeModalDialog(dialog);
        });
      }
    }
  }

  // -------------------------------------------------------------
  // Initialization
  // -------------------------------------------------------------
  function init() {
    if (!dom.canvas) return;

    initDialogPolyfills();
    engine = new FluxPosterEngine.PosterEngine(dom.canvas);
    window.posterEngine = engine;

    // Bind engine listeners
    engine.on('selectionChange', (layer) => {
      renderLayersList();
      renderInspector(layer);
      syncTypographyPanel(layer);
    });

    engine.on('historyChange', ({ canUndo, canRedo }) => {
      if (dom.btnUndo) dom.btnUndo.disabled = !canUndo;
      if (dom.btnRedo) dom.btnRedo.disabled = !canRedo;
    });

    engine.on('render', () => {
      updateCanvasDimensionsReadout();
    });

    // Check incoming transferred image or project
    const transferred = consumeTransferredState();
    if (!transferred) {
      initBlankDocument();
    }

    // Bind UI Controls
    bindNavRail();
    bindHeaderControls();
    bindPresets();
    bindAiSettingsDialog();
    bindPromptControls();
    bindTemplatesCatalog();
    bindProductUpload();
    bindLayersList();
    bindTypographyPanel();
    bindBrandKits();
    bindSavedDesigns();
    bindExportModal();
    bindZoomControls();
    bindHandoffActions();
    bindKeyboardShortcuts();

    fitCanvasToViewport();
    checkAiStatus();
  }

  function initBlankDocument() {
    engine.doc.width = 1080;
    engine.doc.height = 1350;
    engine.doc.name = 'Untitled Poster';
    engine.doc.title = 'Untitled Poster';
    if (dom.projectTitleInput) dom.projectTitleInput.value = 'Untitled Poster';

    engine.doc.layers = [
      {
        id: 'layer-bg-default',
        name: 'Background Canvas',
        type: 'background',
        bgType: 'gradient',
        gradientStart: '#0F172A',
        gradientEnd: '#1E293B',
        angle: 135,
        visible: true,
        locked: false
      },
      {
        id: 'layer-headline-guide',
        name: 'Poster Headline',
        type: 'text',
        text: 'CREATIVE POSTER',
        fontSize: 64,
        fontFamily: 'Montserrat',
        fontWeight: '800',
        color: '#FFFFFF',
        align: 'center',
        x: 540,
        y: 180,
        width: 900,
        visible: true,
        locked: false
      },
      {
        id: 'layer-product-drop',
        name: 'Product / Subject',
        type: 'product',
        x: 140,
        y: 340,
        width: 800,
        height: 580,
        objectFit: 'contain',
        placeholderText: 'Drop or Upload Product Photo (AI Cutout)',
        visible: true,
        locked: false
      },
      {
        id: 'layer-subheadline',
        name: 'Subheadline',
        type: 'text',
        text: 'Generate AI artwork or pick a curated template to customize',
        fontSize: 24,
        fontFamily: 'Inter',
        fontWeight: '400',
        color: '#94A3B8',
        align: 'center',
        x: 540,
        y: 980,
        width: 820,
        visible: true,
        locked: false
      }
    ];
    engine.history = [];
    engine.historyIndex = -1;
    engine.pushHistory('Initialize Poster');
    engine.render();
    updateCanvasDimensionsReadout();
    renderLayersList();
    renderInspector(engine.getSelectedLayer());
  }

  function consumeTransferredState() {
    try {
      const importedProj = sessionStorage.getItem('fluxwebp_imported_project');
      if (importedProj) {
        sessionStorage.removeItem('fluxwebp_imported_project');
        const parsed = JSON.parse(importedProj);
        const tmpl = parsed.doc
          ? typeof parsed.doc === 'string'
            ? JSON.parse(parsed.doc)
            : parsed.doc
          : parsed.json
            ? JSON.parse(parsed.json)
            : parsed;
        if (tmpl?.doc) {
          engine.loadSavedDoc(tmpl.doc);
        } else if (Array.isArray(tmpl?.layers)) {
          if (tmpl.width && tmpl.height) engine.loadSavedDoc(tmpl);
          else engine.loadTemplate(tmpl);
        }
        if (dom.projectTitleInput) dom.projectTitleInput.value = parsed.title || tmpl.name || 'Imported Poster';
        fitCanvasToViewport();
        renderLayersList();
        showToast('Loaded saved poster design!');
        return true;
      }

      const incomingBg = sessionStorage.getItem('fluxwebp_poster_bg_image') || sessionStorage.getItem('fluxwebp_poster_image');
      if (incomingBg) {
        sessionStorage.removeItem('fluxwebp_poster_bg_image');
        sessionStorage.removeItem('fluxwebp_poster_image');
        loadTransferredImageIntoBlankPoster(incomingBg, false);
        return true;
      }

      const rawSource = sessionStorage.getItem('fluxwebp_edit_source');
      if (rawSource) {
        sessionStorage.removeItem('fluxwebp_edit_source');
        const parsed = JSON.parse(rawSource);
        if (parsed?.dataUrl) {
          loadTransferredImageIntoBlankPoster(parsed.dataUrl, true);
          return true;
        }
      }
    } catch (err) {
      console.warn('Could not auto-import transferred state:', err);
    }
    return false;
  }

  function loadTransferredImageIntoBlankPoster(dataUrl, autoCutout = false) {
    initBlankDocument();
    fetch(dataUrl)
      .then((res) => res.blob())
      .then((blob) => {
        const file = new File([blob], 'subject.png', { type: blob.type || 'image/png' });
        return engine.loadProductImage(file, { autoRemoveBg: autoCutout });
      })
      .then(() => {
        fitCanvasToViewport();
        showToast('Placed image onto poster canvas!');
      })
      .catch((err) => console.warn('Image transfer failed:', err));
  }

  // -------------------------------------------------------------
  // Header Controls & Keyboard Shortcuts
  // -------------------------------------------------------------
  function bindHeaderControls() {
    dom.btnUndo?.addEventListener('click', () => engine.undo());
    dom.btnRedo?.addEventListener('click', () => engine.redo());
    dom.projectTitleInput?.addEventListener('input', (e) => {
      engine.doc.title = e.target.value;
      engine.doc.name = e.target.value;
    });
  }

  function bindKeyboardShortcuts() {
    document.addEventListener('keydown', (e) => {
      const activeEl = document.activeElement;
      const isEditingField =
        activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'SELECT' || activeEl.isContentEditable);

      const isMod = e.ctrlKey || e.metaKey;
      if (isMod && e.key.toLowerCase() === 'z' && !isEditingField) {
        e.preventDefault();
        if (e.shiftKey) engine.redo();
        else engine.undo();
        return;
      }
      if (isMod && e.key.toLowerCase() === 'y' && !isEditingField) {
        e.preventDefault();
        engine.redo();
        return;
      }
      if (isEditingField) return;

      const selected = engine.getSelectedLayer();
      if (!selected || selected.type === 'background' || selected.locked) return;

      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        engine.deleteLayer(selected.id);
      } else if (e.key === 'Escape') {
        engine.selectLayer(null);
      } else if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        if (e.key === 'ArrowUp') selected.y = (selected.y || 0) - step;
        if (e.key === 'ArrowDown') selected.y = (selected.y || 0) + step;
        if (e.key === 'ArrowLeft') selected.x = (selected.x || 0) - step;
        if (e.key === 'ArrowRight') selected.x = (selected.x || 0) + step;
        engine.render();
      }
    });
  }

  // -------------------------------------------------------------
  // Navigation Rail Switching & Theme Toggle
  // -------------------------------------------------------------
  function bindNavRail() {
    const drawer = document.getElementById('studioDrawer');
    const themeToggleBtn = document.getElementById('themeToggleBtn');

    if (themeToggleBtn) {
      themeToggleBtn.setAttribute('aria-pressed', String(document.documentElement.dataset.theme === 'dark'));
      themeToggleBtn.addEventListener('click', () => {
        const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
        document.documentElement.dataset.theme = next;
        themeToggleBtn.setAttribute('aria-pressed', String(next === 'dark'));
        try {
          localStorage.setItem('fluxwebp-theme', next);
        } catch (_) {}
      });
    }

    if (drawer && window.innerWidth <= 768) {
      drawer.classList.add('collapsed');
      drawer.querySelectorAll('.drawer-header').forEach((hdr) => {
        if (hdr.querySelector('.studio-drawer-close-mobile')) return;
        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'zoom-btn studio-drawer-close-mobile';
        closeBtn.setAttribute('aria-label', 'Close panel');
        closeBtn.innerHTML = '✕';
        closeBtn.addEventListener('click', () => drawer.classList.add('collapsed'));
        hdr.appendChild(closeBtn);
      });
    }

    dom.railBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const tabKey = btn.dataset.tab;
        const wasActive = btn.classList.contains('active');

        if (drawer) {
          if (window.innerWidth <= 768 && wasActive && !drawer.classList.contains('collapsed')) {
            drawer.classList.add('collapsed');
            return;
          }
          drawer.classList.remove('collapsed');
        }

        dom.railBtns.forEach((b) => b.classList.toggle('active', b === btn));

        Object.keys(dom.panels).forEach((k) => {
          const panel = dom.panels[k];
          if (panel) panel.classList.toggle('hidden', k !== tabKey);
        });

        if (tabKey === 'layers') renderLayersList();
        if (tabKey === 'inspector') renderInspector(engine.getSelectedLayer());
        if (tabKey === 'brandkit') renderBrandKits();
        if (tabKey === 'designs') renderSavedDesigns();
        if (tabKey === 'history') renderHistoryList();
      });
    });
  }

  // -------------------------------------------------------------
  // Canvas Presets
  // -------------------------------------------------------------
  function bindPresets() {
    document.querySelectorAll('.preset-card[data-preset]').forEach((card) => {
      card.addEventListener('click', () => {
        document.querySelectorAll('.preset-card[data-preset]').forEach((c) => c.classList.remove('active'));
        card.classList.add('active');

        const presetKey = card.dataset.preset;
        engine.setPreset(presetKey);
        fitCanvasToViewport();
        showToast(`Applied preset: ${card.querySelector('.preset-card-name')?.textContent}`);
      });
    });
  }

  function updateCanvasDimensionsReadout() {
    if (dom.canvasDimPill && engine) {
      dom.canvasDimPill.textContent = `${engine.doc.width} × ${engine.doc.height} px (${engine.doc.dpi || 72} DPI)`;
    }
  }

  // -------------------------------------------------------------
  // AI Engine & BYOK Settings Dialog
  // -------------------------------------------------------------
  function bindAiSettingsDialog() {
    const openSettings = () => {
      const keys = loadAiKeys();
      if (dom.keyGeminiInput) dom.keyGeminiInput.value = keys.gemini || '';
      if (dom.keyPollinationsInput) dom.keyPollinationsInput.value = keys.pollinations || '';
      if (dom.keyHuggingFaceInput) dom.keyHuggingFaceInput.value = keys.huggingface || '';
      if (dom.keyOpenAiInput) dom.keyOpenAiInput.value = keys.openai || '';
      if (dom.keyStabilityInput) dom.keyStabilityInput.value = keys.stability || '';
      renderAiServerStatusCards();
      openModalDialog(dom.aiSettingsModal);
    };

    dom.aiStatusPill?.addEventListener('click', openSettings);
    dom.btnOpenAiSettings?.addEventListener('click', openSettings);

    dom.btnSaveAiKeys?.addEventListener('click', () => {
      const next = {
        gemini: dom.keyGeminiInput?.value.trim() || '',
        pollinations: dom.keyPollinationsInput?.value.trim() || '',
        huggingface: dom.keyHuggingFaceInput?.value.trim() || '',
        openai: dom.keyOpenAiInput?.value.trim() || '',
        stability: dom.keyStabilityInput?.value.trim() || ''
      };
      saveAiKeys(next);
      updateAiStatusPillLabel();
      closeModalDialog(dom.aiSettingsModal);
      showToast('AI API keys saved locally in your browser!');
    });

    dom.btnClearAiKeys?.addEventListener('click', () => {
      saveAiKeys({});
      if (dom.keyGeminiInput) dom.keyGeminiInput.value = '';
      if (dom.keyPollinationsInput) dom.keyPollinationsInput.value = '';
      if (dom.keyHuggingFaceInput) dom.keyHuggingFaceInput.value = '';
      if (dom.keyOpenAiInput) dom.keyOpenAiInput.value = '';
      if (dom.keyStabilityInput) dom.keyStabilityInput.value = '';
      updateAiStatusPillLabel();
      renderAiServerStatusCards();
      showToast('Cleared locally saved API keys.');
    });
  }

  function renderAiServerStatusCards() {
    if (!dom.aiServerStatusList) return;
    const localKeys = loadAiKeys();
    const list = serverAiStatus?.providers || [
      { id: 'puter', name: 'Puter Cloud AI', configured: true, requiresKey: false, costType: 'Free User Session' },
      { id: 'flux-community', name: 'AI Horde Free Queue', configured: true, requiresKey: false, costType: 'Anonymous' },
      { id: 'gemini', name: 'Google Gemini Image', configured: false, requiresKey: true, costType: 'BYOK' },
      { id: 'pollinations', name: 'Pollinations FLUX.1', configured: false, requiresKey: true, costType: 'BYOK' }
    ];

    dom.aiServerStatusList.innerHTML = list
      .map((p) => {
        const hasByok = !!localKeys[p.id];
        const ready = p.configured || hasByok;
        const badgeText = p.configured ? (p.requiresKey ? 'Server Active' : 'Ready (No Key)') : hasByok ? 'BYOK Active' : 'Needs Key';
        const dotColor = ready ? '#22C55E' : '#F59E0B';
        return `
          <div style="border:1px solid var(--studio-panel-border);border-radius:8px;padding:10px;background:var(--studio-surface-subtle);">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
              <strong style="font-size:0.8rem;">${escapeHtml(p.name)}</strong>
              <span style="font-size:0.7rem;font-weight:700;color:${dotColor};">${escapeHtml(badgeText)}</span>
            </div>
            <div style="font-size:0.72rem;color:var(--studio-text-muted);margin-top:4px;">${escapeHtml(p.costType || '')}</div>
          </div>
        `;
      })
      .join('');
  }

  function setAiBanner(message, isError = false) {
    if (!dom.aiProgressBanner) return;
    if (!message) {
      dom.aiProgressBanner.classList.add('hidden');
      dom.aiProgressBanner.classList.remove('error');
      dom.aiProgressBanner.textContent = '';
      return;
    }
    dom.aiProgressBanner.classList.remove('hidden');
    dom.aiProgressBanner.classList.toggle('error', isError);
    dom.aiProgressBanner.textContent = message;
  }

  function resolveProviderAndKey() {
    const selected = dom.aiProviderSelect?.value || 'auto';
    if (selected === 'auto') {
      const byok = getActiveCustomKeyForProvider('auto');
      if (byok && typeof byok === 'object') {
        return { provider: byok.provider, customApiKey: byok.key };
      }
      return { provider: 'auto', customApiKey: '' };
    }
    const customApiKey = getActiveCustomKeyForProvider(selected);
    return {
      provider: selected,
      customApiKey: typeof customApiKey === 'string' ? customApiKey : ''
    };
  }

  // -------------------------------------------------------------
  // AI Prompt, Auto-Design & Artwork Generation
  // -------------------------------------------------------------
  function bindPromptControls() {
    dom.btnMagicEnhance?.addEventListener('click', async () => {
      const orig = dom.promptInput?.value?.trim() || '';
      const category = dom.categorySelect?.value || 'product-advertising';
      const style = dom.visualStyleSelect?.value || 'commercial-advertising';
      const { provider, customApiKey } = resolveProviderAndKey();

      dom.btnMagicEnhance.disabled = true;
      dom.btnMagicEnhance.innerHTML = '<span>Enhancing...</span>';

      try {
        const json = await engine.enhancePromptAndCopy(orig, {
          category,
          style,
          mode: 'enhance',
          provider,
          customApiKey,
          usePuterChat: provider === 'puter'
        });

        if (json.enhancedPrompt && dom.promptInput) {
          dom.promptInput.value = json.enhancedPrompt;
        }
        const headLayer = engine.doc.layers.find(
          (l) => l.type === 'text' && (l.name?.toLowerCase().includes('head') || l.name?.toLowerCase().includes('title'))
        );
        if (headLayer && json.suggestedHeadline) {
          headLayer.text = json.suggestedHeadline;
          engine.pushHistory('AI Enhance Headline');
          engine.render();
        }
        showToast(
          json.aiPowered
            ? `AI Director (${json.textProvider}) enhanced prompt & copy!`
            : 'Enhanced prompt with commercial art direction!'
        );
      } catch (err) {
        console.warn('Enhance prompt error:', err);
        showToast('Enhanced prompt locally.');
      } finally {
        dom.btnMagicEnhance.disabled = false;
        dom.btnMagicEnhance.innerHTML =
          '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 2L9.5 7.5 4 10l5.5 2.5L12 18l2.5-5.5L20 10l-5.5-2.5L12 2z"></path></svg><span>Magic Enhance Prompt</span>';
      }
    });

    const runGenerationFlow = async (autoDesignFullPoster) => {
      const rawPrompt = dom.promptInput?.value?.trim();
      if (!rawPrompt) {
        showToast('Please enter a poster concept description.');
        dom.promptInput?.focus();
        return;
      }

      const category = dom.categorySelect?.value || 'product-advertising';
      const style = dom.visualStyleSelect?.value || 'commercial-advertising';
      const { provider, customApiKey } = resolveProviderAndKey();

      if (activeGenerationController) activeGenerationController.abort();
      activeGenerationController = new AbortController();

      setGenerationBusy(true);
      const startTime = Date.now();

      try {
        let finalPrompt = rawPrompt;
        let negativePrompt = '';

        if (autoDesignFullPoster) {
          setAiBanner('Step 1/2: AI Art Director crafting typography, palette & scene...');
          const blueprint = await engine.enhancePromptAndCopy(rawPrompt, {
            category,
            style,
            mode: 'design',
            provider,
            customApiKey,
            usePuterChat: provider === 'puter'
          });
          if (blueprint.enhancedPrompt) {
            finalPrompt = blueprint.enhancedPrompt;
            if (dom.promptInput) dom.promptInput.value = finalPrompt;
          }
          negativePrompt = blueprint.negativePrompt || '';
          engine.applyAiDesignBlueprint(blueprint);
          renderLayersList();
          renderInspector(engine.getSelectedLayer());
          setAiBanner(`Step 2/2: Generating visual scene (${blueprint.textProvider || 'AI'})...`);
        } else {
          setAiBanner('Generating AI poster artwork...');
        }

        const result = await engine.generatePosterVisual(finalPrompt, {
          style,
          provider,
          customApiKey,
          negativePrompt,
          signal: activeGenerationController.signal,
          onProgress: (msg) => setAiBanner(msg)
        });

        const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
        recordHistoryLog({
          prompt: rawPrompt,
          provider: result.provider,
          model: result.model || 'AI Visual',
          width: engine.doc.width,
          height: engine.doc.height,
          elapsed,
          timestamp: new Date().toLocaleTimeString()
        });

        if (result.fallbackNotice) {
          setAiBanner(result.fallbackNotice, false);
          showToast(`Studio backdrop ready in ${elapsed}s`);
        } else {
          setAiBanner(`Generated with ${result.provider} (${result.model}) in ${elapsed}s!`);
          showToast(`AI Artwork ready in ${elapsed}s!`);
        }
      } catch (err) {
        const msg =
          typeof err === 'string'
            ? err
            : err?.message || err?.error?.message || 'Unknown generation error';
        console.error('Artwork generation error:', err);
        setAiBanner(msg, true);
        showToast(msg);
        if (err?.needsCredentials) {
          renderAiServerStatusCards();
          openModalDialog(dom.aiSettingsModal);
        }
      } finally {
        activeGenerationController = null;
        setGenerationBusy(false);
      }
    };

    dom.btnAiAutoDesign?.addEventListener('click', () => runGenerationFlow(true));
    dom.btnGenerateVisual?.addEventListener('click', () => runGenerationFlow(false));
    dom.btnCancelGeneration?.addEventListener('click', () => {
      if (activeGenerationController) {
        activeGenerationController.abort();
        setAiBanner('Generation cancelled.', false);
      }
    });
  }

  function setGenerationBusy(busy) {
    if (dom.btnAiAutoDesign) {
      dom.btnAiAutoDesign.disabled = busy;
      dom.btnAiAutoDesign.innerHTML = busy
        ? '<span>Designing Poster...</span>'
        : '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 2L9.5 7.5 4 10l5.5 2.5L12 18l2.5-5.5L20 10l-5.5-2.5L12 2z"></path></svg><span>AI Auto-Design Full Poster</span>';
    }
    if (dom.btnGenerateVisual) {
      dom.btnGenerateVisual.disabled = busy;
    }
    if (dom.btnCancelGeneration) {
      dom.btnCancelGeneration.classList.toggle('hidden', !busy);
    }
  }

  // -------------------------------------------------------------
  // Template Catalog
  // -------------------------------------------------------------
  function bindTemplatesCatalog() {
    renderCategoryPills();
    renderTemplatesList();

    dom.templateSearchInput?.addEventListener('input', (e) => {
      const activeCat = dom.templateCategoryPills?.querySelector('.cat-pill.active')?.dataset.cat || 'all';
      renderTemplatesList(e.target.value, activeCat);
    });
  }

  function renderCategoryPills() {
    if (!dom.templateCategoryPills) return;
    const cats = FluxPosterTemplates.getCategories();

    dom.templateCategoryPills.innerHTML = [
      `<button class="cat-pill active" data-cat="all" type="button">All (${cats.length})</button>`,
      ...cats.map((c) => `<button class="cat-pill" data-cat="${escapeHtml(c.id)}" type="button">${escapeHtml(c.name)}</button>`)
    ].join('');

    dom.templateCategoryPills.querySelectorAll('.cat-pill').forEach((pill) => {
      pill.addEventListener('click', () => {
        dom.templateCategoryPills.querySelectorAll('.cat-pill').forEach((p) => p.classList.remove('active'));
        pill.classList.add('active');
        renderTemplatesList(dom.templateSearchInput?.value || '', pill.dataset.cat);
      });
    });
  }

  function renderTemplatesList(query = '', category = 'all') {
    if (!dom.templatesCatalogGrid) return;
    let templates = FluxPosterTemplates.getTemplates();

    if (category && category !== 'all') {
      templates = templates.filter((t) => t.category === category);
    }

    if (query && query.trim()) {
      const q = query.toLowerCase();
      templates = templates.filter(
        (t) =>
          t.name.toLowerCase().includes(q) ||
          t.categoryName.toLowerCase().includes(q) ||
          t.tags.some((tag) => tag.toLowerCase().includes(q))
      );
    }

    dom.templatesCatalogGrid.innerHTML = templates
      .map(
        (t) => `
        <button class="template-item-card" data-template-id="${escapeHtml(t.id)}" type="button" style="text-align:left;padding:0;">
          <div class="template-preview-box" style="background:${escapeHtml(t.previewColor || '#0F172A')};">
            <span class="template-preview-badge">${escapeHtml(t.categoryName)}</span>
            <div style="font-family:'Bebas Neue',sans-serif;font-size:22px;color:#FFFFFF;letter-spacing:1px;padding:0 8px;">
              ${escapeHtml(t.layers.find((l) => l.type === 'text')?.text || t.name)}
            </div>
          </div>
          <div class="template-card-info">
            <div class="template-card-name">${escapeHtml(t.name)}</div>
            <div class="template-card-meta">${escapeHtml(t.dimensions.label)}</div>
          </div>
        </button>
      `
      )
      .join('');

    dom.templatesCatalogGrid.querySelectorAll('.template-item-card').forEach((card) => {
      card.addEventListener('click', () => {
        const tmplId = card.dataset.templateId;
        const tmpl = FluxPosterTemplates.getTemplateById(tmplId);
        if (tmpl) {
          engine.loadTemplate(tmpl);
          if (dom.projectTitleInput) dom.projectTitleInput.value = tmpl.name;
          if (dom.promptInput && tmpl.prompt) dom.promptInput.value = tmpl.prompt;
          if (dom.categorySelect && tmpl.category) dom.categorySelect.value = tmpl.category;
          if (dom.visualStyleSelect && tmpl.style) dom.visualStyleSelect.value = tmpl.style;
          fitCanvasToViewport();
          showToast(`Loaded template: ${tmpl.name}`);
        }
      });
    });
  }

  // -------------------------------------------------------------
  // Product Upload & AI Background Removal
  // -------------------------------------------------------------
  async function handleProductFile(file) {
    if (!file) return;
    const autoRemoveBg = dom.autoCutoutCheckbox ? dom.autoCutoutCheckbox.checked : true;
    const bgEngine = dom.cutoutEngineSelect?.value || 'fast';

    const setCutoutStatus = (msg, isError = false) => {
      if (!dom.productCutoutStatus) return;
      if (!msg) {
        dom.productCutoutStatus.classList.add('hidden');
        return;
      }
      dom.productCutoutStatus.classList.remove('hidden');
      dom.productCutoutStatus.classList.toggle('error', isError);
      dom.productCutoutStatus.textContent = msg;
    };

    setCutoutStatus(
      autoRemoveBg
        ? `Running ${bgEngine === 'rmbg' ? 'Deep Neural RMBG-1.4' : 'Instant AI Cutout'}...`
        : 'Placing product image...'
    );

    try {
      await engine.loadProductImage(file, {
        autoRemoveBg,
        bgEngine,
        onProgress: (p) => {
          if (p?.message) setCutoutStatus(p.message);
        }
      });
      setCutoutStatus('Product cutout ready on canvas!');
      showToast('Product placed on poster canvas!');
    } catch (err) {
      console.error('Product load error:', err);
      setCutoutStatus('Product load error: ' + err.message, true);
      showToast('Product load error: ' + err.message);
    }
  }

  function bindProductUpload() {
    dom.productDropzone?.addEventListener('click', () => {
      dom.productFileInput?.click();
    });

    dom.productDropzone?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        dom.productFileInput?.click();
      }
    });

    dom.productDropzone?.addEventListener('dragover', (e) => {
      e.preventDefault();
      dom.productDropzone.classList.add('studio-dropzone-active');
    });

    dom.productDropzone?.addEventListener('dragleave', () => {
      dom.productDropzone.classList.remove('studio-dropzone-active');
    });

    dom.productDropzone?.addEventListener('drop', (e) => {
      e.preventDefault();
      dom.productDropzone.classList.remove('studio-dropzone-active');
      const file = e.dataTransfer?.files?.[0];
      if (file) handleProductFile(file);
    });

    dom.productFileInput?.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (file) handleProductFile(file);
      e.target.value = '';
    });

    dom.btnManualRefineCutout?.addEventListener('click', () => {
      const selected = engine.getSelectedLayer();
      const prodLayer =
        selected?.type === 'product' || selected?.type === 'image'
          ? selected
          : engine.doc.layers.find((l) => (l.type === 'product' || l.type === 'image') && l.imageElement);

      if (prodLayer && (prodLayer.imageElement || prodLayer.imageSrc)) {
        try {
          let dataUrl = prodLayer.imageSrc;
          if (!dataUrl && prodLayer.imageElement) {
            const c = document.createElement('canvas');
            c.width = prodLayer.imageElement.naturalWidth || prodLayer.imageElement.width || 800;
            c.height = prodLayer.imageElement.naturalHeight || prodLayer.imageElement.height || 800;
            c.getContext('2d').drawImage(prodLayer.imageElement, 0, 0);
            dataUrl = c.toDataURL('image/png');
          }
          sessionStorage.setItem('fluxwebp_imported_editor_image', dataUrl);
          sessionStorage.setItem('fluxwebp_editor_title', prodLayer.name || 'Refine Cutout Edge');
          sessionStorage.setItem('fluxwebp_auto_remove_bg', 'true');
          window.location.href = '/editor/';
        } catch (err) {
          showToast('Could not transfer cutout: ' + err.message);
        }
      } else {
        showToast('Please upload a product photo first to refine edges.');
      }
    });
  }

  // -------------------------------------------------------------
  // Document Layers & Inspector
  // -------------------------------------------------------------
  function bindLayersList() {
    dom.btnAddTextLayer?.addEventListener('click', () => {
      engine.addLayer({
        type: 'text',
        name: 'Custom Text',
        text: 'YOUR TEXT HERE',
        x: Math.round(engine.doc.width / 2),
        y: Math.round(engine.doc.height / 2),
        width: Math.round(engine.doc.width * 0.8),
        fontSize: 48,
        fontFamily: 'Montserrat',
        fontWeight: '700',
        color: '#FFFFFF',
        align: 'center'
      });
    });

    dom.btnAddBadgeLayer?.addEventListener('click', () => {
      engine.addLayer({
        type: 'badge',
        name: 'Promo Badge',
        text: 'LIMITED EDITION',
        x: Math.round(engine.doc.width / 2),
        y: Math.round(engine.doc.height / 2),
        fontSize: 20,
        fontFamily: 'Montserrat',
        fontWeight: '800',
        color: '#FFFFFF',
        bgColor: '#2563EB'
      });
    });

    dom.btnAddShapeLayer?.addEventListener('click', () => {
      engine.addLayer({
        type: 'shape',
        name: 'Accent Frame',
        shapeType: 'rect',
        x: Math.round(engine.doc.width * 0.15),
        y: Math.round(engine.doc.height * 0.25),
        width: Math.round(engine.doc.width * 0.7),
        height: Math.round(engine.doc.height * 0.5),
        fillColor: 'rgba(37, 99, 235, 0.12)',
        strokeColor: '#38BDF8',
        strokeWidth: 4,
        borderRadius: 24
      });
    });
  }

  function bindTypographyPanel() {
    dom.btnAddNewTextFromPanel?.addEventListener('click', () => {
      const text = dom.textLayerInput?.value || 'NEW HEADLINE';
      const font = dom.fontFamilySelect?.value || 'Inter';
      const size = Number(dom.fontSizeSlider?.value) || 54;
      const color = dom.textColorPicker?.value || '#FFFFFF';

      engine.addLayer({
        type: 'text',
        name: 'Heading Layer',
        text,
        x: Math.round(engine.doc.width / 2),
        y: Math.round(engine.doc.height / 2),
        width: Math.round(engine.doc.width * 0.85),
        fontSize: size,
        fontFamily: font,
        fontWeight: '800',
        color,
        align: 'center'
      });
      showToast('Added new typography layer!');
    });

    dom.textLayerInput?.addEventListener('input', () => {
      const layer = engine.getSelectedLayer();
      if (layer && (layer.type === 'text' || layer.type === 'badge')) {
        layer.text = dom.textLayerInput.value;
        engine.render();
        renderInspector(layer);
      }
    });

    dom.fontFamilySelect?.addEventListener('change', () => {
      const layer = engine.getSelectedLayer();
      if (layer && (layer.type === 'text' || layer.type === 'badge')) {
        layer.fontFamily = dom.fontFamilySelect.value;
        engine.pushHistory('Change Font Family');
        engine.render();
        renderInspector(layer);
      }
    });

    dom.fontSizeSlider?.addEventListener('input', () => {
      const val = dom.fontSizeSlider.value;
      if (dom.fontSizeVal) dom.fontSizeVal.textContent = `${val} px`;
      const layer = engine.getSelectedLayer();
      if (layer && (layer.type === 'text' || layer.type === 'badge')) {
        layer.fontSize = Number(val);
        engine.render();
      }
    });

    dom.fontSizeSlider?.addEventListener('change', () => {
      const layer = engine.getSelectedLayer();
      if (layer && (layer.type === 'text' || layer.type === 'badge')) {
        engine.pushHistory('Resize Typography');
        renderInspector(layer);
      }
    });

    dom.textColorPicker?.addEventListener('input', () => {
      const layer = engine.getSelectedLayer();
      if (layer && (layer.type === 'text' || layer.type === 'badge')) {
        layer.color = dom.textColorPicker.value;
        engine.render();
        renderInspector(layer);
      }
    });
  }

  function syncTypographyPanel(layer) {
    if (!layer || (layer.type !== 'text' && layer.type !== 'badge')) return;
    if (dom.textLayerInput && document.activeElement !== dom.textLayerInput) {
      dom.textLayerInput.value = layer.text || '';
    }
    if (dom.fontFamilySelect && layer.fontFamily) dom.fontFamilySelect.value = layer.fontFamily;
    if (dom.fontSizeSlider && layer.fontSize) {
      dom.fontSizeSlider.value = layer.fontSize;
      if (dom.fontSizeVal) dom.fontSizeVal.textContent = `${layer.fontSize} px`;
    }
    if (dom.textColorPicker && layer.color && layer.color.startsWith('#')) {
      dom.textColorPicker.value = layer.color;
    }
  }

  function renderLayersList() {
    if (!dom.studioLayersList || !engine) return;
    const layers = engine.getLayers();
    const selId = engine.selectedLayerId;

    dom.studioLayersList.innerHTML = layers
      .slice()
      .reverse()
      .map(
        (layer) => `
        <div class="layer-item-row ${layer.id === selId ? 'active' : ''}" data-layer-id="${escapeHtml(layer.id)}">
          <div class="layer-row-left">
            <svg class="layer-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              ${layer.type === 'text' ? '<polyline points="4 7 4 4 20 4 20 7"></polyline><line x1="12" y1="4" x2="12" y2="20"></line>' : ''}
              ${layer.type === 'badge' ? '<rect x="3" y="6" width="18" height="12" rx="4"></rect>' : ''}
              ${layer.type === 'shape' ? '<rect x="4" y="4" width="16" height="16" rx="2"></rect>' : ''}
              ${layer.type === 'product' || layer.type === 'image' ? '<rect x="3" y="3" width="18" height="18" rx="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline>' : ''}
              ${layer.type === 'background' ? '<rect x="3" y="3" width="18" height="18" rx="2"></rect>' : ''}
            </svg>
            <span class="layer-name">${escapeHtml(layer.name || layer.type)}</span>
          </div>
          <div class="layer-row-actions">
            <button class="layer-action-icon-btn btn-toggle-vis" data-id="${escapeHtml(layer.id)}" title="Toggle Visibility" aria-label="Toggle visibility" type="button">
              ${layer.visible ? '👁' : '🚫'}
            </button>
            ${layer.type !== 'background' ? `<button class="layer-action-icon-btn btn-del-layer" data-id="${escapeHtml(layer.id)}" title="Delete Layer" aria-label="Delete layer" type="button">🗑</button>` : ''}
          </div>
        </div>
      `
      )
      .join('');

    dom.studioLayersList.querySelectorAll('.layer-item-row').forEach((row) => {
      row.addEventListener('click', (e) => {
        if (e.target.closest('.btn-toggle-vis') || e.target.closest('.btn-del-layer')) return;
        engine.selectLayer(row.dataset.layerId);
      });
    });

    dom.studioLayersList.querySelectorAll('.btn-toggle-vis').forEach((btn) => {
      btn.addEventListener('click', () => {
        const layer = engine.doc.layers.find((l) => l.id === btn.dataset.id);
        if (layer) {
          layer.visible = !layer.visible;
          engine.pushHistory(`${layer.visible ? 'Show' : 'Hide'} ${layer.name || 'Layer'}`);
          engine.render();
          renderLayersList();
        }
      });
    });

    dom.studioLayersList.querySelectorAll('.btn-del-layer').forEach((btn) => {
      btn.addEventListener('click', () => {
        engine.deleteLayer(btn.dataset.id);
      });
    });
  }

  function buildInspectorMarkup(layer, prefix) {
    if (!layer) {
      return `
        <div style="font-size:0.84rem;color:var(--studio-text-muted);line-height:1.5;">
          <div>Dimensions: <strong>${engine.doc.width} × ${engine.doc.height} px</strong></div>
          <div>Layers: <strong>${engine.doc.layers.length} total</strong></div>
          <div style="margin-top:8px;">Click any layer on the canvas or in the Layers tab to edit properties.</div>
        </div>
      `;
    }

    const p = prefix;
    const opacityPct = Math.round((typeof layer.opacity === 'number' ? layer.opacity : 1) * 100);
    const rotationDeg = Math.round(layer.rotation || 0);

    const commonControls =
      layer.type !== 'background'
        ? `
      <div class="form-group" style="margin-top:14px;border-top:1px solid var(--studio-panel-border);padding-top:14px;">
        <div style="display:flex;justify-content:space-between;margin-bottom:4px;">
          <label for="${p}Opacity" class="form-label">Opacity</label>
          <span style="font-family:var(--studio-font-mono);font-size:0.78rem;">${opacityPct}%</span>
        </div>
        <input type="range" id="${p}Opacity" min="5" max="100" value="${opacityPct}" style="width:100%;" />
      </div>
      <div class="form-group">
        <div style="display:flex;justify-content:space-between;margin-bottom:4px;">
          <label for="${p}Rotation" class="form-label">Rotation</label>
          <span style="font-family:var(--studio-font-mono);font-size:0.78rem;">${rotationDeg}°</span>
        </div>
        <input type="range" id="${p}Rotation" min="-180" max="180" value="${rotationDeg}" style="width:100%;" />
      </div>
      <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:8px;margin-top:12px;">
        <button class="btn btn-outline btn-sm" id="${p}LayerUp" type="button">Bring Forward</button>
        <button class="btn btn-outline btn-sm" id="${p}LayerDown" type="button">Send Back</button>
        <button class="btn btn-outline btn-sm" id="${p}Duplicate" type="button">Duplicate</button>
        <button class="btn btn-outline btn-sm" id="${p}Delete" type="button" style="color:var(--studio-danger);border-color:rgba(239,68,68,0.35);">Delete</button>
      </div>
    `
        : '';

    if (layer.type === 'text') {
      return `
        <div class="form-group">
          <label for="${p}TextInput" class="form-label">Text Content</label>
          <textarea id="${p}TextInput" class="form-textarea" style="min-height:60px;">${escapeHtml(layer.text || '')}</textarea>
        </div>
        <div class="form-group">
          <label for="${p}FontSelect" class="form-label">Font Family</label>
          <select id="${p}FontSelect" class="form-select">
            ${FluxPosterEngine.AVAILABLE_FONTS.map(
              (f) => `<option value="${escapeHtml(f.name)}" ${layer.fontFamily === f.name ? 'selected' : ''}>${escapeHtml(f.name)}</option>`
            ).join('')}
          </select>
        </div>
        <div class="form-group">
          <div style="display:flex;justify-content:space-between;">
            <label for="${p}FontSize" class="form-label">Font Size</label>
            <span style="font-family:var(--studio-font-mono);font-size:0.8rem;">${layer.fontSize || 48}px</span>
          </div>
          <input type="range" id="${p}FontSize" min="14" max="180" value="${layer.fontSize || 48}" style="width:100%;" />
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;" class="form-group">
          <div>
            <label for="${p}TextColor" class="form-label">Color</label>
            <input type="color" id="${p}TextColor" value="${toHexColor(layer.color, '#FFFFFF')}" style="width:100%;height:36px;border:1px solid var(--studio-panel-border);border-radius:6px;background:transparent;" />
          </div>
          <div>
            <label for="${p}Align" class="form-label">Align</label>
            <select id="${p}Align" class="form-select">
              <option value="left" ${layer.align === 'left' ? 'selected' : ''}>Left</option>
              <option value="center" ${!layer.align || layer.align === 'center' ? 'selected' : ''}>Center</option>
              <option value="right" ${layer.align === 'right' ? 'selected' : ''}>Right</option>
            </select>
          </div>
        </div>
        ${commonControls}
      `;
    }

    if (layer.type === 'badge') {
      return `
        <div class="form-group">
          <label for="${p}TextInput" class="form-label">Badge Label</label>
          <input type="text" id="${p}TextInput" class="form-input" value="${escapeHtml(layer.text || '')}" />
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;" class="form-group">
          <div>
            <label for="${p}TextColor" class="form-label">Text Color</label>
            <input type="color" id="${p}TextColor" value="${toHexColor(layer.color, '#FFFFFF')}" style="width:100%;height:36px;border:1px solid var(--studio-panel-border);border-radius:6px;background:transparent;" />
          </div>
          <div>
            <label for="${p}BadgeBg" class="form-label">Pill Fill</label>
            <input type="color" id="${p}BadgeBg" value="${toHexColor(layer.bgColor, '#2563EB')}" style="width:100%;height:36px;border:1px solid var(--studio-panel-border);border-radius:6px;background:transparent;" />
          </div>
        </div>
        <div class="form-group">
          <div style="display:flex;justify-content:space-between;">
            <label for="${p}FontSize" class="form-label">Text Size</label>
            <span style="font-family:var(--studio-font-mono);font-size:0.8rem;">${layer.fontSize || 20}px</span>
          </div>
          <input type="range" id="${p}FontSize" min="12" max="72" value="${layer.fontSize || 20}" style="width:100%;" />
        </div>
        ${commonControls}
      `;
    }

    if (layer.type === 'shape') {
      return `
        <div class="form-group">
          <label for="${p}ShapeType" class="form-label">Shape Geometry</label>
          <select id="${p}ShapeType" class="form-select">
            <option value="rect" ${layer.shapeType !== 'circle' ? 'selected' : ''}>Rounded Rectangle</option>
            <option value="circle" ${layer.shapeType === 'circle' ? 'selected' : ''}>Circle / Ellipse</option>
          </select>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;" class="form-group">
          <div>
            <label for="${p}ShapeFill" class="form-label">Fill</label>
            <input type="color" id="${p}ShapeFill" value="${toHexColor(layer.fillColor, '#2563EB')}" style="width:100%;height:36px;border:1px solid var(--studio-panel-border);border-radius:6px;background:transparent;" />
          </div>
          <div>
            <label for="${p}ShapeStroke" class="form-label">Border</label>
            <input type="color" id="${p}ShapeStroke" value="${toHexColor(layer.strokeColor, '#38BDF8')}" style="width:100%;height:36px;border:1px solid var(--studio-panel-border);border-radius:6px;background:transparent;" />
          </div>
        </div>
        ${commonControls}
      `;
    }

    if (layer.type === 'product' || layer.type === 'image') {
      return `
        <div class="form-group">
          <div class="form-label">Dimensions</div>
          <div style="font-size:0.8rem;color:var(--studio-text-muted);font-family:var(--studio-font-mono);">
            ${Math.round(layer.width || 0)} × ${Math.round(layer.height || 0)} px
          </div>
        </div>
        <div class="form-group" style="display:flex;flex-direction:column;gap:8px;">
          <button class="btn btn-outline btn-block btn-sm" id="${p}ReplaceProduct" type="button">Upload / Replace Subject</button>
          <button class="btn btn-outline btn-block btn-sm" id="${p}CenterLayer" type="button">Center on Canvas</button>
        </div>
        ${commonControls}
      `;
    }

    if (layer.type === 'background') {
      const startCol = toHexColor(layer.gradientStart || layer.gradientColors?.[0] || layer.color, '#0F172A');
      const endCol = toHexColor(layer.gradientEnd || layer.gradientColors?.[1] || layer.color, '#1E293B');
      return `
        <div class="form-group">
          <div class="form-label">Background Source</div>
          <div style="font-size:0.8rem;color:var(--studio-text-muted);margin-bottom:10px;">
            ${layer.imageElement ? `AI Image (${escapeHtml(layer.provider || 'Cloud AI')})` : 'Studio Gradient / Color'}
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:12px;">
            <div>
              <label for="${p}BgStart" class="form-label">Start Color</label>
              <input type="color" id="${p}BgStart" value="${startCol}" style="width:100%;height:36px;border:1px solid var(--studio-panel-border);border-radius:6px;background:transparent;" />
            </div>
            <div>
              <label for="${p}BgEnd" class="form-label">End Color</label>
              <input type="color" id="${p}BgEnd" value="${endCol}" style="width:100%;height:36px;border:1px solid var(--studio-panel-border);border-radius:6px;background:transparent;" />
            </div>
          </div>
        </div>
        <div class="form-group" style="display:flex;flex-direction:column;gap:8px;">
          <button class="btn btn-ai-gradient btn-block btn-sm" id="${p}RegenerateBg" type="button">Generate AI Backdrop</button>
          ${layer.imageElement ? `<button class="btn btn-outline btn-block btn-sm" id="${p}ClearBgImg" type="button">Switch Back to Gradient</button>` : ''}
        </div>
      `;
    }

    return commonControls;
  }

  function wireInspectorEvents(container, layer, prefix) {
    if (!container || !layer) return;
    const byId = (suffix) => container.querySelector(`#${prefix}${suffix}`);

    byId('TextInput')?.addEventListener('input', (e) => {
      layer.text = e.target.value;
      engine.render();
      syncTypographyPanel(layer);
    });
    byId('TextInput')?.addEventListener('change', () => engine.pushHistory('Edit Text'));

    byId('FontSelect')?.addEventListener('change', (e) => {
      layer.fontFamily = e.target.value;
      engine.pushHistory('Change Font');
      engine.render();
      syncTypographyPanel(layer);
    });

    byId('FontSize')?.addEventListener('input', (e) => {
      layer.fontSize = Number(e.target.value);
      engine.render();
      syncTypographyPanel(layer);
    });
    byId('FontSize')?.addEventListener('change', () => engine.pushHistory('Resize Font'));

    byId('TextColor')?.addEventListener('input', (e) => {
      layer.color = e.target.value;
      engine.render();
      syncTypographyPanel(layer);
    });

    byId('Align')?.addEventListener('change', (e) => {
      layer.align = e.target.value;
      engine.pushHistory('Change Alignment');
      engine.render();
    });

    byId('BadgeBg')?.addEventListener('input', (e) => {
      layer.bgColor = e.target.value;
      engine.render();
    });

    byId('ShapeType')?.addEventListener('change', (e) => {
      layer.shapeType = e.target.value;
      engine.pushHistory('Change Shape');
      engine.render();
    });
    byId('ShapeFill')?.addEventListener('input', (e) => {
      layer.fillColor = e.target.value;
      engine.render();
    });
    byId('ShapeStroke')?.addEventListener('input', (e) => {
      layer.strokeColor = e.target.value;
      layer.strokeWidth = layer.strokeWidth || 4;
      engine.render();
    });

    byId('Opacity')?.addEventListener('input', (e) => {
      layer.opacity = Number(e.target.value) / 100;
      engine.render();
    });
    byId('Opacity')?.addEventListener('change', () => engine.pushHistory('Adjust Opacity'));

    byId('Rotation')?.addEventListener('input', (e) => {
      layer.rotation = Number(e.target.value);
      engine.render();
    });
    byId('Rotation')?.addEventListener('change', () => engine.pushHistory('Rotate Layer'));

    byId('LayerUp')?.addEventListener('click', () => engine.moveLayerStep(layer.id, 1));
    byId('LayerDown')?.addEventListener('click', () => engine.moveLayerStep(layer.id, -1));
    byId('Duplicate')?.addEventListener('click', () => engine.duplicateLayer(layer.id));
    byId('Delete')?.addEventListener('click', () => engine.deleteLayer(layer.id));

    byId('ReplaceProduct')?.addEventListener('click', () => dom.productFileInput?.click());
    byId('CenterLayer')?.addEventListener('click', () => {
      layer.x = Math.round((engine.doc.width - (layer.width || 200)) / 2);
      layer.y = Math.round((engine.doc.height - (layer.height || 200)) / 2);
      engine.pushHistory('Center Layer');
      engine.render();
    });

    byId('BgStart')?.addEventListener('input', (e) => {
      layer.bgType = 'gradient';
      layer.gradientStart = e.target.value;
      delete layer.imageElement;
      delete layer.imageSrc;
      engine.render();
    });
    byId('BgEnd')?.addEventListener('input', (e) => {
      layer.bgType = 'gradient';
      layer.gradientEnd = e.target.value;
      delete layer.imageElement;
      delete layer.imageSrc;
      engine.render();
    });
    byId('RegenerateBg')?.addEventListener('click', () => {
      document.querySelector('.rail-btn[data-tab="generate"]')?.click();
    });
    byId('ClearBgImg')?.addEventListener('click', () => {
      delete layer.imageElement;
      delete layer.imageSrc;
      layer.bgType = 'gradient';
      engine.pushHistory('Reset Background to Gradient');
      engine.render();
      renderInspector(layer);
    });
  }

  function renderInspector(layer) {
    const title = layer ? layer.name || 'Layer Properties' : 'Poster Document';
    if (dom.inspectorTitle) dom.inspectorTitle.textContent = title;
    if (dom.mobileInspectorTitle) dom.mobileInspectorTitle.textContent = title;

    if (dom.inspectorBody) {
      dom.inspectorBody.innerHTML = buildInspectorMarkup(layer, 'inspD_');
      wireInspectorEvents(dom.inspectorBody, layer, 'inspD_');
    }
    if (dom.mobileInspectorBody) {
      dom.mobileInspectorBody.innerHTML = buildInspectorMarkup(layer, 'inspM_');
      wireInspectorEvents(dom.mobileInspectorBody, layer, 'inspM_');
    }
  }

  // -------------------------------------------------------------
  // Brand Kits Management
  // -------------------------------------------------------------
  function bindBrandKits() {
    renderBrandKits();

    dom.btnOpenNewBrandKitModal?.addEventListener('click', () => {
      openModalDialog(dom.brandKitModal);
    });

    dom.btnConfirmNewBrandKit?.addEventListener('click', () => {
      const name = dom.newKitNameInput?.value?.trim();
      if (!name) {
        showToast('Please enter a Brand Kit name.');
        return;
      }
      const newKit = {
        id: 'brand-' + Date.now(),
        name,
        colors: {
          primary: dom.newKitPrimaryColor?.value || '#2563EB',
          secondary: dom.newKitSecondaryColor?.value || '#0F172A',
          accent: dom.newKitAccentColor?.value || '#F97316'
        },
        fonts: {
          heading: dom.newKitFontSelect?.value || 'Montserrat',
          body: 'Inter'
        }
      };
      saveCustomBrandKit(newKit);
      renderBrandKits();
      closeModalDialog(dom.brandKitModal);
      showToast(`Created Brand Kit: ${newKit.name}`);
    });
  }

  function renderBrandKits() {
    if (!dom.brandKitsList) return;
    const kits = getBrandKits();

    dom.brandKitsList.innerHTML = kits
      .map(
        (kit) => `
      <div class="preset-card" style="padding:12px;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <div style="font-weight:700;font-size:0.88rem;">${escapeHtml(kit.name)}</div>
          <button class="btn btn-sm btn-outline btn-apply-kit" data-id="${escapeHtml(kit.id)}" type="button" style="padding:3px 8px;font-size:0.75rem;">Apply Kit</button>
        </div>
        <div style="font-size:0.72rem;color:var(--studio-text-muted);margin-top:4px;">
          Heading: ${escapeHtml(kit.fonts.heading)} • Body: ${escapeHtml(kit.fonts.body)}
        </div>
        <div class="brandkit-colors-preview">
          <div class="color-swatch-circle" style="background:${escapeHtml(kit.colors.primary)};"></div>
          <div class="color-swatch-circle" style="background:${escapeHtml(kit.colors.secondary)};"></div>
          <div class="color-swatch-circle" style="background:${escapeHtml(kit.colors.accent)};"></div>
        </div>
      </div>
    `
      )
      .join('');

    dom.brandKitsList.querySelectorAll('.btn-apply-kit').forEach((btn) => {
      btn.addEventListener('click', () => {
        const kit = getBrandKits().find((k) => k.id === btn.dataset.id);
        if (kit) {
          engine.applyBrandKit(kit);
          showToast(`Applied Brand Kit: ${kit.name}`);
        }
      });
    });
  }

  // -------------------------------------------------------------
  // Saved Designs & .fluxposter Export / Import
  // -------------------------------------------------------------
  function bindSavedDesigns() {
    dom.btnSaveCurrentProject?.addEventListener('click', () => {
      try {
        const json = engine.exportProjectJSON();
        const title = dom.projectTitleInput?.value?.trim() || 'Untitled Poster';
        const key = 'fluxwebp_project_' + Date.now();
        localStorage.setItem(key, JSON.stringify({ id: key, title, json, date: new Date().toLocaleDateString() }));
        renderSavedDesigns();
        showToast('Project saved to local storage!');
      } catch (err) {
        showToast('Save failed (storage limit exceeded? Try exporting .fluxposter file).');
      }
    });

    dom.btnDownloadProjectJson?.addEventListener('click', () => {
      const json = engine.exportProjectJSON();
      const title = (dom.projectTitleInput?.value?.trim() || 'poster').toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${title || 'poster'}.fluxposter`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      showToast('Exported .fluxposter editable file!');
    });

    dom.btnImportProjectJson?.addEventListener('click', () => dom.importProjectInput?.click());
    dom.importProjectInput?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (!parsed?.doc) throw new Error('Invalid .fluxposter file');
        await engine.loadSavedDoc(parsed.doc);
        if (dom.projectTitleInput) dom.projectTitleInput.value = parsed.doc.title || file.name.replace(/\.[^.]+$/, '');
        fitCanvasToViewport();
        renderLayersList();
        showToast('Imported .fluxposter project!');
      } catch (err) {
        showToast('Import failed: ' + err.message);
      } finally {
        e.target.value = '';
      }
    });
  }

  function renderSavedDesigns() {
    if (!dom.savedProjectsList) return;

    const saved = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('fluxwebp_project_')) {
        try {
          const item = JSON.parse(localStorage.getItem(k));
          if (item?.id) saved.push(item);
        } catch (_) {}
      }
    }

    if (saved.length === 0) {
      dom.savedProjectsList.innerHTML = `<div style="font-size:0.8rem;color:var(--studio-text-muted);">No saved designs yet. Click Save Current Project above.</div>`;
      return;
    }

    dom.savedProjectsList.innerHTML = saved
      .map(
        (proj) => `
        <div class="preset-card" style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <div style="min-width:0;">
            <div style="font-weight:600;font-size:0.84rem;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(proj.title || 'Untitled')}</div>
            <div style="font-size:0.72rem;color:var(--studio-text-muted);">${escapeHtml(proj.date || '')}</div>
          </div>
          <div style="display:flex;gap:6px;flex-shrink:0;">
            <button class="btn btn-sm btn-outline btn-load-proj" data-id="${escapeHtml(proj.id)}" type="button">Open</button>
            <button class="btn btn-sm btn-outline btn-del-proj" data-id="${escapeHtml(proj.id)}" type="button" aria-label="Delete project" style="color:var(--studio-danger);">✕</button>
          </div>
        </div>
      `
      )
      .join('');

    dom.savedProjectsList.querySelectorAll('.btn-load-proj').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          const item = JSON.parse(localStorage.getItem(btn.dataset.id));
          if (item?.json) {
            const parsed = JSON.parse(item.json);
            await engine.loadSavedDoc(parsed.doc);
            if (dom.projectTitleInput) dom.projectTitleInput.value = item.title || 'Poster';
            fitCanvasToViewport();
            renderLayersList();
            showToast(`Opened project: ${item.title}`);
          }
        } catch (err) {
          showToast('Could not open project: ' + err.message);
        }
      });
    });

    dom.savedProjectsList.querySelectorAll('.btn-del-proj').forEach((btn) => {
      btn.addEventListener('click', () => {
        localStorage.removeItem(btn.dataset.id);
        renderSavedDesigns();
        showToast('Removed saved project.');
      });
    });
  }

  // -------------------------------------------------------------
  // AI Generation History
  // -------------------------------------------------------------
  function recordHistoryLog(entry) {
    try {
      const history = JSON.parse(localStorage.getItem('fluxwebp_poster_history') || '[]');
      history.unshift(entry);
      if (history.length > 30) history.pop();
      localStorage.setItem('fluxwebp_poster_history', JSON.stringify(history));
    } catch (_) {}
  }

  function renderHistoryList() {
    if (!dom.generationHistoryList) return;
    try {
      const history = JSON.parse(localStorage.getItem('fluxwebp_poster_history') || '[]');
      if (history.length === 0) {
        dom.generationHistoryList.innerHTML = `<div style="font-size:0.8rem;color:var(--studio-text-muted);">No generation logs yet.</div>`;
        return;
      }

      dom.generationHistoryList.innerHTML = history
        .map(
          (h) => `
          <div class="preset-card" style="padding:10px;">
            <div style="font-weight:600;font-size:0.8rem;margin-bottom:2px;">${escapeHtml(String(h.prompt || '').slice(0, 64))}</div>
            <div style="display:flex;justify-content:space-between;font-size:0.7rem;color:var(--studio-text-muted);">
              <span>${escapeHtml(h.provider || 'AI')} (${h.width}×${h.height})</span>
              <span>${escapeHtml(String(h.elapsed || '0'))}s • ${escapeHtml(h.timestamp || '')}</span>
            </div>
          </div>
        `
        )
        .join('');
    } catch (_) {}
  }

  // -------------------------------------------------------------
  // Export Modal & Downloads
  // -------------------------------------------------------------
  function updateExportScaleLabels() {
    if (!dom.exportScaleSelect || !engine) return;
    const w = engine.doc.width || 1080;
    const h = engine.doc.height || 1350;
    const opts = dom.exportScaleSelect.options;
    if (opts[0]) opts[0].textContent = `1x Standard Screen (${w} × ${h} px)`;
    if (opts[1]) opts[1].textContent = `2x High-Density Retina (${w * 2} × ${h * 2} px)`;
    if (opts[2]) opts[2].textContent = `3x Ultra High-Res Print (${w * 3} × ${h * 3} px)`;
  }

  function bindExportModal() {
    dom.btnOpenExportModal?.addEventListener('click', () => {
      updateExportScaleLabels();
      openModalDialog(dom.exportModal);
    });

    dom.btnCloseExportModal?.addEventListener('click', () => {
      closeModalDialog(dom.exportModal);
    });

    dom.exportQualitySlider?.addEventListener('input', (e) => {
      if (dom.exportQualityVal) dom.exportQualityVal.textContent = e.target.value + '%';
    });

    dom.btnDownloadExport?.addEventListener('click', async () => {
      const format = dom.exportFormatSelect?.value || 'image/png';
      const scale = Number(dom.exportScaleSelect?.value || 1);
      const quality = Number(dom.exportQualitySlider?.value || 95) / 100;

      showToast('Preparing high-resolution export...');
      try {
        const blob = await engine.exportToBlob(format, quality, scale);
        if (!blob) {
          showToast('Failed to export poster.');
          return;
        }

        const ext = format === 'image/jpeg' ? 'jpg' : format === 'image/webp' ? 'webp' : 'png';
        const rawTitle = dom.projectTitleInput?.value.trim() || 'poster';
        const safeTitle = rawTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'poster';
        const filename = `${safeTitle}-${scale}x.${ext}`;

        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(link.href), 5000);

        closeModalDialog(dom.exportModal);
        showToast(`Exported ${filename} (${(blob.size / 1024).toFixed(1)} KB)`);
      } catch (err) {
        console.error('Export download failed:', err);
        showToast('Export error: ' + err.message);
      }
    });
  }

  // -------------------------------------------------------------
  // Ecosystem Handoff (Image Editor / Compressor)
  // -------------------------------------------------------------
  function bindHandoffActions() {
    dom.btnOpenInEditor?.addEventListener('click', async () => {
      showToast('Packaging project for Image Editor...');
      const blob = await engine.exportToBlob('image/png', 1.0, 1);
      if (!blob) {
        showToast('Could not package poster for editor.');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        try {
          sessionStorage.setItem('fluxwebp_imported_editor_image', reader.result);
          sessionStorage.setItem('fluxwebp_editor_title', dom.projectTitleInput?.value || 'Poster Design');
          window.location.href = '/editor/';
        } catch (err) {
          showToast('Poster exceeds browser transfer limit; try exporting PNG directly.');
        }
      };
      reader.readAsDataURL(blob);
    });

    dom.btnSendToCompressor?.addEventListener('click', async () => {
      const blob = await engine.exportToBlob('image/png', 1.0, 1);
      if (!blob) {
        showToast('Could not package poster for compressor.');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        try {
          sessionStorage.setItem('fluxwebp_compress_queue', JSON.stringify([{ name: 'poster.png', dataUrl: reader.result }]));
          window.location.href = '/image-compressor/';
        } catch (err) {
          showToast('Poster exceeds browser transfer limit.');
        }
      };
      reader.readAsDataURL(blob);
    });
  }

  // -------------------------------------------------------------
  // Zoom & Viewport Controls
  // -------------------------------------------------------------
  function bindZoomControls() {
    dom.btnZoomIn?.addEventListener('click', () => setZoom(engine.zoom + 0.1));
    dom.btnZoomOut?.addEventListener('click', () => setZoom(engine.zoom - 0.1));
    dom.btnZoomFit?.addEventListener('click', () => fitCanvasToViewport());
  }

  function setZoom(val) {
    if (!engine) return;
    engine.zoom = Math.max(0.15, Math.min(2.5, val));
    if (dom.canvasWrapper) {
      dom.canvasWrapper.style.transform = `scale(${engine.zoom})`;
    }
    if (dom.zoomReadout) {
      dom.zoomReadout.textContent = `${Math.round(engine.zoom * 100)}%`;
    }
  }

  function fitCanvasToViewport() {
    if (!dom.studioViewport || !engine) return;
    const vpW = Math.max(200, dom.studioViewport.clientWidth - 80);
    const vpH = Math.max(200, dom.studioViewport.clientHeight - 80);
    const scaleX = vpW / engine.doc.width;
    const scaleY = vpH / engine.doc.height;
    const fitScale = Math.max(0.15, Math.min(scaleX, scaleY, 0.9));
    setZoom(fitScale);
  }

  // -------------------------------------------------------------
  // AI Status Check
  // -------------------------------------------------------------
  function updateAiStatusPillLabel() {
    if (!dom.aiStatusText) return;
    const keys = loadAiKeys();
    const hasByok = Object.values(keys).some((v) => v && v.trim());
    const serverFast = serverAiStatus?.serverFastProviders || [];
    if (serverFast.length > 0) {
      dom.aiStatusText.textContent = `AI (${serverFast[0].toUpperCase()}) • Ready`;
    } else if (hasByok) {
      dom.aiStatusText.textContent = 'AI BYOK • Ready';
    } else {
      dom.aiStatusText.textContent = 'Free Cloud AI • Ready';
    }
  }

  async function checkAiStatus() {
    try {
      const resp = await fetch('/api/ai-status');
      if (resp.ok) {
        serverAiStatus = await resp.json();
      }
    } catch (_) {}
    updateAiStatusPillLabel();
  }

  // -------------------------------------------------------------
  // Utilities
  // -------------------------------------------------------------
  function showToast(msg) {
    if (!dom.toastContainer) return;
    const toast = document.createElement('div');
    toast.className = 'studio-toast';
    toast.textContent = msg;
    dom.toastContainer.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(12px) scale(0.95)';
      setTimeout(() => toast.remove(), 250);
    }, 3200);
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }

  function toHexColor(val, fallback = '#FFFFFF') {
    if (typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val)) return val;
    return fallback;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  window.FluxPosterStudio = {
    getEngine: () => engine,
    showToast
  };
})();
