/**
 * FluxWebP Pro — AI Poster Studio Core Design & Rendering Engine
 * Multi-Layer Document Model, Interactive Transform Gizmos, Typography Engine,
 * Safe Image Serialization, Multi-Provider AI Pipeline, and Export Pipeline.
 */

(function (global) {
  const CANVAS_PRESETS = {
    'ig-square': { name: 'Instagram Square (1:1)', width: 1080, height: 1080, category: 'social' },
    'ig-portrait': { name: 'Instagram Portrait (4:5)', width: 1080, height: 1350, category: 'social' },
    'ig-story': { name: 'Instagram / TikTok Story (9:16)', width: 1080, height: 1920, category: 'social' },
    'fb-post': { name: 'Facebook Post (1:1)', width: 1200, height: 1200, category: 'social' },
    'fb-cover': { name: 'Facebook Cover (2.63:1)', width: 1640, height: 624, category: 'social' },
    'yt-thumb': { name: 'YouTube Thumbnail (16:9)', width: 1280, height: 720, category: 'social' },
    'yt-banner': { name: 'YouTube Channel Banner', width: 2560, height: 1440, category: 'social' },
    'pin-pin': { name: 'Pinterest Pin (2:3)', width: 1000, height: 1500, category: 'social' },
    'li-post': { name: 'LinkedIn Post (1.91:1)', width: 1200, height: 627, category: 'social' },
    'ad-product': { name: 'Product Advertisement (4:5)', width: 1080, height: 1350, category: 'marketing' },
    'ad-promo': { name: 'Promotional Poster (2:3)', width: 1200, height: 1800, category: 'marketing' },
    'ad-event': { name: 'Event Poster (3:4)', width: 1200, height: 1600, category: 'marketing' },
    'print-a4': { name: 'A4 Print Poster (300 DPI)', width: 2480, height: 3508, dpi: 300, category: 'print' },
    'print-a3': { name: 'A3 Print Poster (300 DPI)', width: 3508, height: 4960, dpi: 300, category: 'print' },
    'print-letter': { name: 'US Letter Flyer (300 DPI)', width: 2550, height: 3300, dpi: 300, category: 'print' }
  };

  const AVAILABLE_FONTS = [
    { name: 'Inter', family: 'Inter', category: 'sans-serif' },
    { name: 'Montserrat', family: 'Montserrat', category: 'sans-serif' },
    { name: 'Space Grotesk', family: 'Space Grotesk', category: 'monospace' },
    { name: 'Bebas Neue', family: 'Bebas Neue', category: 'display' },
    { name: 'Playfair Display', family: 'Playfair Display', category: 'serif' },
    { name: 'Cinzel', family: 'Cinzel', category: 'serif' },
    { name: 'Oswald', family: 'Oswald', category: 'sans-serif' },
    { name: 'Poppins', family: 'Poppins', category: 'sans-serif' },
    { name: 'Roboto Slab', family: 'Roboto Slab', category: 'slab-serif' },
    { name: 'Pacifico', family: 'Pacifico', category: 'handwriting' }
  ];

  const STYLE_PALETTES = {
    'commercial-advertising': ['#0F172A', '#1E3A8A', '#38BDF8', '#F97316'],
    'luxury-branding': ['#09090B', '#1C1917', '#D4AF37', '#F5EBE1'],
    'industrial-machinery': ['#090D16', '#1E293B', '#F97316', '#94A3B8'],
    'cyber-tech': ['#020617', '#1E1B4B', '#06B6D4', '#A855F7'],
    'minimalist-scandinavian': ['#F5F2EB', '#E7E0D3', '#D6C7B2', '#292524'],
    'neon-bold': ['#18181B', '#3B0764', '#EC4899', '#22D3EE']
  };

  function isRenderableImage(el) {
    if (!el || typeof el !== 'object') return false;
    if (typeof HTMLImageElement !== 'undefined' && el instanceof HTMLImageElement) {
      return el.complete && el.naturalWidth > 0;
    }
    if (typeof HTMLCanvasElement !== 'undefined' && el instanceof HTMLCanvasElement) {
      return el.width > 0 && el.height > 0;
    }
    if (typeof ImageBitmap !== 'undefined' && el instanceof ImageBitmap) {
      return el.width > 0 && el.height > 0;
    }
    // Support headless mock images in unit tests
    return typeof el.width === 'number' && el.width > 0 && typeof el.tagName === 'string';
  }

  function cloneLayerSafe(layer) {
    if (!layer || typeof layer !== 'object') return layer;
    const { imageElement, ...serializable } = layer;
    const copy = JSON.parse(JSON.stringify(serializable));
    if (isRenderableImage(imageElement)) {
      copy.imageElement = imageElement;
    }
    return copy;
  }

  function cloneDocSafe(doc) {
    if (!doc || typeof doc !== 'object') return doc;
    const { layers = [], ...rest } = doc;
    const copy = JSON.parse(JSON.stringify(rest));
    copy.layers = layers.map(cloneLayerSafe);
    return copy;
  }

  function imageElementToDataUrl(el) {
    if (!el || typeof document === 'undefined') return null;
    try {
      if (typeof HTMLCanvasElement !== 'undefined' && el instanceof HTMLCanvasElement) {
        return el.toDataURL('image/png');
      }
      if (typeof HTMLImageElement !== 'undefined' && el instanceof HTMLImageElement) {
        if (el.src && el.src.startsWith('data:image/')) return el.src;
        const c = document.createElement('canvas');
        c.width = el.naturalWidth || el.width || 512;
        c.height = el.naturalHeight || el.height || 512;
        c.getContext('2d').drawImage(el, 0, 0);
        return c.toDataURL('image/png');
      }
    } catch (_) {
      return typeof el.src === 'string' ? el.src : null;
    }
    return null;
  }

  function drawImageCover(ctx, img, x, y, w, h) {
    const iw = img.naturalWidth || img.width || w;
    const ih = img.naturalHeight || img.height || h;
    if (!iw || !ih) {
      ctx.drawImage(img, x, y, w, h);
      return;
    }
    const imgRatio = iw / ih;
    const boxRatio = w / h;
    let sx = 0, sy = 0, sw = iw, sh = ih;
    if (imgRatio > boxRatio) {
      sw = ih * boxRatio;
      sx = (iw - sw) / 2;
    } else if (imgRatio < boxRatio) {
      sh = iw / boxRatio;
      sy = (ih - sh) / 2;
    }
    ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  }

  function extractErrorMessage(err, fallback = 'Unknown error') {
    if (!err) return fallback;
    if (typeof err === 'string') return err;
    return err.message || err.error?.message || err.msg || fallback;
  }

  let puterLoadPromise = null;
  function ensurePuterLoaded() {
    if (typeof window === 'undefined') return Promise.reject(new Error('Browser environment required'));
    if (window.puter && window.puter.ai) return Promise.resolve(window.puter);
    if (puterLoadPromise) return puterLoadPromise;

    puterLoadPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://js.puter.com/v2/';
      script.async = true;
      script.onload = () => {
        if (window.puter && window.puter.ai) resolve(window.puter);
        else reject(new Error('Puter AI SDK loaded without ai module'));
      };
      script.onerror = () => {
        puterLoadPromise = null;
        reject(new Error('Could not load Puter AI SDK (network or blocker issue)'));
      };
      document.head.appendChild(script);
    });
    return puterLoadPromise;
  }

  async function loadSafeImageFromUrl(urlOrDataUrl) {
    if (typeof urlOrDataUrl === 'string' && urlOrDataUrl.startsWith('data:')) {
      return await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve({ img, dataUrl: urlOrDataUrl });
        img.onerror = () => reject(new Error('Failed to decode generated image data'));
        img.src = urlOrDataUrl;
      });
    }

    // Try fetching as blob to avoid tainted canvas issues
    try {
      const resp = await fetch(urlOrDataUrl, { mode: 'cors' });
      if (resp.ok) {
        const blob = await resp.blob();
        const dataUrl = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(new Error('Failed reading image blob'));
          reader.readAsDataURL(blob);
        });
        return await new Promise((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve({ img, dataUrl });
          img.onerror = () => reject(new Error('Failed to decode fetched image'));
          img.src = dataUrl;
        });
      }
    } catch (_) {
      // Fallback to CORS image tag
    }

    return await new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const dataUrl = imageElementToDataUrl(img) || urlOrDataUrl;
        resolve({ img, dataUrl });
      };
      img.onerror = () => reject(new Error('Image failed to load from remote URL (CORS or network error)'));
      img.src = urlOrDataUrl;
    });
  }

  class PosterEngine {
    constructor(canvasElement) {
      this.canvas = canvasElement;
      this.ctx = canvasElement.getContext('2d');

      this.doc = {
        id: 'poster-' + Date.now(),
        title: 'Untitled Poster',
        width: 1080,
        height: 1350,
        dpi: 72,
        layers: [],
        brandKitId: null
      };

      this.selectedLayerId = null;
      this.zoom = 1.0;
      this.panX = 0;
      this.panY = 0;

      this.interaction = {
        isDragging: false,
        dragHandle: null,
        startX: 0,
        startY: 0,
        initialLayerSnapshot: null
      };

      this.history = [];
      this.historyIndex = -1;
      this.maxHistory = 25;

      this.listeners = {
        selectionChange: [],
        historyChange: [],
        render: []
      };

      this.initEvents();
    }

    on(event, cb) {
      if (this.listeners[event]) this.listeners[event].push(cb);
    }

    emit(event, data) {
      if (this.listeners[event]) {
        this.listeners[event].forEach((cb) => cb(data));
      }
    }

    setPreset(presetKey) {
      const preset = CANVAS_PRESETS[presetKey] || CANVAS_PRESETS['ig-portrait'];
      this.resizeCanvas(preset.width, preset.height, preset.dpi || 72);
      this.pushHistory(`Apply Canvas Preset (${preset.name})`);
    }

    resizeCanvas(w, h, dpi = 72) {
      const oldW = this.doc.width || w;
      const oldH = this.doc.height || h;
      this.doc.width = w;
      this.doc.height = h;
      this.doc.dpi = dpi;
      this.canvas.width = w;
      this.canvas.height = h;

      // Keep centered layers nicely proportioned when resizing presets
      if (oldW > 0 && oldH > 0 && (oldW !== w || oldH !== h)) {
        const sx = w / oldW;
        const sy = h / oldH;
        const uniform = Math.min(sx, sy);
        this.doc.layers.forEach((l) => {
          if (l.type === 'background') return;
          if (typeof l.x === 'number') l.x = Math.round(l.x * sx);
          if (typeof l.y === 'number') l.y = Math.round(l.y * sy);
          if (typeof l.width === 'number') l.width = Math.round(l.width * (l.type === 'text' ? sx : uniform));
          if (typeof l.height === 'number') l.height = Math.round(l.height * uniform);
          if (typeof l.fontSize === 'number') l.fontSize = Math.max(12, Math.round(l.fontSize * uniform));
        });
      }

      this.render();
      this.emit('render', this.doc);
    }

    loadTemplate(template) {
      if (!template) return;
      this.doc.title = template.name;
      this.doc.name = template.name;
      this.doc.width = template.dimensions?.width || 1080;
      this.doc.height = template.dimensions?.height || 1350;
      this.doc.dpi = template.dimensions?.dpi || 72;
      this.canvas.width = this.doc.width;
      this.canvas.height = this.doc.height;

      this.doc.layers = (template.layers || []).map(cloneLayerSafe);

      this.selectedLayerId = this.doc.layers.find((l) => l.type !== 'background')?.id || this.doc.layers[0]?.id || null;
      this.history = [];
      this.historyIndex = -1;
      this.pushHistory(`Load Template: ${template.name}`);
      this.render();
      this.emit('selectionChange', this.getSelectedLayer());
    }

    async loadSavedDoc(rawDoc) {
      if (!rawDoc || !Array.isArray(rawDoc.layers)) return;
      this.doc = cloneDocSafe(rawDoc);
      this.canvas.width = this.doc.width || 1080;
      this.canvas.height = this.doc.height || 1350;
      this.selectedLayerId = this.doc.layers.find((l) => l.type !== 'background')?.id || this.doc.layers[0]?.id || null;
      await this.rehydrateDocImages();
      this.history = [];
      this.historyIndex = -1;
      this.pushHistory('Open Saved Poster');
      this.render();
      this.emit('selectionChange', this.getSelectedLayer());
    }

    async rehydrateDocImages() {
      const tasks = this.doc.layers.map(async (layer) => {
        if (!isRenderableImage(layer.imageElement) && layer.imageSrc && typeof Image !== 'undefined') {
          try {
            const { img } = await loadSafeImageFromUrl(layer.imageSrc);
            layer.imageElement = img;
          } catch (err) {
            console.warn('Could not rehydrate layer image:', layer.name, err.message);
            delete layer.imageElement;
          }
        } else if (layer.imageElement && !isRenderableImage(layer.imageElement)) {
          delete layer.imageElement;
        }
      });
      await Promise.all(tasks);
    }

    getLayers() {
      return this.doc.layers;
    }

    getSelectedLayer() {
      return this.doc.layers.find((l) => l.id === this.selectedLayerId) || null;
    }

    selectLayer(id) {
      this.selectedLayerId = id;
      this.render();
      this.emit('selectionChange', this.getSelectedLayer());
    }

    addLayer(layer) {
      layer.id = layer.id || 'layer-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
      layer.visible = layer.visible !== false;
      layer.locked = !!layer.locked;
      layer.opacity = typeof layer.opacity === 'number' ? layer.opacity : 1.0;
      layer.rotation = layer.rotation || 0;

      if (isRenderableImage(layer.imageElement) && !layer.imageSrc) {
        layer.imageSrc = imageElementToDataUrl(layer.imageElement);
      }

      this.doc.layers.push(layer);
      this.selectedLayerId = layer.id;
      this.pushHistory(`Add Layer (${layer.name || layer.type})`);
      this.render();
      this.emit('selectionChange', layer);
      return layer;
    }

    updateLayer(id, updates, recordHistory = false) {
      const layer = this.doc.layers.find((l) => l.id === id);
      if (!layer) return;
      Object.assign(layer, updates);
      if (recordHistory) this.pushHistory(`Update ${layer.name || layer.type}`);
      this.render();
      this.emit('selectionChange', layer);
    }

    deleteLayer(id) {
      const idx = this.doc.layers.findIndex((l) => l.id === id);
      if (idx === -1) return;
      const removed = this.doc.layers.splice(idx, 1)[0];
      if (this.selectedLayerId === id) {
        this.selectedLayerId = this.doc.layers[Math.max(0, idx - 1)]?.id || null;
      }
      this.pushHistory(`Delete Layer (${removed.name || removed.type})`);
      this.render();
      this.emit('selectionChange', this.getSelectedLayer());
    }

    duplicateLayer(id) {
      const layer = this.doc.layers.find((l) => l.id === id);
      if (!layer || layer.type === 'background') return;
      const clone = cloneLayerSafe(layer);
      clone.id = 'layer-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
      clone.name = (layer.name || 'Layer') + ' (Copy)';
      clone.x = (clone.x || 0) + 30;
      clone.y = (clone.y || 0) + 30;

      const idx = this.doc.layers.findIndex((l) => l.id === id);
      this.doc.layers.splice(idx + 1, 0, clone);
      this.selectedLayerId = clone.id;
      this.pushHistory(`Duplicate Layer (${clone.name})`);
      this.render();
      this.emit('selectionChange', clone);
    }

    reorderLayer(id, newIndex) {
      const curIndex = this.doc.layers.findIndex((l) => l.id === id);
      if (curIndex === -1 || newIndex < 0 || newIndex >= this.doc.layers.length) return;
      const [layer] = this.doc.layers.splice(curIndex, 1);
      this.doc.layers.splice(newIndex, 0, layer);
      this.pushHistory(`Reorder Layer (${layer.name})`);
      this.render();
      this.emit('selectionChange', this.getSelectedLayer());
    }

    moveLayerStep(id, delta) {
      const idx = this.doc.layers.findIndex((l) => l.id === id);
      if (idx === -1) return;
      // Keep background at bottom (index 0)
      const minIdx = this.doc.layers[0]?.type === 'background' ? 1 : 0;
      const nextIdx = Math.max(minIdx, Math.min(this.doc.layers.length - 1, idx + delta));
      if (nextIdx !== idx) this.reorderLayer(id, nextIdx);
    }

    pushHistory(actionName = 'Edit Poster') {
      this.history = this.history.slice(0, this.historyIndex + 1);

      const snapshot = {
        name: actionName,
        doc: cloneDocSafe(this.doc),
        selectedLayerId: this.selectedLayerId
      };

      this.history.push(snapshot);
      if (this.history.length > this.maxHistory) {
        this.history.shift();
      }
      this.historyIndex = this.history.length - 1;
      this.emit('historyChange', { canUndo: this.historyIndex > 0, canRedo: false });
    }

    undo() {
      if (this.historyIndex <= 0) return;
      this.historyIndex--;
      const snapshot = this.history[this.historyIndex];
      this.doc = cloneDocSafe(snapshot.doc);
      this.selectedLayerId = snapshot.selectedLayerId;
      this.render();
      this.emit('historyChange', {
        canUndo: this.historyIndex > 0,
        canRedo: this.historyIndex < this.history.length - 1
      });
      this.emit('selectionChange', this.getSelectedLayer());
    }

    redo() {
      if (this.historyIndex >= this.history.length - 1) return;
      this.historyIndex++;
      const snapshot = this.history[this.historyIndex];
      this.doc = cloneDocSafe(snapshot.doc);
      this.selectedLayerId = snapshot.selectedLayerId;
      this.render();
      this.emit('historyChange', {
        canUndo: this.historyIndex > 0,
        canRedo: this.historyIndex < this.history.length - 1
      });
      this.emit('selectionChange', this.getSelectedLayer());
    }

    // -------------------------------------------------------------
    // Rendering Pipeline
    // -------------------------------------------------------------
    render() {
      const { width, height } = this.doc;
      if (this.canvas.width !== width || this.canvas.height !== height) {
        this.canvas.width = width;
        this.canvas.height = height;
      }

      this.ctx.save();
      this.ctx.clearRect(0, 0, width, height);

      this.doc.layers.forEach((layer) => {
        if (!layer.visible) return;
        this.renderLayer(layer);
      });

      const activeLayer = this.getSelectedLayer();
      if (activeLayer && activeLayer.visible && !activeLayer.locked && activeLayer.type !== 'background') {
        this.renderTransformGizmo(activeLayer);
      }

      this.ctx.restore();
      this.emit('render', this.doc);
    }

    renderLayer(layer) {
      this.ctx.save();
      this.ctx.globalAlpha = typeof layer.opacity === 'number' ? layer.opacity : 1.0;

      switch (layer.type) {
        case 'background':
          this.renderBackgroundLayer(layer);
          break;
        case 'product':
          this.renderProductLayer(layer);
          break;
        case 'image':
          this.renderImageLayer(layer);
          break;
        case 'text':
          this.renderTextLayer(layer);
          break;
        case 'badge':
          this.renderBadgeLayer(layer);
          break;
        case 'shape':
          this.renderShapeLayer(layer);
          break;
      }

      this.ctx.restore();
    }

    applyRotationTransform(layer, bounds) {
      if (!layer.rotation) return;
      const cx = bounds.x + bounds.w / 2;
      const cy = bounds.y + bounds.h / 2;
      this.ctx.translate(cx, cy);
      this.ctx.rotate((layer.rotation * Math.PI) / 180);
      this.ctx.translate(-cx, -cy);
    }

    renderBackgroundLayer(layer) {
      const { width, height } = this.doc;

      if (isRenderableImage(layer.imageElement)) {
        drawImageCover(this.ctx, layer.imageElement, 0, 0, width, height);
      } else if (layer.bgType === 'gradient') {
        const start = layer.gradientStart || (Array.isArray(layer.gradientColors) ? layer.gradientColors[0] : null) || '#0F172A';
        const end = layer.gradientEnd || (Array.isArray(layer.gradientColors) ? layer.gradientColors[1] : null) || '#1E293B';
        const deg = typeof layer.angle === 'number' ? layer.angle : (typeof layer.gradientAngle === 'number' ? layer.gradientAngle : 135);
        const angle = deg * (Math.PI / 180);

        const x1 = width / 2 - (Math.cos(angle) * width) / 2;
        const y1 = height / 2 - (Math.sin(angle) * height) / 2;
        const x2 = width / 2 + (Math.cos(angle) * width) / 2;
        const y2 = height / 2 + (Math.sin(angle) * height) / 2;

        const grad = this.ctx.createLinearGradient(x1, y1, x2, y2);
        grad.addColorStop(0, start);
        grad.addColorStop(1, end);
        this.ctx.fillStyle = grad;
        this.ctx.fillRect(0, 0, width, height);
      } else {
        this.ctx.fillStyle = layer.color || '#0F172A';
        this.ctx.fillRect(0, 0, width, height);
      }
    }

    renderProductLayer(layer) {
      const x = layer.x || 0;
      const y = layer.y || 0;
      const w = layer.width || 400;
      const h = layer.height || 400;

      this.ctx.save();
      this.applyRotationTransform(layer, { x, y, w, h });

      if (isRenderableImage(layer.imageElement)) {
        if (layer.dropShadow !== false) {
          this.ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
          this.ctx.shadowBlur = 32;
          this.ctx.shadowOffsetY = 16;
        }
        this.ctx.drawImage(layer.imageElement, x, y, w, h);
      } else {
        this.ctx.save();
        this.ctx.strokeStyle = 'rgba(56, 189, 248, 0.6)';
        this.ctx.lineWidth = 3;
        this.ctx.setLineDash([12, 8]);
        this.ctx.fillStyle = 'rgba(56, 189, 248, 0.05)';
        this.ctx.beginPath();
        this.ctx.roundRect(x, y, w, h, 16);
        this.ctx.fill();
        this.ctx.stroke();

        this.ctx.fillStyle = '#38BDF8';
        this.ctx.font = '600 20px "Space Grotesk", sans-serif';
        this.ctx.textAlign = 'center';
        this.ctx.textBaseline = 'middle';
        this.ctx.fillText(layer.placeholderText || 'Drop Product Image Here (AI Cutout)', x + w / 2, y + h / 2);
        this.ctx.restore();
      }

      this.ctx.restore();
    }

    renderImageLayer(layer) {
      if (!isRenderableImage(layer.imageElement)) return;
      const x = layer.x || 0;
      const y = layer.y || 0;
      const w = layer.width || 200;
      const h = layer.height || 200;

      this.ctx.save();
      this.applyRotationTransform(layer, { x, y, w, h });
      this.ctx.drawImage(layer.imageElement, x, y, w, h);
      this.ctx.restore();
    }

    layoutTextLines(layer) {
      const fontSize = layer.fontSize || 32;
      const fontFamily = layer.fontFamily || 'Inter';
      const fontWeight = layer.fontWeight || '400';
      let text = String(layer.text || '');
      if (layer.textTransform === 'uppercase') text = text.toUpperCase();

      this.ctx.save();
      this.ctx.font = `${fontWeight} ${fontSize}px "${fontFamily}", sans-serif`;
      if (layer.letterSpacing && this.ctx.letterSpacing !== undefined) {
        this.ctx.letterSpacing = `${layer.letterSpacing}px`;
      }

      const maxWidth = layer.width || Math.max(200, this.doc.width - 80);
      const lineHeight = fontSize * (layer.lineHeight || 1.25);
      const paragraphs = text.split('\n');
      const lines = [];
      let maxLineW = 0;

      paragraphs.forEach((para) => {
        const words = para.split(' ');
        let currentLine = '';
        for (let i = 0; i < words.length; i++) {
          const testLine = currentLine ? `${currentLine} ${words[i]}` : words[i];
          const testWidth = this.ctx.measureText(testLine).width;
          if (testWidth > maxWidth && i > 0) {
            lines.push(currentLine);
            maxLineW = Math.max(maxLineW, this.ctx.measureText(currentLine).width);
            currentLine = words[i];
          } else {
            currentLine = testLine;
          }
        }
        if (currentLine || lines.length === 0) {
          lines.push(currentLine);
          maxLineW = Math.max(maxLineW, this.ctx.measureText(currentLine).width);
        }
      });

      this.ctx.restore();
      const bw = Math.max(40, maxLineW + (layer.letterSpacing ? 4 : 0));
      const bh = Math.max(fontSize, lines.length * lineHeight);
      const align = layer.align || 'center';
      let bx = layer.x || 0;
      if (align === 'center') bx -= bw / 2;
      else if (align === 'right') bx -= bw;

      return {
        lines,
        lineHeight,
        bounds: { x: bx, y: layer.y || 0, w: bw, h: bh }
      };
    }

    renderTextLayer(layer) {
      const fontSize = layer.fontSize || 32;
      const fontFamily = layer.fontFamily || 'Inter';
      const fontWeight = layer.fontWeight || '400';
      const color = layer.color || '#FFFFFF';
      const align = layer.align || 'center';
      const { lines, lineHeight, bounds } = this.layoutTextLines(layer);

      this.ctx.save();
      this.applyRotationTransform(layer, bounds);

      this.ctx.font = `${fontWeight} ${fontSize}px "${fontFamily}", sans-serif`;
      this.ctx.textAlign = align;
      this.ctx.textBaseline = 'top';

      if (layer.shadowColor) {
        this.ctx.shadowColor = layer.shadowColor;
        this.ctx.shadowBlur = layer.shadowBlur || 12;
        this.ctx.shadowOffsetX = layer.shadowX || 0;
        this.ctx.shadowOffsetY = layer.shadowY || 6;
      }

      if (layer.letterSpacing && this.ctx.letterSpacing !== undefined) {
        this.ctx.letterSpacing = `${layer.letterSpacing}px`;
      }

      this.ctx.fillStyle = color;
      let currentY = layer.y || 0;
      lines.forEach((line) => {
        this.ctx.fillText(line, layer.x || 0, currentY);
        currentY += lineHeight;
      });

      this.ctx.restore();
    }

    renderBadgeLayer(layer) {
      const text = layer.text || 'BADGE';
      const fontSize = layer.fontSize || 18;
      const fontFamily = layer.fontFamily || 'Montserrat';
      const fontWeight = layer.fontWeight || '700';
      const color = layer.color || '#FFFFFF';
      const bgColor = layer.bgColor || '#2563EB';
      const paddingX = layer.paddingX || 24;
      const paddingY = layer.paddingY || 8;
      const radius = typeof layer.borderRadius === 'number' ? layer.borderRadius : 16;

      this.ctx.save();
      this.ctx.font = `${fontWeight} ${fontSize}px "${fontFamily}", sans-serif`;
      const metrics = this.ctx.measureText(text);
      const totalW = metrics.width + paddingX * 2;
      const totalH = fontSize + paddingY * 2;

      let rx = (layer.x || 0) - totalW / 2;
      const ry = layer.y || 0;
      if (layer.align === 'left') rx = layer.x || 0;
      if (layer.align === 'right') rx = (layer.x || 0) - totalW;

      this.applyRotationTransform(layer, { x: rx, y: ry, w: totalW, h: totalH });

      this.ctx.fillStyle = bgColor;
      this.ctx.beginPath();
      this.ctx.roundRect(rx, ry, totalW, totalH, radius);
      this.ctx.fill();

      this.ctx.fillStyle = color;
      this.ctx.textAlign = 'center';
      this.ctx.textBaseline = 'middle';
      this.ctx.fillText(text, rx + totalW / 2, ry + totalH / 2);
      this.ctx.restore();
    }

    renderShapeLayer(layer) {
      const x = layer.x || 0;
      const y = layer.y || 0;
      const w = layer.width || 200;
      const h = layer.height || 200;

      this.ctx.save();
      this.applyRotationTransform(layer, { x, y, w, h });
      this.ctx.fillStyle = layer.fillColor || 'transparent';
      this.ctx.strokeStyle = layer.strokeColor || '#FFFFFF';
      this.ctx.lineWidth = layer.strokeWidth || 0;

      if (layer.shapeType === 'circle') {
        this.ctx.beginPath();
        this.ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
        if (layer.fillColor) this.ctx.fill();
        if (layer.strokeWidth) this.ctx.stroke();
      } else {
        this.ctx.beginPath();
        this.ctx.roundRect(x, y, w, h, layer.borderRadius || 0);
        if (layer.fillColor) this.ctx.fill();
        if (layer.strokeWidth) this.ctx.stroke();
      }
      this.ctx.restore();
    }

    // -------------------------------------------------------------
    // Transform Gizmo & Bounding Box
    // -------------------------------------------------------------
    getLayerBounds(layer) {
      if (layer.type === 'product' || layer.type === 'image' || layer.type === 'shape') {
        return { x: layer.x || 0, y: layer.y || 0, w: layer.width || 200, h: layer.height || 200 };
      }

      if (layer.type === 'text') {
        return this.layoutTextLines(layer).bounds;
      }

      if (layer.type === 'badge') {
        this.ctx.save();
        this.ctx.font = `${layer.fontWeight || '700'} ${layer.fontSize || 18}px "${layer.fontFamily || 'Montserrat'}", sans-serif`;
        const metrics = this.ctx.measureText(layer.text || 'BADGE');
        const totalW = metrics.width + (layer.paddingX || 24) * 2;
        const totalH = (layer.fontSize || 18) + (layer.paddingY || 8) * 2;
        this.ctx.restore();

        let x = (layer.x || 0) - totalW / 2;
        if (layer.align === 'left') x = layer.x || 0;
        if (layer.align === 'right') x = (layer.x || 0) - totalW;
        return { x, y: layer.y || 0, w: totalW, h: totalH };
      }

      return { x: 0, y: 0, w: 0, h: 0 };
    }

    renderTransformGizmo(layer) {
      const bounds = this.getLayerBounds(layer);
      const { x, y, w, h } = bounds;

      this.ctx.save();
      this.applyRotationTransform(layer, bounds);

      this.ctx.strokeStyle = '#2563EB';
      this.ctx.lineWidth = 2;
      this.ctx.strokeRect(x - 2, y - 2, w + 4, h + 4);

      const handleSize = 12;
      const half = handleSize / 2;
      const handles = [
        { key: 'tl', x: x - half, y: y - half },
        { key: 'tr', x: x + w - half, y: y - half },
        { key: 'bl', x: x - half, y: y + h - half },
        { key: 'br', x: x + w - half, y: y + h - half }
      ];

      this.ctx.fillStyle = '#FFFFFF';
      handles.forEach((hnd) => {
        this.ctx.fillRect(hnd.x, hnd.y, handleSize, handleSize);
        this.ctx.strokeRect(hnd.x, hnd.y, handleSize, handleSize);
      });

      const rotY = y - 30;
      this.ctx.beginPath();
      this.ctx.moveTo(x + w / 2, y);
      this.ctx.lineTo(x + w / 2, rotY);
      this.ctx.stroke();

      this.ctx.beginPath();
      this.ctx.arc(x + w / 2, rotY, 7, 0, Math.PI * 2);
      this.ctx.fill();
      this.ctx.stroke();

      this.ctx.restore();
    }

    // -------------------------------------------------------------
    // Interactive Mouse / Touch / Pointer Handling
    // -------------------------------------------------------------
    initEvents() {
      const c = this.canvas;
      if (!c || !c.addEventListener) return;

      c.addEventListener('pointerdown', (e) => this.onPointerDown(e));
      if (typeof window !== 'undefined') {
        window.addEventListener('pointermove', (e) => this.onPointerMove(e));
        window.addEventListener('pointerup', (e) => this.onPointerUp(e));
        window.addEventListener('pointercancel', (e) => this.onPointerUp(e));
      }
    }

    toCanvasCoords(e) {
      const rect = this.canvas.getBoundingClientRect();
      const scaleX = rect.width ? this.doc.width / rect.width : 1;
      const scaleY = rect.height ? this.doc.height / rect.height : 1;
      return {
        x: (e.clientX - rect.left) * scaleX,
        y: (e.clientY - rect.top) * scaleY
      };
    }

    toLayerLocalCoords(pos, layer, bounds) {
      if (!layer.rotation) return pos;
      const cx = bounds.x + bounds.w / 2;
      const cy = bounds.y + bounds.h / 2;
      const rad = (-layer.rotation * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const dx = pos.x - cx;
      const dy = pos.y - cy;
      return {
        x: cx + dx * cos - dy * sin,
        y: cy + dx * sin + dy * cos
      };
    }

    onPointerDown(e) {
      const pos = this.toCanvasCoords(e);
      const activeLayer = this.getSelectedLayer();

      if (activeLayer && activeLayer.visible && !activeLayer.locked && activeLayer.type !== 'background') {
        const bounds = this.getLayerBounds(activeLayer);
        const localPos = this.toLayerLocalCoords(pos, activeLayer, bounds);

        const rotX = bounds.x + bounds.w / 2;
        const rotY = bounds.y - 30;
        if (Math.hypot(localPos.x - rotX, localPos.y - rotY) <= 18) {
          this.interaction = {
            isDragging: true,
            dragHandle: 'rot',
            startX: pos.x,
            startY: pos.y,
            initialLayerSnapshot: cloneLayerSafe(activeLayer),
            initialBounds: bounds
          };
          return;
        }

        const handles = [
          { key: 'tl', x: bounds.x, y: bounds.y },
          { key: 'tr', x: bounds.x + bounds.w, y: bounds.y },
          { key: 'bl', x: bounds.x, y: bounds.y + bounds.h },
          { key: 'br', x: bounds.x + bounds.w, y: bounds.y + bounds.h }
        ];

        for (const hnd of handles) {
          if (Math.hypot(localPos.x - hnd.x, localPos.y - hnd.y) <= 18) {
            this.interaction = {
              isDragging: true,
              dragHandle: hnd.key,
              startX: pos.x,
              startY: pos.y,
              initialLayerSnapshot: cloneLayerSafe(activeLayer),
              initialBounds: bounds
            };
            return;
          }
        }
      }

      let hitLayer = null;
      for (let i = this.doc.layers.length - 1; i >= 0; i--) {
        const layer = this.doc.layers[i];
        if (!layer.visible || layer.locked || layer.type === 'background') continue;

        const bounds = this.getLayerBounds(layer);
        const localPos = this.toLayerLocalCoords(pos, layer, bounds);
        if (
          localPos.x >= bounds.x - 6 &&
          localPos.x <= bounds.x + bounds.w + 6 &&
          localPos.y >= bounds.y - 6 &&
          localPos.y <= bounds.y + bounds.h + 6
        ) {
          hitLayer = layer;
          break;
        }
      }

      if (hitLayer) {
        this.selectLayer(hitLayer.id);
        this.interaction = {
          isDragging: true,
          dragHandle: 'move',
          startX: pos.x,
          startY: pos.y,
          initialLayerSnapshot: cloneLayerSafe(hitLayer),
          initialBounds: this.getLayerBounds(hitLayer)
        };
      } else {
        const bgLayer = this.doc.layers.find((l) => l.type === 'background');
        if (bgLayer) this.selectLayer(bgLayer.id);
      }
    }

    onPointerMove(e) {
      if (!this.interaction.isDragging) return;
      const pos = this.toCanvasCoords(e);
      const activeLayer = this.getSelectedLayer();
      const init = this.interaction.initialLayerSnapshot;
      if (!activeLayer || !init) return;

      const dx = pos.x - this.interaction.startX;
      const dy = pos.y - this.interaction.startY;
      const handle = this.interaction.dragHandle;

      if (handle === 'move') {
        activeLayer.x = Math.round((init.x || 0) + dx);
        activeLayer.y = Math.round((init.y || 0) + dy);
      } else if (handle === 'rot') {
        const bounds = this.interaction.initialBounds || this.getLayerBounds(activeLayer);
        const cx = bounds.x + bounds.w / 2;
        const cy = bounds.y + bounds.h / 2;
        const rad = Math.atan2(pos.y - cy, pos.x - cx);
        activeLayer.rotation = Math.round((rad * 180) / Math.PI + 90);
      } else if (['tl', 'tr', 'bl', 'br'].includes(handle)) {
        if (init.width && init.height && (activeLayer.type === 'product' || activeLayer.type === 'image' || activeLayer.type === 'shape')) {
          const minSize = 40;
          const keepAspect = activeLayer.type !== 'shape' && !e.shiftKey;
          const aspect = init.width / init.height;

          let nextW = init.width;
          let nextH = init.height;
          let nextX = init.x || 0;
          let nextY = init.y || 0;

          if (handle.includes('r')) {
            nextW = Math.max(minSize, Math.round(init.width + dx));
          } else if (handle.includes('l')) {
            nextW = Math.max(minSize, Math.round(init.width - dx));
            nextX = Math.round((init.x || 0) + (init.width - nextW));
          }

          if (keepAspect) {
            nextH = Math.max(minSize, Math.round(nextW / aspect));
            if (handle.includes('t')) {
              nextY = Math.round((init.y || 0) + (init.height - nextH));
            }
          } else {
            if (handle.includes('b')) {
              nextH = Math.max(minSize, Math.round(init.height + dy));
            } else if (handle.includes('t')) {
              nextH = Math.max(minSize, Math.round(init.height - dy));
              nextY = Math.round((init.y || 0) + (init.height - nextH));
            }
          }

          activeLayer.x = nextX;
          activeLayer.y = nextY;
          activeLayer.width = nextW;
          activeLayer.height = nextH;
        } else if (init.fontSize) {
          const signY = handle.includes('t') ? -1 : 1;
          const delta = dy * signY * 0.45;
          activeLayer.fontSize = Math.max(12, Math.min(240, Math.round(init.fontSize + delta)));
        }
      }

      this.render();
    }

    onPointerUp() {
      if (this.interaction.isDragging) {
        const init = this.interaction.initialLayerSnapshot;
        const activeLayer = this.getSelectedLayer();
        const changed =
          init &&
          activeLayer &&
          (init.x !== activeLayer.x ||
            init.y !== activeLayer.y ||
            init.width !== activeLayer.width ||
            init.height !== activeLayer.height ||
            init.fontSize !== activeLayer.fontSize ||
            init.rotation !== activeLayer.rotation);

        this.interaction.isDragging = false;
        this.interaction.dragHandle = null;
        this.interaction.initialLayerSnapshot = null;
        this.interaction.initialBounds = null;

        if (changed) {
          this.pushHistory('Transform Layer');
          this.emit('selectionChange', activeLayer);
        }
      }
    }

    // -------------------------------------------------------------
    // Product Upload & AI Background Removal Integration
    // -------------------------------------------------------------
    async loadProductImage(fileOrBlob, optionsOrAutoRemove = true) {
      const opts =
        typeof optionsOrAutoRemove === 'object' && optionsOrAutoRemove !== null
          ? optionsOrAutoRemove
          : { autoRemoveBg: optionsOrAutoRemove !== false };

      const autoRemoveBg = opts.autoRemoveBg !== false;
      const bgEngine = opts.bgEngine || 'fast';
      const onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : null;

      const activeLayer = this.getSelectedLayer();
      let targetLayer = activeLayer?.type === 'product' ? activeLayer : this.doc.layers.find((l) => l.type === 'product');

      if (!targetLayer) {
        const defaultW = Math.round(this.doc.width * 0.72);
        const defaultH = Math.round(this.doc.height * 0.45);
        targetLayer = this.addLayer({
          type: 'product',
          name: 'Product Subject Layer',
          x: Math.round((this.doc.width - defaultW) / 2),
          y: Math.round((this.doc.height - defaultH) / 2),
          width: defaultW,
          height: defaultH,
          dropShadow: true,
          visible: true,
          locked: false
        });
      }

      const img = new Image();
      const url = URL.createObjectURL(fileOrBlob);

      try {
        await new Promise((resolve, reject) => {
          img.onload = resolve;
          img.onerror = () => reject(new Error('Could not decode uploaded image file'));
          img.src = url;
        });
      } finally {
        URL.revokeObjectURL(url);
      }

      let finalCanvas = document.createElement('canvas');
      finalCanvas.width = img.naturalWidth || img.width;
      finalCanvas.height = img.naturalHeight || img.height;
      finalCanvas.getContext('2d').drawImage(img, 0, 0);

      if (autoRemoveBg && global.FluxBgRemover) {
        try {
          const cutoutResult = await global.FluxBgRemover.removeBackground(finalCanvas, {
            engine: bgEngine,
            onProgress
          });
          if (cutoutResult?.resultCanvas) {
            finalCanvas = cutoutResult.resultCanvas;
          }
        } catch (e) {
          console.warn('AI Cutout failed or fell back:', e);
        }
      }

      targetLayer.imageElement = finalCanvas;
      targetLayer.imageSrc = finalCanvas.toDataURL('image/png');
      targetLayer.placeholderText = null;

      // Fit proportionally within target frame & keep centered on its anchor
      const boxW = targetLayer.width || Math.round(this.doc.width * 0.72);
      const boxH = targetLayer.height || Math.round(this.doc.height * 0.48);
      const centerX = (targetLayer.x || 0) + boxW / 2;
      const centerY = (targetLayer.y || 0) + boxH / 2;

      const aspect = finalCanvas.width / Math.max(1, finalCanvas.height);
      let fitW = boxW;
      let fitH = Math.round(fitW / aspect);
      if (fitH > boxH) {
        fitH = boxH;
        fitW = Math.round(fitH * aspect);
      }
      targetLayer.width = Math.max(80, fitW);
      targetLayer.height = Math.max(80, fitH);
      targetLayer.x = Math.round(centerX - targetLayer.width / 2);
      targetLayer.y = Math.round(centerY - targetLayer.height / 2);

      this.selectedLayerId = targetLayer.id;
      this.pushHistory('Upload Product Subject Image');
      this.render();
      this.emit('selectionChange', targetLayer);
      return targetLayer;
    }

    // -------------------------------------------------------------
    // AI Artwork, Copywriting & Studio Scene Pipeline
    // -------------------------------------------------------------
    generateStudioBackdrop(prompt, style = 'commercial-advertising') {
      const w = this.doc.width || 1080;
      const h = this.doc.height || 1350;
      const palette = STYLE_PALETTES[style] || STYLE_PALETTES['commercial-advertising'];
      const [c0, c1, cAccent, cGlow] = palette;

      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');

      // 1. Deep rich ambient gradient
      const baseGrad = ctx.createLinearGradient(0, 0, w * 0.35, h);
      baseGrad.addColorStop(0, c0);
      baseGrad.addColorStop(0.55, c1);
      baseGrad.addColorStop(1, c0);
      ctx.fillStyle = baseGrad;
      ctx.fillRect(0, 0, w, h);

      // 2. Prompt-seeded subtle studio spotlights
      let seed = 0;
      for (let i = 0; i < (prompt || '').length; i++) {
        seed = (seed * 31 + prompt.charCodeAt(i)) >>> 0;
      }
      const offsetShift = ((seed % 100) / 100 - 0.5) * 0.25;

      const spot1 = ctx.createRadialGradient(
        w * (0.5 + offsetShift),
        h * 0.42,
        w * 0.04,
        w * (0.5 + offsetShift),
        h * 0.42,
        w * 0.72
      );
      spot1.addColorStop(0, cAccent + '55');
      spot1.addColorStop(0.45, cGlow + '22');
      spot1.addColorStop(1, 'transparent');
      ctx.fillStyle = spot1;
      ctx.fillRect(0, 0, w, h);

      const spot2 = ctx.createRadialGradient(
        w * (0.25 - offsetShift * 0.5),
        h * 0.78,
        10,
        w * (0.25 - offsetShift * 0.5),
        h * 0.78,
        w * 0.65
      );
      spot2.addColorStop(0, cGlow + '33');
      spot2.addColorStop(1, 'transparent');
      ctx.fillStyle = spot2;
      ctx.fillRect(0, 0, w, h);

      // 3. Studio cyclorama horizon / architectural stage floor
      const floorY = h * 0.68;
      const floorGrad = ctx.createLinearGradient(0, floorY, 0, h);
      floorGrad.addColorStop(0, 'rgba(255, 255, 255, 0.06)');
      floorGrad.addColorStop(0.08, 'rgba(0, 0, 0, 0.22)');
      floorGrad.addColorStop(1, 'rgba(0, 0, 0, 0.45)');
      ctx.fillStyle = floorGrad;
      ctx.fillRect(0, floorY, w, h - floorY);

      // Subtle horizon rim line
      ctx.strokeStyle = cAccent + '44';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, floorY);
      ctx.lineTo(w, floorY);
      ctx.stroke();

      // 4. Tech grid or luxury architectural halo accent
      if (style === 'cyber-tech' || style === 'industrial-machinery') {
        ctx.save();
        ctx.strokeStyle = cAccent + '1F';
        ctx.lineWidth = 1.5;
        const step = Math.round(w / 12);
        for (let gx = 0; gx <= w; gx += step) {
          ctx.beginPath();
          ctx.moveTo(gx, 0);
          ctx.lineTo(gx, h);
          ctx.stroke();
        }
        for (let gy = 0; gy <= h; gy += step) {
          ctx.beginPath();
          ctx.moveTo(0, gy);
          ctx.lineTo(w, gy);
          ctx.stroke();
        }
        ctx.restore();
      } else {
        ctx.save();
        ctx.strokeStyle = cGlow + '26';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(w / 2, h * 0.48, w * 0.34, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      return {
        canvas: c,
        dataUrl: c.toDataURL('image/png'),
        provider: 'Studio Scene Synthesizer',
        model: 'On-Device Lighting v2'
      };
    }

    async generateWithPuter(prompt, options = {}) {
      const puter = await ensurePuterLoaded();
      const aspect = this.doc.width > this.doc.height * 1.15
        ? '16:9'
        : this.doc.height > this.doc.width * 1.15
          ? '9:16'
          : '1:1';

      const imgEl = await puter.ai.txt2img(prompt, {
        model: options.puterModel || 'black-forest-labs/flux-schnell',
        aspect_ratio: aspect
      });

      const src = imgEl?.src || imgEl;
      if (!src) throw new Error('Puter AI did not return an image');
      const { img, dataUrl } = await loadSafeImageFromUrl(src);
      return {
        success: true,
        imageUrl: dataUrl,
        imageElement: img,
        provider: 'Puter Cloud AI',
        model: options.puterModel || 'flux-schnell'
      };
    }

    async generateWithAiHorde(prompt, options = {}) {
      const onProgress = options.onProgress;
      const signal = options.signal;
      const ratio = this.doc.width / Math.max(1, this.doc.height);
      const base = 512;
      const w = ratio >= 1 ? Math.min(768, Math.round((base * ratio) / 64) * 64) : base;
      const h = ratio < 1 ? Math.min(768, Math.round((base / ratio) / 64) * 64) : base;

      onProgress?.('Submitting job to AI Horde free GPU cluster...');
      const submitRes = await fetch('https://aihorde.net/api/v2/generate/async', {
        method: 'POST',
        signal,
        headers: {
          'Content-Type': 'application/json',
          apikey: '0000000000',
          'Client-Agent': 'FluxWebP:2.5:app-webp-converter.vercel.app'
        },
        body: JSON.stringify({
          prompt: `${prompt} ### blurry, watermark, low quality, text, deformed`,
          params: {
            width: w,
            height: h,
            steps: 20,
            n: 1
          },
          nsfw: false,
          r2: true
        })
      });

      if (!submitRes.ok) {
        const errData = await submitRes.json().catch(() => ({}));
        throw new Error(errData.message || `AI Horde returned ${submitRes.status}`);
      }

      const { id } = await submitRes.json();
      if (!id) throw new Error('AI Horde did not return a job ID');

      const deadline = Date.now() + 90000;
      while (Date.now() < deadline) {
        if (signal?.aborted) throw new Error('Generation cancelled');
        await new Promise((r) => setTimeout(r, 2500));

        const chkRes = await fetch(`https://aihorde.net/api/v2/generate/check/${id}`, { signal });
        const chk = await chkRes.json();
        if (chk.faulted) throw new Error('AI Horde worker faulted. Try again or pick another provider.');
        if (chk.done) break;

        onProgress?.(
          chk.processing
            ? `Rendering on AI Horde GPU (~${chk.wait_time || 10}s)...`
            : `AI Horde Queue #${chk.queue_position ?? '?'} (~${chk.wait_time || '?'}s)...`
        );
      }

      const finalRes = await fetch(`https://aihorde.net/api/v2/generate/status/${id}`, { signal });
      const finalData = await finalRes.json();
      const gen = finalData?.generations?.[0];
      if (!gen?.img) {
        throw new Error('AI Horde queue timed out. Try Puter Free AI or add a free Gemini API key in AI Settings.');
      }

      const { img, dataUrl } = await loadSafeImageFromUrl(gen.img);
      return {
        success: true,
        imageUrl: dataUrl,
        imageElement: img,
        provider: 'AI Horde Community',
        model: gen.model || 'Community Diffusion'
      };
    }

    async enhancePromptAndCopy(prompt, options = {}) {
      const payload = {
        prompt,
        category: options.category || 'product-advertising',
        style: options.style || 'commercial-advertising',
        mode: options.mode || 'enhance',
        width: this.doc.width,
        height: this.doc.height,
        provider: options.provider || 'auto'
      };

      // 1. Try serverless endpoint (uses Gemini / OpenAI / Pollinations if configured, or 18-category synthesizer)
      let apiResult = null;
      try {
        const resp = await fetch('/api/enhance-prompt', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(options.customApiKey ? { 'x-custom-api-key': options.customApiKey } : {}),
            ...(options.provider ? { 'x-provider': options.provider } : {})
          },
          body: JSON.stringify(payload)
        });
        if (resp.ok) {
          apiResult = await resp.json();
        }
      } catch (_) {}

      // 2. If user specifically picked Puter or no live LLM ran on server and Puter is already loaded/selected
      if ((!apiResult || !apiResult.aiPowered) && options.usePuterChat) {
        try {
          const puter = await ensurePuterLoaded();
          const sys = 'You are a commercial art director. Output strictly raw JSON with keys: enhancedPrompt, negativePrompt, suggestedHeadline, suggestedSubtitle, suggestedBadge, suggestedCta, suggestedFont, palette (bgStart, bgEnd, accent, badgeBg, badgeText, text).';
          const raw = await puter.ai.chat(
            [
              { role: 'system', content: sys },
              { role: 'user', content: `Poster subject: "${prompt}". Category: ${payload.category}. Style: ${payload.style}.` }
            ],
            { temperature: 0.7 }
          );
          const text = typeof raw === 'string' ? raw : raw?.message?.content?.[0]?.text || raw?.message?.content || '';
          const cleaned = text.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
          const parsed = JSON.parse(cleaned);
          if (parsed?.enhancedPrompt) {
            return { success: true, aiPowered: true, textProvider: 'Puter AI Chat', ...parsed };
          }
        } catch (err) {
          console.warn('Puter AI chat enhancement skipped:', err.message);
        }
      }

      if (apiResult?.success) return apiResult;

      // 3. Offline fallback if static server without /api/
      return {
        success: true,
        aiPowered: false,
        textProvider: 'Local Studio Synthesizer',
        enhancedPrompt: `${prompt}, commercial studio lighting, 8k resolution, sharp focus, clean negative space for typography`,
        suggestedHeadline: 'DESIGNED TO STAND OUT',
        suggestedSubtitle: 'Crafted with modern precision and bold visual clarity.',
        suggestedBadge: 'NEW EDITION',
        suggestedCta: 'EXPLORE NOW',
        suggestedFont: 'Montserrat',
        palette: {
          bgStart: '#0F172A',
          bgEnd: '#1E293B',
          accent: '#2563EB',
          badgeBg: '#FACC15',
          badgeText: '#0F172A',
          text: '#FFFFFF'
        }
      };
    }

    applyAiDesignBlueprint(blueprint) {
      if (!blueprint) return;
      const pal = blueprint.palette || {};
      const font = blueprint.suggestedFont || 'Montserrat';

      // Update background gradient colors (even if image exists, update base palette)
      let bgLayer = this.doc.layers.find((l) => l.type === 'background');
      if (!bgLayer) {
        bgLayer = {
          id: 'layer-bg-ai',
          name: 'AI Studio Backdrop',
          type: 'background',
          bgType: 'gradient',
          visible: true,
          locked: false
        };
        this.doc.layers.unshift(bgLayer);
      }
      bgLayer.bgType = 'gradient';
      bgLayer.gradientStart = pal.bgStart || '#0F172A';
      bgLayer.gradientEnd = pal.bgEnd || '#1E293B';
      bgLayer.angle = 135;

      // Update or create Badge
      let badgeLayer = this.doc.layers.find((l) => l.type === 'badge' && !l.name?.toLowerCase().includes('cta'));
      if (!badgeLayer && blueprint.suggestedBadge) {
        badgeLayer = {
          id: 'layer-badge-ai-' + Date.now(),
          name: 'Release Badge',
          type: 'badge',
          x: Math.round(this.doc.width / 2),
          y: Math.round(this.doc.height * 0.08),
          fontSize: Math.max(16, Math.round(this.doc.width * 0.018)),
          fontFamily: 'Montserrat',
          fontWeight: '700',
          borderRadius: 24,
          paddingX: 28,
          paddingY: 10,
          visible: true,
          locked: false
        };
        this.doc.layers.push(badgeLayer);
      }
      if (badgeLayer && blueprint.suggestedBadge) {
        badgeLayer.text = blueprint.suggestedBadge;
        if (pal.badgeBg) badgeLayer.bgColor = pal.badgeBg;
        if (pal.badgeText) badgeLayer.color = pal.badgeText;
      }

      // Update Headline
      let headLayer = this.doc.layers.find(
        (l) => l.type === 'text' && (l.name?.toLowerCase().includes('head') || l.name?.toLowerCase().includes('title'))
      );
      if (!headLayer) {
        headLayer = {
          id: 'layer-headline-ai-' + Date.now(),
          name: 'Main Headline',
          type: 'text',
          x: Math.round(this.doc.width / 2),
          y: Math.round(this.doc.height * 0.16),
          width: Math.round(this.doc.width * 0.86),
          fontSize: Math.max(36, Math.round(this.doc.width * 0.062)),
          fontWeight: '800',
          align: 'center',
          textTransform: 'uppercase',
          visible: true,
          locked: false
        };
        this.doc.layers.push(headLayer);
      }
      if (blueprint.suggestedHeadline) headLayer.text = blueprint.suggestedHeadline;
      headLayer.fontFamily = font;
      if (pal.text) headLayer.color = pal.text;

      // Update Subheadline
      let subLayer = this.doc.layers.find((l) => l.type === 'text' && l.name?.toLowerCase().includes('sub'));
      if (!subLayer && blueprint.suggestedSubtitle) {
        subLayer = {
          id: 'layer-sub-ai-' + Date.now(),
          name: 'Subheadline',
          type: 'text',
          x: Math.round(this.doc.width / 2),
          y: Math.round(this.doc.height * 0.72),
          width: Math.round(this.doc.width * 0.8),
          fontSize: Math.max(18, Math.round(this.doc.width * 0.022)),
          fontFamily: 'Inter',
          fontWeight: '400',
          align: 'center',
          color: '#CBD5E1',
          visible: true,
          locked: false
        };
        this.doc.layers.push(subLayer);
      }
      if (subLayer && blueprint.suggestedSubtitle) {
        subLayer.text = blueprint.suggestedSubtitle;
      }

      // Update or add CTA Badge
      let ctaLayer = this.doc.layers.find((l) => l.type === 'badge' && l.name?.toLowerCase().includes('cta'));
      if (!ctaLayer && blueprint.suggestedCta) {
        ctaLayer = {
          id: 'layer-cta-ai-' + Date.now(),
          name: 'CTA Button',
          type: 'badge',
          x: Math.round(this.doc.width / 2),
          y: Math.round(this.doc.height * 0.84),
          fontSize: Math.max(18, Math.round(this.doc.width * 0.021)),
          fontFamily: 'Montserrat',
          fontWeight: '800',
          borderRadius: 32,
          paddingX: 40,
          paddingY: 16,
          visible: true,
          locked: false
        };
        this.doc.layers.push(ctaLayer);
      }
      if (ctaLayer && blueprint.suggestedCta) {
        ctaLayer.text = blueprint.suggestedCta;
        if (pal.accent) ctaLayer.bgColor = pal.accent;
        ctaLayer.color = '#FFFFFF';
      }

      this.pushHistory('AI Auto-Design Copy & Palette');
      this.render();
      this.emit('selectionChange', this.getSelectedLayer());
    }

    async generatePosterVisual(prompt, options = {}) {
      let bgLayer = this.doc.layers.find((l) => l.type === 'background');
      if (!bgLayer) {
        bgLayer = {
          id: 'layer-bg-' + Date.now(),
          name: 'Studio Backdrop',
          type: 'background',
          bgType: 'gradient',
          gradientStart: '#0F172A',
          gradientEnd: '#1E293B',
          visible: true,
          locked: false
        };
        this.doc.layers.unshift(bgLayer);
      }

      const provider = (options.provider || 'auto').toLowerCase();
      const style = options.style || 'commercial-advertising';
      const seed = options.seed || Math.floor(Math.random() * 1000000);

      let result = null;

      // 1. Direct Client-Only Modes
      if (provider === 'local-studio') {
        const synth = this.generateStudioBackdrop(prompt, style);
        result = {
          success: true,
          imageUrl: synth.dataUrl,
          imageElement: synth.canvas,
          provider: synth.provider,
          model: synth.model
        };
      } else if (provider === 'puter') {
        options.onProgress?.('Connecting to Puter Cloud AI (FLUX / GPT Image)...');
        result = await this.generateWithPuter(prompt, options);
      } else if (provider === 'aihorde') {
        result = await this.generateWithAiHorde(prompt, options);
      } else {
        // 2. Serverless API (/api/generate-poster) for gemini, openai, pollinations, huggingface, stability, auto, flux-community
        options.onProgress?.('Generating poster artwork with cloud AI...');
        try {
          const resp = await fetch('/api/generate-poster', {
            method: 'POST',
            signal: options.signal,
            headers: {
              'Content-Type': 'application/json',
              ...(options.customApiKey ? { 'x-custom-api-key': options.customApiKey } : {}),
              ...(provider ? { 'x-provider': provider } : {})
            },
            body: JSON.stringify({
              prompt,
              negativePrompt: options.negativePrompt || '',
              width: this.doc.width,
              height: this.doc.height,
              style,
              provider,
              seed
            })
          });

          const json = await resp.json().catch(() => null);
          if (resp.ok && json?.success && json.imageUrl) {
            result = json;
          } else if (json?.needsClientProvider && (provider === 'auto' || provider === 'flux-community')) {
            // Try Puter Free AI first if available, else fall back cleanly if popup blocked or offline
            try {
              options.onProgress?.('Launching Puter Free Cloud AI...');
              result = await this.generateWithPuter(prompt, options);
            } catch (puterErr) {
              const errMsg = extractErrorMessage(puterErr, 'Cloud AI unavailable');
              console.warn('Puter AI unavailable, falling back to Studio Backdrop Synthesizer:', errMsg);
              const synth = this.generateStudioBackdrop(prompt, style);
              result = {
                success: true,
                fallbackNotice: `Cloud key/session unavailable (${errMsg}). Generated Studio Scene Backdrop locally — add a free Gemini/Pollinations key in AI Settings for photorealistic cloud images.`,
                imageUrl: synth.dataUrl,
                imageElement: synth.canvas,
                provider: synth.provider,
                model: synth.model
              };
            }
          } else {
            const err = new Error(json?.error || `AI endpoint returned status ${resp.status}`);
            err.needsCredentials = !!json?.needsCredentials;
            throw err;
          }
        } catch (err) {
          if (err.needsCredentials || (provider !== 'auto' && provider !== 'flux-community')) {
            throw err;
          }
          // Static local dev server without /api/ serverless runtime
          try {
            options.onProgress?.('Running browser cloud AI via Puter...');
            result = await this.generateWithPuter(prompt, options);
          } catch (puterErr) {
            const errMsg = extractErrorMessage(err, 'Serverless API offline');
            const synth = this.generateStudioBackdrop(prompt, style);
            result = {
              success: true,
              fallbackNotice: `Serverless API offline (${errMsg}). Applied Studio Scene Backdrop locally.`,
              imageUrl: synth.dataUrl,
              imageElement: synth.canvas,
              provider: synth.provider,
              model: synth.model
            };
          }
        }
      }

      if (!result.imageElement && result.imageUrl) {
        const loaded = await loadSafeImageFromUrl(result.imageUrl);
        result.imageElement = loaded.img;
        result.imageUrl = loaded.dataUrl;
      }

      bgLayer.imageElement = result.imageElement;
      bgLayer.imageSrc = result.imageUrl;
      bgLayer.prompt = prompt;
      bgLayer.provider = result.provider;

      this.pushHistory(`AI Generate Artwork: ${prompt.slice(0, 30)}...`);
      this.render();
      return result;
    }

    applyBrandKit(brandKit) {
      if (!brandKit) return;
      this.doc.brandKitId = brandKit.id;

      this.doc.layers.forEach((layer) => {
        if (layer.type === 'badge' && brandKit.colors?.primary) {
          layer.bgColor = brandKit.colors.primary;
        }
        if (
          layer.type === 'text' &&
          (layer.name?.toLowerCase().includes('head') || layer.name?.toLowerCase().includes('title')) &&
          brandKit.fonts?.heading
        ) {
          layer.fontFamily = brandKit.fonts.heading;
        }
      });

      if (brandKit.logoUrl) {
        const logoLayer = this.doc.layers.find((l) => l.name === 'Brand Logo');
        if (!logoLayer) {
          const logoImg = new Image();
          logoImg.crossOrigin = 'anonymous';
          logoImg.onload = () => {
            const aspect = logoImg.width / Math.max(1, logoImg.height);
            const logoW = 160;
            const logoH = Math.round(logoW / aspect);
            this.addLayer({
              type: 'image',
              name: 'Brand Logo',
              x: 60,
              y: 60,
              width: logoW,
              height: logoH,
              imageElement: logoImg,
              imageSrc: brandKit.logoUrl,
              visible: true,
              locked: false
            });
          };
          logoImg.src = brandKit.logoUrl;
        }
      }

      this.pushHistory(`Apply Brand Kit: ${brandKit.name}`);
      this.render();
    }

    async exportToBlob(format = 'image/png', arg2 = 0.95, arg3 = 1) {
      let quality = 0.95;
      let multiplier = 1;
      if (typeof arg2 === 'number' && typeof arg3 === 'number') {
        if (arg2 >= 1 && arg3 <= 1 && arg3 > 0) {
          multiplier = arg2;
          quality = arg3;
        } else {
          quality = arg2;
          multiplier = arg3;
        }
      } else if (typeof arg2 === 'number') {
        if (arg2 > 1) multiplier = arg2;
        else quality = arg2;
      }
      const scale = Math.max(0.25, Number(multiplier) || 1);
      const exportCanvas = document.createElement('canvas');
      exportCanvas.width = Math.round(this.doc.width * scale);
      exportCanvas.height = Math.round(this.doc.height * scale);
      const eCtx = exportCanvas.getContext('2d');
      eCtx.scale(scale, scale);

      const originalCtx = this.ctx;
      this.ctx = eCtx;
      try {
        this.doc.layers.forEach((layer) => {
          if (!layer.visible) return;
          this.renderLayer(layer);
        });
      } finally {
        this.ctx = originalCtx;
      }

      return new Promise((resolve) => {
        try {
          exportCanvas.toBlob((blob) => {
            if (!blob) {
              try {
                exportCanvas.toBlob((fbBlob) => resolve(fbBlob), 'image/png');
              } catch (_) {
                resolve(null);
              }
            } else {
              resolve(blob);
            }
          }, format, quality);
        } catch (_) {
          try {
            exportCanvas.toBlob((fbBlob) => resolve(fbBlob), 'image/png');
          } catch (_) {
            resolve(null);
          }
        }
      });
    }

    exportProjectJSON() {
      const cleanDoc = cloneDocSafe(this.doc);
      cleanDoc.layers = cleanDoc.layers.map((l) => {
        const { imageElement, ...rest } = l;
        if (isRenderableImage(imageElement) && !rest.imageSrc) {
          rest.imageSrc = imageElementToDataUrl(imageElement);
        }
        return rest;
      });
      return JSON.stringify(
        {
          schema: 'fluxwebp-poster-v1',
          exportedAt: new Date().toISOString(),
          doc: cleanDoc
        },
        null,
        2
      );
    }
  }

  global.FluxPosterEngine = {
    PosterEngine,
    CANVAS_PRESETS,
    AVAILABLE_FONTS,
    ensurePuterLoaded
  };
})(typeof window !== 'undefined' ? window : global);
