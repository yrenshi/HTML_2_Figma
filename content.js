(function () {
  if (window.__figmaPasteLocal) return;
  window.__figmaPasteLocal = true;

  /* ── Icons ── */
  const iconLogo = `<img src="${chrome.runtime.getURL('icons/icon128.png')}" class="weblink-logo" alt="Logo">`;


  const iconPage = `<svg class="weblink-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
    <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
  </svg>`;

  const iconCursor = `<svg class="weblink-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
    <path d="M3 3l7.07 16.97 2.51-7.39 7.39-2.51L3 3z"/><path d="M13 13l6 6"/>
  </svg>`;

  /* ── State ── */
  const state = { toolbarVisible: false, picking: false, hoverEl: null };
  let toolbar = null;
  let statusEl = null;
  let hoverOutline = null;
  let hoverLabel = null;

  /* ── Message Listener ── */
  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type === 'WEBLINK_TOGGLE_TOOLBAR') {
      toggleToolbar();
    }
  });

  function toggleToolbar() {
    if (state.toolbarVisible) teardownToolbar();
    else setupToolbar();
  }

  /* ── Setup / Teardown ── */
  function setupToolbar() {
    if (toolbar) return;

    toolbar = document.createElement('section');
    toolbar.id = 'weblink-figma-toolbar';
    toolbar.setAttribute('data-figma-capture-ignore', '1');
    toolbar.innerHTML = `
      <header class="weblink-head">
        <div class="weblink-brand">
          ${iconLogo}
          <div>
            <div class="weblink-title">HTML 2 Figma</div>
            <div class="weblink-sub">复制完去Figma粘贴，仅限Chrome</div>
          </div>
        </div>
        <button class="weblink-close" data-act="close" aria-label="关闭">✕</button>
      </header>
      <div class="weblink-body">
        <div class="weblink-actions">
          <button class="weblink-btn" data-act="copy-body">${iconPage}<span>复制全部页面</span></button>
          <button class="weblink-btn" data-act="pick">${iconCursor}<span>选择单个元素</span></button>
        </div>
        <pre class="weblink-status" id="weblink-status"></pre>
        <div class="weblink-author">by Fish in LVS Design Lab</div>
      </div>
    `;

    document.body.appendChild(toolbar);
    toolbar.querySelectorAll('*').forEach((node) => {
      node.setAttribute('data-figma-capture-ignore', '1');
    });
    statusEl = toolbar.querySelector('#weblink-status');

    hoverOutline = document.createElement('div');
    hoverOutline.id = 'weblink-figma-hover-outline';
    hoverOutline.setAttribute('data-figma-capture-ignore', '1');
    document.body.appendChild(hoverOutline);

    hoverLabel = document.createElement('div');
    hoverLabel.id = 'weblink-figma-hover-label';
    hoverLabel.setAttribute('data-figma-capture-ignore', '1');
    document.body.appendChild(hoverLabel);

    toolbar.addEventListener('click', onToolbarClick);
    document.addEventListener('mousemove', onMouseMove, true);
    document.addEventListener('click', onPageClick, true);

    state.toolbarVisible = true;
    setStatus('准备就绪...\n点击"选择单个元素"或"复制全部页面"开始采集。', 'info');
  }

  function teardownToolbar() {
    if (!toolbar) return;

    toolbar.removeEventListener('click', onToolbarClick);
    document.removeEventListener('mousemove', onMouseMove, true);
    document.removeEventListener('click', onPageClick, true);

    state.picking = false;
    state.hoverEl = null;

    hoverOutline?.remove();
    hoverOutline = null;

    hoverLabel?.remove();
    hoverLabel = null;

    toolbar.remove();
    toolbar = null;
    statusEl = null;
    state.toolbarVisible = false;
  }

  /* ── Extra Cleanup for Library Injected UI ── */
  function cleanupRemainingUI() {
    // 1. Explicitly hide the default capture bar host to prevent "English bar"
    const libBarHost = document.getElementById('__figma_capture_toolbar_host__');
    if (libBarHost) {
      libBarHost.style.display = 'none';
      libBarHost.remove(); // Actually remove it if we can
    }

    // 2. Search for any UI elements injected by capture.js as fallback
    const elements = document.querySelectorAll('div, section');
    elements.forEach((el) => {
      // Check if this looks like the capture.js control bar
      const text = el.textContent || '';
      const hasFigmaText = (
        text.includes('Copy to clipboard') ||
        text.includes('Entire screen') ||
        text.includes('Select element')
      );

      const isFloating = window.getComputedStyle(el).position === 'fixed';

      if (hasFigmaText && isFloating && el.id !== 'weblink-figma-toolbar') {
        el.remove();
      }
    });

    // 3. Remove any full-screen overlays left behind
    const overlays = document.querySelectorAll('[class*="figma"], [id*="figma"]');
    overlays.forEach(ov => {
      if (ov.id !== 'weblink-figma-toolbar' && ov.id !== 'weblink-figma-hover-outline' && ov.id !== 'weblink-figma-hover-label' && ov.id !== 'weblink-status') {
        ov.remove();
      }
    });
  }

  /* ── Auto-hide Library UI ── */
  const uiObserver = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      if (mutation.type === 'childList') {
        mutation.addedNodes.forEach(node => {
          if (node.id === '__figma_capture_toolbar_host__') {
            node.remove();
          }
        });
      }
    }
  });

  uiObserver.observe(document.documentElement, { childList: true, subtree: true });

  /* ── Event Handlers ── */
  function onToolbarClick(event) {
    const btn = event.target.closest('button[data-act]');
    if (!btn) return;

    const act = btn.dataset.act;

    if (act === 'close') {
      teardownToolbar();
      return;
    }


    if (act === 'copy-body') {
      void copyBySelector('html', '复制全部页面');
      return;
    }

    if (act === 'pick') {
      state.picking = true;
      setStatus('选择模式已开启...\n点击页面任意元素，系统将智能采集并复制。', 'progress');
      return;
    }
  }

  function onMouseMove(event) {
    if (!state.toolbarVisible || !state.picking) return;
    const el = findTarget(event);
    state.hoverEl = el;
    drawHover(el);
  }

  function onPageClick(event) {
    if (!state.toolbarVisible || !state.picking) return;
    if (isInsideToolbar(event.target)) return;

    const el = findTarget(event);
    if (!el) return;

    event.preventDefault();
    event.stopPropagation();

    state.picking = false;
    hideHover();

    const selector = buildSelector(el);
    const { label: typeLabel } = detectElementType(el);
    setStatus(`已选中${typeLabel}元素：${selector}\n开始采集...`, 'progress');
    void copyBySelector(selector, `选择单个元素（${typeLabel}）`);
  }

  /* ── Image Pre-loader & CORS Proxy ── */
  async function ensureImagesLoaded(selector) {
    const container = document.querySelector(selector) || document.documentElement;
    const imgs = Array.from(container.querySelectorAll('img'));
    const swappableElements = [];

    // 1. Gather all potential images (img tags + bg images)
    const allElements = container.querySelectorAll('*');
    allElements.forEach(el => {
      // Handle <img> tags
      if (el.tagName === 'IMG') {
        const src = el.src;
        if (src && !src.startsWith('data:')) {
          swappableElements.push({ type: 'img', el, original: src });
        }
      }
      // Handle background-images
      const bg = window.getComputedStyle(el).backgroundImage;
      if (bg && bg !== 'none' && bg.includes('url')) {
        const urlMatch = bg.match(/url\(['"]?(.*?)['"]?\)/);
        if (urlMatch && urlMatch[1] && !urlMatch[1].startsWith('data:')) {
          swappableElements.push({ type: 'bg', el, original: urlMatch[1] });
        }
      }
    });

    if (swappableElements.length === 0) return [];

    setStatus(`正在解析 ${swappableElements.length} 个跨域素材...`, 'progress');

    // 2. Fetch Base64 for cross-origin or external images via background proxy
    const promises = swappableElements.map(async (item) => {
      // Skip if it's already on the same origin (no CORS issue usually, but proxying is safer)
      // Actually, just proxy all external images to be safe
      try {
        const response = await new Promise(resolve => {
          chrome.runtime.sendMessage({ type: 'WEBLINK_FETCH_IMAGE', url: item.original }, resolve);
        });

        if (response?.ok && response.base64) {
          if (item.type === 'img') item.el.src = response.base64;
          else item.el.style.backgroundImage = `url("${response.base64}")`;
          return item;
        }
      } catch (err) {
        console.warn('Failed to proxy image:', item.original, err);
      }
      return null;
    });

    // Max wait 3s for all syncs
    const swapped = (await Promise.race([Promise.all(promises), wait(3000)]) || []).filter(Boolean);
    return swapped;
  }

  function restoreImages(swapped) {
    swapped.forEach(item => {
      if (item.type === 'img') item.el.src = item.original;
      else item.el.style.backgroundImage = `url("${item.original}")`;
    });
  }

  /* ── Core: Send capture request to background.js ── */
  async function copyBySelector(selector, sourceLabel) {
    setStatus(`${sourceLabel}\n初始化环境中...`, 'progress');
    await wait(100);

    // 1. Pre-load and Proxy images to bypass CORS
    const swappedAssets = await ensureImagesLoaded(selector);

    setStatus(`${sourceLabel}\n采集中...\n正在扫描 DOM、布局与样式...`, 'progress');
    await wait(250);

    // Hide toolbar during capture
    if (toolbar) toolbar.style.visibility = 'hidden';

    try {
      const responsePromise = chrome.runtime.sendMessage({
        type: 'WEBLINK_COPY_CAPTURE',
        selector
      });

      const outcome = await Promise.race([
        responsePromise
          .then((response) => ({ type: 'response', response }))
          .catch((error) => ({ type: 'error', error })),
        wait(1200).then(() => ({ type: 'timeout' }))
      ]);

      // Show toolbar back
      if (toolbar) toolbar.style.visibility = 'visible';
      // Restore original image sources
      restoreImages(swappedAssets);

      if (outcome.type === 'response' && !outcome.response?.ok) {
        throw new Error(outcome.response?.error || '未知采集错误');
      }

      if (outcome.type === 'error') {
        throw outcome.error;
      }

      setStatus(
        `${sourceLabel}\n采集完成...\n内容已复制，可去 Figma 直接粘贴。`,
        'success'
      );

      // Keep toolbar open after success (removed auto-teardown)
      cleanupRemainingUI();

      if (outcome.type === 'timeout') {
        responsePromise
          .then((response) => {
            if (!response?.ok) {
              setStatus(`${sourceLabel}\n采集失败：${response?.error || '未知采集错误'}`, 'error');
            }
          })
          .catch((error) => {
            setStatus(`${sourceLabel}\n采集失败：${String(error.message || error)}`, 'error');
          });
      }
    } catch (error) {
      if (toolbar) toolbar.style.visibility = 'visible';
      setStatus(`${sourceLabel}\n采集失败：${String(error.message || error)}`, 'error');
    }
  }

  /* ── Element Type Detection ── */
  function detectElementType(el) {
    if (!el || el === document.body) return { label: '整页', color: '#9ccfff' };
    const tag = el.tagName?.toUpperCase() || '';
    if (tag === 'IMG' || tag === 'PICTURE') return { label: '图片', color: '#ffb347' };
    if (tag === 'VIDEO') return { label: '视频', color: '#ff6b6b' };
    if (tag === 'SVG' || el instanceof SVGElement) return { label: '矢量图', color: '#c8b5f5' };
    if (tag === 'CANVAS') return { label: 'Canvas', color: '#b5e8f5' };
    const bg = getComputedStyle(el).backgroundImage;
    const hasBgImage = bg && bg !== 'none' && bg.includes('url(');
    const textContent = (el.innerText || '').trim();
    const hasText = textContent.length > 0;
    const hasChildImgs = !!el.querySelector('img, video, svg, canvas');
    const TEXT_TAGS = new Set(['P','SPAN','H1','H2','H3','H4','H5','H6','A','LABEL','LI','TD','TH','STRONG','EM','B','I','SMALL','CODE','PRE','BLOCKQUOTE','CAPTION','DT','DD']);
    if (TEXT_TAGS.has(tag) && hasText && !hasChildImgs && !hasBgImage) {
      return { label: '文字', color: '#56f08a' };
    }
    if ((hasChildImgs || hasBgImage) && hasText) return { label: '混合', color: '#ffd700' };
    if (hasChildImgs || hasBgImage) return { label: '图片', color: '#ffb347' };
    if (hasText) return { label: '文字', color: '#56f08a' };
    return { label: '容器', color: '#9ccfff' };
  }

  /* ── Hover Outline ── */
  function drawHover(el) {
    if (!hoverOutline || !el) return hideHover();
    const rect = el.getBoundingClientRect();
    hoverOutline.style.display = 'block';
    hoverOutline.style.left = `${rect.left + window.scrollX}px`;
    hoverOutline.style.top = `${rect.top + window.scrollY}px`;
    hoverOutline.style.width = `${rect.width}px`;
    hoverOutline.style.height = `${rect.height}px`;
    if (hoverLabel) {
      const { label, color } = detectElementType(el);
      hoverLabel.textContent = label;
      hoverLabel.style.display = 'block';
      hoverLabel.style.color = color;
      hoverLabel.style.setProperty('--lc', color);
      const labelTop = rect.top + window.scrollY - 24;
      hoverLabel.style.top = `${Math.max(4, labelTop)}px`;
      hoverLabel.style.left = `${rect.left + window.scrollX}px`;
    }
  }

  function hideHover() {
    if (hoverOutline) hoverOutline.style.display = 'none';
    if (hoverLabel) hoverLabel.style.display = 'none';
  }

  /* ── Helpers ── */
  function findTarget(event) {
    const IGNORE_IDS = new Set(['weblink-figma-toolbar', 'weblink-figma-hover-outline', 'weblink-figma-hover-label']);
    const MEDIA_TAGS = new Set(['IMG', 'PICTURE', 'VIDEO', 'CANVAS']);
    const cx = event.clientX, cy = event.clientY;

    function isIgnored(el) {
      return IGNORE_IDS.has(el.id) ||
        el.hasAttribute('data-figma-capture-ignore') ||
        isInsideToolbar(el) ||
        el === document.documentElement;
    }

    // ── Pass 1: elementsFromPoint (respects z-order, handles overlays) ──────
    const all = document.elementsFromPoint(cx, cy);
    const candidates = all.filter(el => {
      if (isIgnored(el)) return false;
      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return rect.width > 1 && rect.height > 1 && style.display !== 'none' && style.visibility !== 'hidden';
    });

    if (candidates.length > 0) {
      // 1a. Direct media element in the render stack
      const mediaEl = candidates.find(el =>
        MEDIA_TAGS.has(el.tagName.toUpperCase()) || el instanceof SVGElement
      );
      if (mediaEl) return mediaEl;

      // 1b. Element with CSS background-image (innermost / topmost first)
      const bgEl = candidates.find(el => {
        const bg = getComputedStyle(el).backgroundImage;
        return bg && bg !== 'none' && bg.includes('url(');
      });
      if (bgEl) return bgEl;
    }

    // ── Pass 2: bounding-rect scan (bypasses z-index, catches z-index:-1 images) ──
    // Scan every media element in the document; any whose rect contains the cursor
    // is a valid hit regardless of stacking order.
    const mediaByRect = Array.from(
      document.querySelectorAll('img, picture, video, canvas, svg')
    ).filter(m => {
      if (isIgnored(m)) return false;
      if (m.closest('[data-figma-capture-ignore]')) return false;
      const r = m.getBoundingClientRect();
      const style = getComputedStyle(m);
      return r.width > 1 && r.height > 1 &&
        style.display !== 'none' && style.visibility !== 'hidden' &&
        cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom;
    });

    if (mediaByRect.length > 0) {
      // Return the smallest (most specific) hit
      return mediaByRect.sort((a, b) => {
        const rA = a.getBoundingClientRect(), rB = b.getBoundingClientRect();
        return (rA.width * rA.height) - (rB.width * rB.height);
      })[0];
    }

    return candidates.length > 0 ? candidates[0] : document.body;
  }

  function buildSelector(el) {
    if (el === document.body) return 'body';
    if (el.id) return `#${CSS.escape(el.id)}`;

    const classes = Array.from(el.classList || []).slice(0, 2);
    if (classes.length) {
      const candidate = `${el.tagName.toLowerCase()}.${classes.map((c) => CSS.escape(c)).join('.')}`;
      if (document.querySelectorAll(candidate).length === 1) return candidate;
    }

    const chain = [];
    let current = el;
    while (current && current !== document.body) {
      let part = current.tagName.toLowerCase();
      if (current.id) {
        part = `#${CSS.escape(current.id)}`;
        chain.unshift(part);
        break;
      }
      const siblings = current.parentElement
        ? Array.from(current.parentElement.children).filter((n) => n.tagName === current.tagName)
        : [];
      if (siblings.length > 1) {
        part += `:nth-of-type(${siblings.indexOf(current) + 1})`;
      }
      chain.unshift(part);
      current = current.parentElement;
    }
    return chain.join(' > ') || 'body';
  }

  function isInsideToolbar(target) {
    return !!target?.closest?.('#weblink-figma-toolbar');
  }

  function setStatus(text, tone = 'info') {
    if (!statusEl) return;
    statusEl.textContent = text;
    statusEl.classList.remove('-info', '-progress', '-success', '-error');
    statusEl.classList.add(`-${tone}`);
  }

  function wait(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

})();
