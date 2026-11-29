/**
 * FluxWebP Pro — Unified Shell, Theme & Navigation Controller
 * Brings consistent Light/Dark theming, accessible focus management,
 * floating navigation dock, and Studio sheet to all standalone pages.
 */
(() => {
  const THEME_KEY = "fluxwebp-theme";

  function resolvePreferredTheme() {
    try {
      const stored = localStorage.getItem(THEME_KEY);
      if (stored === "dark" || stored === "light") return stored;
    } catch (_) {}
    if (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) {
      return "dark";
    }
    return "light";
  }

  function applyTheme(theme) {
    const resolved = theme === "dark" ? "dark" : "light";
    document.documentElement.dataset.theme = resolved;
    const btn = document.getElementById("themeToggle") || document.getElementById("themeToggleBtn");
    if (btn) {
      btn.setAttribute("aria-pressed", String(resolved === "dark"));
    }
    return resolved;
  }

  function ensureColorSchemeMeta() {
    if (!document.querySelector('meta[name="color-scheme"]')) {
      const meta = document.createElement("meta");
      meta.name = "color-scheme";
      meta.content = "light dark";
      document.head.appendChild(meta);
    }
    const appMetas = [
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" }
    ];
    for (const def of appMetas) {
      if (!document.querySelector(`meta[name="${def.name}"]`)) {
        const m = document.createElement("meta");
        m.name = def.name;
        m.content = def.content;
        document.head.appendChild(m);
      }
    }
  }

  // Apply before paint cleanly
  ensureColorSchemeMeta();
  applyTheme(resolvePreferredTheme());

  function bindThemeToggle() {
    const actionGroup = document.querySelector(".header-action-group");
    let toggleBtn = document.getElementById("themeToggle") || document.getElementById("themeToggleBtn");

    if (!toggleBtn && actionGroup) {
      toggleBtn = document.createElement("button");
      toggleBtn.type = "button";
      toggleBtn.id = "themeToggle";
      toggleBtn.className = "icon-btn theme-toggle-btn";
      toggleBtn.setAttribute("aria-label", "Toggle visual theme");
      toggleBtn.title = "Toggle Light / Dark mode";
      toggleBtn.innerHTML = `
        <svg viewBox="0 0 24 24" aria-hidden="true" class="theme-icon-light"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>
        <svg viewBox="0 0 24 24" aria-hidden="true" class="theme-icon-dark"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>
      `;
      actionGroup.prepend(toggleBtn);
    }

    if (toggleBtn && !toggleBtn.dataset.shellBound) {
      toggleBtn.dataset.shellBound = "true";
      toggleBtn.setAttribute("aria-pressed", String(document.documentElement.dataset.theme === "dark"));
      toggleBtn.addEventListener("click", () => {
        const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
        applyTheme(next);
        try {
          localStorage.setItem(THEME_KEY, next);
        } catch (_) {}
      });
    }
  }

  function detectActiveDockKey() {
    const p = window.location.pathname.toLowerCase();
    if (p.includes("/video-transcoder")) return "video";
    if (
      p.includes("/jpg-to-webp") ||
      p.includes("/png-to-webp") ||
      p.includes("/heic-converter") ||
      p.includes("/raw-image-converter") ||
      p.includes("/image-compressor") ||
      p.includes("/batch-image-converter")
    ) {
      return "converter";
    }
    return "studio";
  }

  function ensureHeaderTabPill() {
    const brandGroup = document.querySelector(".header-brand-group");
    if (!brandGroup) return;

    const path = window.location.pathname;
    const isSubpage = path !== "/" && path !== "/index.html";
    if (isSubpage && !brandGroup.querySelector(".app-back-btn")) {
      const backBtn = document.createElement("a");
      backBtn.href = "/";
      backBtn.className = "app-back-btn";
      backBtn.setAttribute("aria-label", "Back");
      backBtn.title = "Go Back";
      backBtn.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="15 18 9 12 15 6"></polyline></svg>`;
      backBtn.addEventListener("click", (e) => {
        if (window.history.length > 1 && document.referrer && document.referrer.startsWith(window.location.origin)) {
          e.preventDefault();
          window.history.back();
        }
      });
      brandGroup.prepend(backBtn);
    }
  }

  let deferredInstallPrompt = null;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    const installBtn = document.getElementById("pwaInstallBtn");
    if (installBtn) installBtn.hidden = false;
  });

  function ensureUnifiedNavigation() {
    if (document.body.dataset.noGlobalDock === "true") return;
    if (document.querySelector(".editor-shell, .studio-shell")) return;

    const activeKey = detectActiveDockKey();

    if (!document.getElementById("mobileBottomNav")) {
      const nav = document.createElement("nav");
      nav.className = "mobile-bottom-nav";
      nav.id = "mobileBottomNav";
      nav.setAttribute("aria-label", "Main Navigation");
      nav.innerHTML = `
        <a href="/#/converter" class="mobile-nav-item nav-item${activeKey === "converter" ? " active" : ""}" data-tab="converter" aria-label="Image Converter"${activeKey === "converter" ? ' aria-current="page"' : ""}>
          <div class="mobile-nav-icon-wrap">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>
          </div>
          <span class="mobile-nav-label">Converter</span>
        </a>
        <a href="/video-transcoder/" class="mobile-nav-item nav-item${activeKey === "video" ? " active" : ""}" data-tab="video" aria-label="HandBrake Video Transcoder"${activeKey === "video" ? ' aria-current="page"' : ""}>
          <div class="mobile-nav-icon-wrap">
            <svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="23 7 16 12 23 17 23 7"></polygon><rect x="1" y="5" width="15" height="14" rx="2" ry="2"></rect></svg>
            <span class="mobile-nav-badge">NEW</span>
          </div>
          <span class="mobile-nav-label">HandBrake Video</span>
        </a>
        <a href="/#/formats" class="mobile-nav-item nav-item" data-tab="formats" aria-label="Supported Formats Catalog">
          <div class="mobile-nav-icon-wrap">
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>
            <span class="mobile-nav-count">32</span>
          </div>
          <span class="mobile-nav-label">Formats</span>
        </a>
        <a href="/#/history" class="mobile-nav-item nav-item" data-tab="history" aria-label="Conversion History">
          <div class="mobile-nav-icon-wrap">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
          </div>
          <span class="mobile-nav-label">History</span>
        </a>
        <button type="button" class="mobile-nav-item mobile-tools-trigger${activeKey === "studio" ? " active" : ""}" id="mobileToolsTrigger" aria-label="Studio Tools &amp; More" aria-expanded="false" aria-controls="mobileStudioSheet">
          <div class="mobile-nav-icon-wrap">
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"></rect><rect x="14" y="3" width="7" height="7" rx="1.5"></rect><rect x="14" y="14" width="7" height="7" rx="1.5"></rect><rect x="3" y="14" width="7" height="7" rx="1.5"></rect></svg>
          </div>
          <span class="mobile-nav-label">Studio</span>
        </button>
      `;
      document.body.appendChild(nav);
    }

    if (!document.getElementById("mobileSheetBackdrop")) {
      const backdrop = document.createElement("div");
      backdrop.className = "mobile-sheet-backdrop";
      backdrop.id = "mobileSheetBackdrop";
      backdrop.setAttribute("aria-hidden", "true");
      document.body.appendChild(backdrop);
    }

    if (!document.getElementById("mobileStudioSheet")) {
      const sheet = document.createElement("aside");
      sheet.className = "mobile-bottom-sheet";
      sheet.id = "mobileStudioSheet";
      sheet.setAttribute("role", "dialog");
      sheet.setAttribute("aria-modal", "true");
      sheet.setAttribute("aria-labelledby", "mobileSheetTitle");
      sheet.setAttribute("aria-hidden", "true");
      sheet.inert = true;
      sheet.innerHTML = `
        <div class="sheet-drag-handle-bar"><div class="sheet-drag-handle"></div></div>
        <div class="sheet-header">
          <div class="sheet-title-group">
            <h2 id="mobileSheetTitle" class="sheet-title">Studio &amp; Tools</h2>
            <p class="sheet-sub">Client-side creative &amp; multimedia suite</p>
          </div>
          <button type="button" class="icon-btn sheet-close-btn" id="closeMobileSheetBtn" aria-label="Close studio menu">
            <svg viewBox="0 0 24 24" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
          </button>
        </div>
        <div class="sheet-tools-grid">
          <a href="/video-transcoder/" class="sheet-tool-card">
            <div class="sheet-tool-icon icon-orange"><svg viewBox="0 0 24 24"><polygon points="23 7 16 12 23 17 23 7"></polygon><rect x="1" y="5" width="15" height="14" rx="2" ry="2"></rect></svg></div>
            <div class="sheet-tool-info">
              <div class="sheet-tool-title">HandBrake Video <span class="badge badge-orange badge-xs">MP4/WebM</span></div>
              <div class="sheet-tool-desc">1–2GB to under 100MB video compressor</div>
            </div>
          </a>
          <a href="/editor/" class="sheet-tool-card">
            <div class="sheet-tool-icon icon-blue"><svg viewBox="0 0 24 24"><path d="M12 19l7-7 3 3-7 7-3-3z"></path><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"></path></svg></div>
            <div class="sheet-tool-info">
              <div class="sheet-tool-title">Image Editor <span class="badge badge-blue badge-xs">PRO</span></div>
              <div class="sheet-tool-desc">Full raster editor, filters &amp; crop</div>
            </div>
          </a>
          <a href="/background-remover/" class="sheet-tool-card">
            <div class="sheet-tool-icon icon-purple"><svg viewBox="0 0 24 24"><path d="M12 2L9.5 7.5 4 10l5.5 2.5L12 18l2.5-5.5L20 10l-5.5-2.5L12 2z"></path></svg></div>
            <div class="sheet-tool-info">
              <div class="sheet-tool-title">AI Background Remover</div>
              <div class="sheet-tool-desc">Instant transparent cutout PNG</div>
            </div>
          </a>
          <a href="/poster-studio/" class="sheet-tool-card">
            <div class="sheet-tool-icon icon-emerald"><svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle></svg></div>
            <div class="sheet-tool-info">
              <div class="sheet-tool-title">AI Poster Studio</div>
              <div class="sheet-tool-desc">Graphic templates &amp; marketing canvas</div>
            </div>
          </a>
          <a href="/resizer/" class="sheet-tool-card">
            <div class="sheet-tool-icon icon-amber"><svg viewBox="0 0 24 24"><polyline points="15 3 21 3 21 9"></polyline><polyline points="9 21 3 21 3 15"></polyline></svg></div>
            <div class="sheet-tool-info">
              <div class="sheet-tool-title">Batch Resizer</div>
              <div class="sheet-tool-desc">Dimensions &amp; aspect-ratio presets</div>
            </div>
          </a>
          <a href="/projects/" class="sheet-tool-card">
            <div class="sheet-tool-icon icon-slate"><svg viewBox="0 0 24 24"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg></div>
            <div class="sheet-tool-info">
              <div class="sheet-tool-title">Saved Projects</div>
              <div class="sheet-tool-desc">Local IndexedDB drafts &amp; sessions</div>
            </div>
          </a>
          <a href="/#/api" class="sheet-tool-card">
            <div class="sheet-tool-icon icon-sky"><svg viewBox="0 0 24 24"><polyline points="16 18 22 12 16 6"></polyline><polyline points="8 6 2 12 8 18"></polyline></svg></div>
            <div class="sheet-tool-info">
              <div class="sheet-tool-title">Developer JavaScript SDK</div>
              <div class="sheet-tool-desc">Integrate on-device conversion API</div>
            </div>
          </a>
          <a href="/blog/" class="sheet-tool-card">
            <div class="sheet-tool-icon icon-indigo"><svg viewBox="0 0 24 24"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path></svg></div>
            <div class="sheet-tool-info">
              <div class="sheet-tool-title">Guides &amp; Knowledge Base</div>
              <div class="sheet-tool-desc">Codec tutorials &amp; Core Web Vitals</div>
            </div>
          </a>
          <a href="/#/trust" class="sheet-tool-card">
            <div class="sheet-tool-icon icon-rose"><svg viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg></div>
            <div class="sheet-tool-info">
              <div class="sheet-tool-title">Trust &amp; Privacy Center</div>
              <div class="sheet-tool-desc">100% On-device security verification</div>
            </div>
          </a>
          <a href="/help/" class="sheet-tool-card">
            <div class="sheet-tool-icon icon-teal"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><line x1="12" y1="17" x2="12.01" y2="17"></line></svg></div>
            <div class="sheet-tool-info">
              <div class="sheet-tool-title">Help &amp; Documentation</div>
              <div class="sheet-tool-desc">Keyboard shortcuts, formats, guides</div>
            </div>
          </a>
        </div>
        <div class="sheet-footer">
          <a href="/" class="btn btn-primary btn-full">Open Universal Converter</a>
        </div>
      `;
      document.body.appendChild(sheet);
    }

    bindSheetEvents();
  }

  function bindSheetEvents() {
    const trigger = document.getElementById("mobileToolsTrigger");
    const sheet = document.getElementById("mobileStudioSheet");
    const backdrop = document.getElementById("mobileSheetBackdrop");
    const closeBtn = document.getElementById("closeMobileSheetBtn");
    const appShell = document.querySelector(".app-shell");
    const bottomNav = document.getElementById("mobileBottomNav");

    if (!trigger || !sheet || sheet.dataset.shellBound) return;
    sheet.dataset.shellBound = "true";

    function openSheet() {
      sheet.inert = false;
      sheet.classList.add("open");
      backdrop?.classList.add("show");
      trigger.setAttribute("aria-expanded", "true");
      sheet.setAttribute("aria-hidden", "false");
      backdrop?.setAttribute("aria-hidden", "false");
      if (appShell) appShell.inert = true;
      if (bottomNav) bottomNav.inert = true;
      document.body.style.overflow = "hidden";
      requestAnimationFrame(() => closeBtn?.focus({ preventScroll: true }));
    }

    function closeSheet() {
      const hadFocus = sheet.contains(document.activeElement);
      sheet.classList.remove("open");
      backdrop?.classList.remove("show");
      trigger.setAttribute("aria-expanded", "false");
      sheet.setAttribute("aria-hidden", "true");
      sheet.inert = true;
      backdrop?.setAttribute("aria-hidden", "true");
      if (appShell) appShell.inert = false;
      if (bottomNav) bottomNav.inert = false;
      document.body.style.overflow = "";
      if (hadFocus) trigger.focus({ preventScroll: true });
    }

    trigger.addEventListener("click", (e) => {
      e.stopPropagation();
      if (sheet.classList.contains("open")) closeSheet();
      else openSheet();
    });
    closeBtn?.addEventListener("click", closeSheet);
    backdrop?.addEventListener("click", closeSheet);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && sheet.classList.contains("open")) closeSheet();
    });

    // Native touch swipe-down-to-dismiss on bottom sheet
    const dragSurface = sheet.querySelector(".sheet-drag-handle-bar") || sheet.querySelector(".sheet-header");
    if (dragSurface) {
      let startY = 0;
      let deltaY = 0;
      let tracking = false;
      dragSurface.addEventListener("pointerdown", (e) => {
        if (e.target.closest("button, a")) return;
        tracking = true;
        startY = e.clientY;
        deltaY = 0;
        sheet.style.transition = "none";
      });
      window.addEventListener("pointermove", (e) => {
        if (!tracking) return;
        deltaY = Math.max(0, e.clientY - startY);
        if (deltaY > 0) {
          sheet.style.transform = window.innerWidth >= 640 ? `translate(-50%, ${deltaY}px)` : `translateY(${deltaY}px)`;
        }
      });
      window.addEventListener("pointerup", () => {
        if (!tracking) return;
        tracking = false;
        sheet.style.transition = "";
        sheet.style.transform = "";
        if (deltaY > 85) closeSheet();
      });
    }

    const footer = sheet.querySelector(".sheet-footer");
    if (footer && !document.getElementById("pwaInstallBtn")) {
      const installBtn = document.createElement("button");
      installBtn.type = "button";
      installBtn.id = "pwaInstallBtn";
      installBtn.className = "btn btn-outline btn-sm";
      installBtn.hidden = !deferredInstallPrompt;
      installBtn.textContent = "Install App";
      installBtn.addEventListener("click", async () => {
        if (!deferredInstallPrompt) return;
        deferredInstallPrompt.prompt();
        await deferredInstallPrompt.userChoice;
        deferredInstallPrompt = null;
        installBtn.hidden = true;
      });
      footer.appendChild(installBtn);
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    bindThemeToggle();
    ensureHeaderTabPill();
    ensureUnifiedNavigation();
  });
})();
