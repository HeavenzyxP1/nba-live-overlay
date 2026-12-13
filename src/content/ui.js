/**
 * 悬浮层 UI（隔离世界）—— 用 Shadow DOM 彻底隔绝腾讯体育页面样式。
 * 小圆形悬浮球 ←→ 圆角矩形数据面板的形变用 CSS transition 完成，
 * 不依赖站点任何 class；拖拽与全屏重挂载都封装在本文件内。
 */
(function () {
  const NS = (window.NBAF = window.NBAF || {});

  const BALL_SVG = `
    <svg viewBox="0 0 48 48" width="34" height="34" aria-hidden="true">
      <circle cx="24" cy="24" r="21" fill="#e8792c" stroke="#7d3611" stroke-width="1.6"/>
      <path d="M24 3.2 V44.8 M3.2 24 H44.8" fill="none" stroke="#7d3611" stroke-width="2"/>
      <path d="M9 8.5 C16 15 16 33 9 39.5 M39 8.5 C32 15 32 33 39 39.5" fill="none" stroke="#7d3611" stroke-width="2"/>
    </svg>`;

  const REFRESH_SVG = `
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>
    </svg>`;


  /**
   * 字体：使用系统默认中文黑体栈（苹方 / 微软雅黑等），不内嵌字体文件。
   */
  function buildCss() {
    return `
    :host { all: initial; }
    * { box-sizing: border-box; }

    .orb {
      position: fixed;
      left: 28px;
      top: 108px;
      width: 54px;
      height: 54px;
      border-radius: 27px;
      z-index: 2147483647;
      overflow: hidden;
      color: #eef2f7;
      font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
      background: rgba(17, 19, 25, 0.74);
      -webkit-backdrop-filter: blur(18px) saturate(150%);
      backdrop-filter: blur(18px) saturate(150%);
      border: 1px solid rgba(255, 255, 255, 0.16);
      box-shadow: 0 14px 40px rgba(0, 0, 0, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.09);
      transition: width .34s cubic-bezier(.22, 1, .36, 1),
                  height .34s cubic-bezier(.22, 1, .36, 1),
                  border-radius .34s cubic-bezier(.22, 1, .36, 1),
                  background .28s ease;
      contain: layout style;
    }
    .orb.expanded {
      width: 540px;
      height: min(566px, 84vh);
      border-radius: 18px;
      background: rgba(13, 15, 21, 0.88);
    }

    .ball {
      position: absolute; inset: 0;
      display: flex; align-items: center; justify-content: center;
      border: 0; padding: 0; margin: 0;
      background: transparent;
      cursor: grab;
      touch-action: none;
      transition: opacity .18s ease;
    }
    .ball:active { cursor: grabbing; }
    .orb.expanded .ball { opacity: 0; pointer-events: none; }
    .ball-ring {
      position: absolute; inset: 5px;
      border-radius: 50%;
      border: 1px solid rgba(255, 255, 255, 0.09);
      pointer-events: none;
    }

    .panel {
      position: absolute; inset: 0;
      display: flex; flex-direction: column;
      opacity: 0; pointer-events: none;
      transition: opacity .2s ease .14s;
    }
    .orb.expanded .panel { opacity: 1; pointer-events: auto; }

    .head {
      flex: 0 0 auto;
      display: flex; align-items: center; gap: 8px;
      padding: 13px 14px 10px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      cursor: grab;
      touch-action: none;
    }
    .head:active { cursor: grabbing; }
    .title { flex: 1; min-width: 0; }
    .title b { display: block; font-size: 14px; letter-spacing: .3px; color: #f7f9fc; }
    .title small {
      display: block; margin-top: 2px; font-size: 11px; color: #98a2b3;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    /* 标题行：标题 + 更新时间并排，时间过宽时省略 */
    .title-row { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
    .title-row b { flex: 0 0 auto; }
    .title-row .updated {
      font-size: 10.5px; color: #8d98a8; min-width: 0;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .title-row .updated.error { color: #ff8b8b; }
    .icon-btn {
      flex: 0 0 auto;
      width: 28px; height: 28px;
      border-radius: 8px;
      border: 1px solid rgba(255, 255, 255, 0.12);
      background: rgba(255, 255, 255, 0.05);
      color: #d6dde7;
      font-size: 16px; line-height: 1;
      cursor: pointer;
      display: flex; align-items: center; justify-content: center;
      transition: background .15s, color .15s;
    }
    .icon-btn:hover { background: rgba(255, 255, 255, 0.13); color: #fff; }
    .icon-btn:disabled { opacity: .55; cursor: default; }
    .icon-btn.loading svg { animation: spin 1s linear infinite; }
    @keyframes spin { to { transform: rotate(360deg); } }

    .tabs { flex: 0 0 auto; display: flex; gap: 6px; padding: 10px 12px 8px; }
    .tab {
      flex: 1;
      padding: 7px 8px;
      border-radius: 9px;
      border: 1px solid rgba(255, 255, 255, 0.09);
      background: rgba(255, 255, 255, 0.035);
      color: #aab4c2;
      font-size: 12px; cursor: pointer;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      transition: all .16s;
    }
    .tab.active {
      background: rgba(232, 121, 44, 0.18);
      border-color: rgba(232, 121, 44, 0.5);
      color: #ffd2ae;
      font-weight: 600;
    }

    .grid-head, .row {
      display: grid;
      grid-template-columns: 1.4fr .82fr .5fr .5fr .5fr .5fr .5fr .5fr .5fr .98fr .98fr;
      align-items: center;
      column-gap: 2px;
      padding: 0 10px;
    }
    .grid-head {
      flex: 0 0 auto; height: 26px;
      font-size: 10.5px; color: #8692a2;
      border-bottom: 1px solid rgba(255, 255, 255, 0.07);
    }
    .grid-head span:not(:first-child) { text-align: center; }

    .rows {
      flex: 1 1 auto;
      overflow-y: auto;
      overscroll-behavior: contain;
      /* 底部留白：面板底栏已移除，避免最后一行贴着圆角 */
      padding: 2px 0 12px;
    }
    .rows::-webkit-scrollbar { width: 6px; }
    .rows::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, 0.16); border-radius: 3px; }
    .rows::-webkit-scrollbar-track { background: transparent; }

    .row {
      min-height: 30px; font-size: 11.5px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.045);
      font-variant-numeric: tabular-nums;
    }
    .row:hover { background: rgba(255, 255, 255, 0.04); }
    /* 总计行：与球员行用细分隔线区分，整体加粗 */
    .row.total-row {
      border-top: 1px solid rgba(255, 255, 255, 0.16);
      font-weight: 700;
      background: rgba(255, 255, 255, 0.03);
    }
    .row.total-row .who strong, .row.total-row .cell { color: #e8edf4; }
    .row .who { min-width: 0; display: flex; align-items: center; gap: 6px; }
    .row .who em {
      flex: 0 0 auto; min-width: 18px;
      font-style: normal; font-size: 10px; color: #8f9bad; text-align: right;
    }
    .row .who strong { font-weight: 600; color: #f0f3f8; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .row .cell { text-align: center; color: #cfd7e2; }
    .row .pts { color: #ffb25e; font-weight: 700; }
    .row .hot { color: #63d6a3; }
    .row .cold { color: #ff8b8b; }

    .notice {
      margin: 10px 12px; padding: 9px 10px; border-radius: 10px;
      font-size: 11px; line-height: 1.5;
      background: rgba(255, 176, 84, 0.1);
      border: 1px solid rgba(255, 176, 84, 0.28);
      color: #ffce8f;
    }
    .notice.error {
      background: rgba(255, 107, 107, 0.1);
      border-color: rgba(255, 107, 107, 0.3);
      color: #ffb3b3;
    }
    .retry {
      display: block; margin: 8px auto 0; padding: 6px 16px;
      border-radius: 8px; border: 1px solid rgba(255, 255, 255, 0.18);
      background: rgba(255, 255, 255, 0.08); color: #f2f5f9;
      font-size: 11px; cursor: pointer;
    }
    .retry:hover { background: rgba(255, 255, 255, 0.15); }
    .empty { padding: 24px 12px; text-align: center; color: #8d98a8; font-size: 11.5px; }

    /*
     * 播放器点击遮罩：面板展开时盖在视频区域之上。
     * 播放器位于 iframe 内，其内部点击事件不会进入主文档，document 监听无法拦截，
     * 只能在物理层面盖住 iframe，让这次点击落在遮罩上。
     * z-index 低于 .orb，因此不影响面板与悬浮球的交互。
     */
    .shield {
      position: fixed;
      inset: 0;
      display: none;
      pointer-events: none;
      z-index: 2147483000;
    }
    .shield.on { display: block; }
    .shield.on.full { pointer-events: auto; }
    .shield .hit {
      position: absolute;
      background: transparent;
      pointer-events: auto;
      cursor: default;
    }
  `;
  }

  const MARKUP = `
    <div class="orb" part="orb">
      <button class="ball" type="button" title="展开球员数据" aria-label="展开球员数据">
        <span class="ball-ring"></span>${BALL_SVG}
      </button>
      <section class="panel" aria-hidden="true">
        <header class="head">
          <div class="title">
            <div class="title-row">
              <b>NBA 球员数据</b>
              <span class="updated">等待加载</span>
            </div>
            <small class="subtitle">展开后自动加载</small>
          </div>
          <button class="icon-btn refresh" type="button" title="刷新数据" aria-label="刷新数据">${REFRESH_SVG}</button>
        </header>
        <div class="tabs">
          <button class="tab active" type="button" data-side="left">主队</button>
          <button class="tab" type="button" data-side="right">客队</button>
        </div>
        <div class="grid-head">
          <span>球员</span><span>时间</span><span>分</span><span>板</span><span>助</span><span>断</span><span>帽</span><span>犯规</span><span>失误</span><span>投篮</span><span>三分</span>
        </div>
        <div class="rows"><div class="empty">展开后自动加载数据</div></div>
      </section>
    </div>
    <div class="shield" aria-hidden="true"></div>`;

  const HTML_ESCAPE = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (ch) => HTML_ESCAPE[ch]);
  }
  function clamp(value, min, max) {
    return Math.min(Math.max(value, min), Math.max(min, max));
  }

  /**
   * 命中/出手着色（绿=高效，红=低效，其余中性）：
   *   - 0 出手（无数据）：中性；
   *   - 0 命中：命中率为 0 时百分比无区分度，改用出手数判断——
   *     出手超过 zeroMissLine 才标红（投篮 >5、三分 >4），出手少不标红；
   *   - 有命中：按命中率，≥good 绿、<bad 红，中间中性。
   * @param {number} made      命中数
   * @param {number} attempted 出手数
   * @param {number} value     命中率数值（百分比）
   * @param {number} good      命中率绿阈值
   * @param {number} bad       命中率红阈值
   * @param {number} zeroMissLine 0 命中时的出手数阈值（严格大于才标红）
   */
  function rateClass(made, attempted, value, good, bad, zeroMissLine) {
    if (!attempted) return "";                       // 0 出手，无数据
    if (!made) return attempted > zeroMissLine ? "cold" : ""; // 0 命中：按出手数
    if (value >= good) return "hot";
    if (value < bad) return "cold";
    return "";
  }

  const DIALOG_ID = "nba-live-overlay-topdialog";

  /**
   * video 元素独占原生全屏 top layer 时，挂进它的父容器仍会被 video 盖住。
   * 用 showModal() 把承载 dialog 提升到 top layer，与 video 同层显示。
   * dialog 自身透明、不拦截事件，仅作为悬浮层的挂载壳。
   */
  function ensureTopLayerDialog() {
    let dlg = document.getElementById(DIALOG_ID);
    if (dlg) return dlg;
    dlg = document.createElement("dialog");
    dlg.id = DIALOG_ID;
    dlg.style.cssText =
      "position:fixed;inset:0;margin:0;padding:0;border:0;max-width:none;max-height:none;" +
      "width:100vw;height:100vh;background:transparent;overflow:visible;pointer-events:none;" +
      "z-index:2147483647;";
    dlg.style.setProperty("background", "transparent");
    document.body.appendChild(dlg);
    try { dlg.showModal(); } catch (_) {}
    // dialog 的 ::backdrop 默认半透明遮罩，清掉以免影响观看
    const style = document.createElement("style");
    style.textContent = "#" + DIALOG_ID + "::backdrop{background:transparent!important;}";
    dlg.appendChild(style);
    return dlg;
  }

  function destroyTopLayerDialog() {
    const dlg = document.getElementById(DIALOG_ID);
    if (dlg && dlg.parentNode) dlg.parentNode.removeChild(dlg);
  }

  function create(options) {
    const opts = options || {};
    const host = document.createElement("div");
    host.id = "nba-live-overlay-root";
    // dialog 兜底壳是 pointer-events:none，子元素设 auto 可覆盖以恢复悬浮球交互；
    // 平时挂 body 时 pointer-events:auto 无副作用。
    host.style.pointerEvents = "auto";
    const shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = `<style>${buildCss()}</style>${MARKUP}`;
    document.body.appendChild(host);

    const orb = shadow.querySelector(".orb");
    const ball = shadow.querySelector(".ball");
    const shield = shadow.querySelector(".shield");
    const head = shadow.querySelector(".head");
    const panel = shadow.querySelector(".panel");
    const refreshBtn = shadow.querySelector(".head .refresh");
    const subtitle = shadow.querySelector(".subtitle");
    const tabs = Array.from(shadow.querySelectorAll(".tab"));
    const rowsEl = shadow.querySelector(".rows");
    const statusEl = shadow.querySelector(".updated");

    let currentSide = "left";
    let latest = null;
    let drag = null;
    let refreshHandler = null;
    const expandHandlers = [];
    const collapseHandlers = [];

    /* ---------- 展开 / 收起 ---------- */
    function clampPosition(expanded) {
      const w = expanded ? 540 : 54;
      const h = expanded ? Math.min(566, window.innerHeight * 0.84) : 54;
      const left = parseFloat(orb.style.left) || 28;
      const top = parseFloat(orb.style.top) || 108;
      orb.style.left = clamp(left, 0, Math.max(0, window.innerWidth - w)) + "px";
      orb.style.top = clamp(top, 0, Math.max(0, window.innerHeight - h)) + "px";
    }

    /* ---------- 点击面板外部：先收起，并吞掉这一次点击 ---------- */
    // 目标：点击视频不会触发"暂停/播放"，而是先收起面板；收起后再点才正常操作。
    // 做法：展开态下首次点击外部 → 收起面板 + 在 capture 阶段拦截本次手势的全部事件
    // （pointerdown/mousedown/pointerup/mouseup/click），使其到不了播放器。
    // 只拦截"收起面板的这一下"，面板收起后监听已解绑，后续点击完全正常。

    // 判断事件是否落在悬浮层内部（composedPath 正确处理 Shadow DOM 事件重定向）
    function isInsideOverlay(event) {
      const path = typeof event.composedPath === "function" ? event.composedPath() : [];
      return path.indexOf(host) !== -1 || path.indexOf(orb) !== -1;
    }

    // 本次手势是否处于"吞掉"窗口内
    let swallowUntil = 0;

    function onDocumentPointerDown(event) {
      if (!orb.classList.contains("expanded")) return;
      if (isInsideOverlay(event)) return;
      // 收起面板，并吞掉这一次点击
      setExpanded(false);
      swallowUntil = Date.now() + 700; // 覆盖一次完整手势（按下→抬起→click）
      event.preventDefault();
      event.stopPropagation();
    }

    // 拦截同一次手势的后续事件，避免播放器收到 click 而暂停/播放
    function swallowIfNeeded(event) {
      if (Date.now() > swallowUntil) return; // 非吞掉窗口，放行
      event.preventDefault();
      event.stopPropagation();
      if (event.type === "click") swallowUntil = 0; // 手势结束，关闭窗口
    }

    function bindOutsideClose() {
      document.addEventListener("pointerdown", onDocumentPointerDown, true);
    }

    function unbindOutsideClose() {
      document.removeEventListener("pointerdown", onDocumentPointerDown, true);
    }

    // 吞掉监听常驻注册（内部仅做时间戳判断，开销极小）；窗口外直接放行
    const SWALLOW_EVENTS = ["mousedown", "pointerup", "mouseup", "click"];
    SWALLOW_EVENTS.forEach((type) => {
      document.addEventListener(type, swallowIfNeeded, true);
    });

    /* ---------- 播放器点击遮罩 ---------- */
    // 腾讯体育的播放器跑在同源 iframe 内（kbsweb/video-player.htm）。
    // 点击 iframe 时事件发生在它自己的文档里，主文档的 document 监听器收不到，
    // 因此 preventDefault / stopPropagation 完全无效，视频会直接暂停。
    // 唯一可靠的办法是在物理层面盖住 iframe：面板展开时铺一层透明遮罩，
    // 让这次点击落在遮罩上，进程内谁都收不到。
    let shieldHideTimer = null;

    /** 取视口内面积最大的 video / iframe 作为播放器区域。 */
    function playerBox() {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      let best = null;
      let bestArea = 0;
      document.querySelectorAll("video, iframe").forEach((el) => {
        const rect = el.getBoundingClientRect();
        const left = Math.max(0, rect.left);
        const top = Math.max(0, rect.top);
        const right = Math.min(vw, rect.right);
        const bottom = Math.min(vh, rect.bottom);
        const width = right - left;
        const height = bottom - top;
        if (width < 120 || height < 80) return;
        const area = width * height;
        if (area > bestArea) {
          bestArea = area;
          best = { left, top, width, height };
        }
      });
      // 播放器应占视口可观比例；过小视为非主播放器，退化为全屏遮罩
      if (!best || bestArea < vw * vh * 0.03) return null;
      return best;
    }

    /** 让遮罩跟随播放器位置（视口滚动、窗口缩放、进出全屏都可能变化）。 */
    function syncShield() {
      if (!shield.classList.contains("on")) return;
      const box = playerBox();
      shield.textContent = "";
      shield.classList.toggle("full", !box);
      if (!box) return;
      const hit = document.createElement("div");
      hit.className = "hit";
      hit.style.cssText =
        "left:" + box.left + "px;top:" + box.top + "px;width:" + box.width + "px;height:" + box.height + "px;";
      shield.appendChild(hit);
    }

    function onShieldSync() {
      syncShield();
    }

    function bindShieldSync() {
      window.addEventListener("resize", onShieldSync, { passive: true });
      window.addEventListener("scroll", onShieldSync, { passive: true, capture: true });
    }

    function unbindShieldSync() {
      window.removeEventListener("resize", onShieldSync);
      window.removeEventListener("scroll", onShieldSync, true);
    }

    function showShield() {
      if (shieldHideTimer) {
        clearTimeout(shieldHideTimer);
        shieldHideTimer = null;
      }
      shield.classList.add("on");
      syncShield();
    }

    function hideShield() {
      if (shieldHideTimer) {
        clearTimeout(shieldHideTimer);
        shieldHideTimer = null;
      }
      shield.classList.remove("on");
      shield.textContent = "";
    }

    function onShieldDown(event) {
      if (!orb.classList.contains("expanded")) return;
      // 收起面板，但遮罩要留到整次手势结束——否则 pointerup / click 会穿透到
      // iframe 里，播放器照样暂停。
      setExpanded(false, { keepShield: true });
      event.preventDefault();
      if (shieldHideTimer) clearTimeout(shieldHideTimer);
      shieldHideTimer = setTimeout(hideShield, 800);
    }

    function onShieldUp() {
      if (!shield.classList.contains("on")) return;
      if (shieldHideTimer) clearTimeout(shieldHideTimer);
      shieldHideTimer = setTimeout(hideShield, 250);
    }

    shield.addEventListener("pointerdown", onShieldDown, true);
    shield.addEventListener("pointerup", onShieldUp, true);
    shield.addEventListener("pointercancel", onShieldUp, true);

    function setExpanded(expanded, options) {
      const opts = options || {};
      orb.classList.toggle("expanded", expanded);
      panel.setAttribute("aria-hidden", expanded ? "false" : "true");
      if (expanded) {
        clampPosition(true);
        bindOutsideClose();
        bindShieldSync();
        showShield();
        expandHandlers.forEach((fn) => fn());
      } else {
        unbindOutsideClose();
        unbindShieldSync();
        if (!opts.keepShield) hideShield();
        collapseHandlers.forEach((fn) => fn());
      }
    }

    function toggle() {
      setExpanded(!orb.classList.contains("expanded"));
    }

    /* ---------- 拖拽（点击与拖拽用 4px 阈值区分） ---------- */
    function onPointerDown(event) {
      if (event.button !== 0) return;
      // 悬浮球本身就是 button，必须放行；仅排除标题栏内的控件与 tab。
      if (event.currentTarget === head && event.target.closest("button, input, label")) return;
      const rect = orb.getBoundingClientRect();
      drag = {
        id: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        originX: rect.left,
        originY: rect.top,
        moved: false,
      };
      try { event.currentTarget.setPointerCapture(event.pointerId); } catch (_) {}
    }

    function onPointerMove(event) {
      if (!drag || event.pointerId !== drag.id) return;
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      if (!drag.moved && Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
      drag.moved = true;
      const w = orb.offsetWidth;
      const h = orb.offsetHeight;
      const maxX = Math.max(0, window.innerWidth - w);
      const maxY = Math.max(0, window.innerHeight - h);
      orb.style.left = clamp(drag.originX + dx, 0, maxX) + "px";
      orb.style.top = clamp(drag.originY + dy, 0, maxY) + "px";
    }

    function onPointerUp(event) {
      if (!drag || event.pointerId !== drag.id) return;
      const wasClick = !drag.moved;
      const fromBall = event.currentTarget === ball;
      drag = null;
      try { event.currentTarget.releasePointerCapture(event.pointerId); } catch (_) {}
      if (wasClick && fromBall) toggle();
    }

    [ball, head].forEach((target) => {
      target.addEventListener("pointerdown", onPointerDown);
      target.addEventListener("pointermove", onPointerMove);
      target.addEventListener("pointerup", onPointerUp);
      target.addEventListener("pointercancel", onPointerUp);
    });
    refreshBtn.addEventListener("click", () => refreshHandler && refreshHandler(true));

    /* ---------- 战队切换 ---------- */
    tabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        currentSide = tab.dataset.side === "right" ? "right" : "left";
        tabs.forEach((t) => t.classList.toggle("active", t === tab));
        if (latest) renderTable(latest);
      });
    });

    /* ---------- 渲染 ---------- */
    function renderTable(data) {
      const match = data.match || {};
      const players = (data.sides && data.sides[currentSide]) || [];
      tabs[0].textContent = (match.leftName || "主队") + " " + (match.leftScore ?? "—");
      tabs[1].textContent = (match.rightName || "客队") + " " + (match.rightScore ?? "—");
      subtitle.textContent = (match.leftName || "主队") + " vs " + (match.rightName || "客队") +
        (match.period ? " · " + match.period : "");

      if (!players.length) {
        rowsEl.innerHTML = '<div class="empty">该队暂无球员数据</div>';
        return;
      }
      rowsEl.innerHTML = players.map((p) => {
        // 投篮：≥70% 绿 / <25% 红 / 0命中且出手>5 红
        // 三分：≥60% 绿 / <20% 红 / 0命中且出手>4 红（球员与总计行都保留）
        const fgClass = rateClass(p.fgMade, p.fgAttempted, p.fgValue, 70, 25, 5);
        const threeClass = rateClass(p.threeMade, p.threeAttempted, p.threeValue, 60, 20, 4);
        // 总计行（接口里 playerId 为空、name 为"统计"）的犯规/失误是全队累加，
        // 标红无意义，保持中性；球员行仍按 >5 / >4 标红。
        const isTotal = !p.playerId;
        const foulClass = !isTotal && p.fouls > 5 ? "cold" : "";
        const toClass = !isTotal && p.turnovers > 4 ? "cold" : "";
        // 篮板 / 助攻 ≥10 标绿（两双门槛），仅球员行
        const rebClass = !isTotal && p.rebounds >= 10 ? "hot" : "";
        const astClass = !isTotal && p.assists >= 10 ? "hot" : "";
        return '<div class="row' + (isTotal ? " total-row" : "") + '" title="' + escapeHtml(p.position) + '">' +
          '<span class="who"><em>' + escapeHtml(p.number) + '</em><strong>' + escapeHtml(p.name) + '</strong></span>' +
          '<span class="cell">' + escapeHtml(p.minutes || "—") + '</span>' +
          '<span class="cell pts">' + escapeHtml(p.points) + '</span>' +
          '<span class="cell ' + rebClass + '">' + escapeHtml(p.rebounds) + '</span>' +
          '<span class="cell ' + astClass + '">' + escapeHtml(p.assists) + '</span>' +
          '<span class="cell">' + escapeHtml(p.steals) + '</span>' +
          '<span class="cell">' + escapeHtml(p.blocks) + '</span>' +
          '<span class="cell ' + foulClass + '">' + escapeHtml(p.fouls) + '</span>' +
          '<span class="cell ' + toClass + '">' + escapeHtml(p.turnovers) + '</span>' +
          '<span class="cell ' + fgClass + '">' + escapeHtml(p.fgText) + '</span>' +
          '<span class="cell ' + threeClass + '">' + escapeHtml(p.threeText) + '</span>' +
          '</div>';
      }).join("");
    }

    /** 顶部标题旁的更新时间/状态，过长时由 CSS 省略 */
    function setStatus(text, isError) {
      statusEl.textContent = text;
      statusEl.classList.toggle("error", !!isError);
    }

    function renderData(data, stale, cached) {
      latest = data;
      const time = new Date(data.fetchedAt || Date.now()).toLocaleTimeString("zh-CN", { hour12: false });
      setStatus((stale ? "非最新 · " : cached ? "缓存 · " : "") + "更新于 " + time, false);
      renderTable(data);
      if (stale) {
        const note = document.createElement("div");
        note.className = "notice";
        const title = document.createElement("div");
        title.textContent = "取数失败，当前显示上一份数据";
        const tail = document.createElement("div");
        tail.style.marginTop = "4px";
        tail.style.opacity = ".85";
        tail.textContent = "可点击右上角刷新重试";
        note.appendChild(title);
        note.appendChild(tail);
        rowsEl.insertBefore(note, rowsEl.firstChild);
      }
    }

    function showError(message) {
      rowsEl.innerHTML = "";
      const note = document.createElement("div");
      note.className = "notice error";
      const line = document.createElement("div");
      line.textContent = "数据加载失败";
      const detail = document.createElement("div");
      detail.style.marginTop = "4px";
      detail.style.opacity = ".85";
      detail.textContent = String(message || "未知错误");
      const retry = document.createElement("button");
      retry.className = "retry";
      retry.type = "button";
      retry.textContent = "重新加载";
      retry.addEventListener("click", (event) => {
        event.stopPropagation();
        if (refreshHandler) refreshHandler(true);
      });
      note.appendChild(line);
      note.appendChild(detail);
      note.appendChild(retry);
      rowsEl.appendChild(note);
      setStatus("加载失败", true);
    }

    function setLoading(active) {
      refreshBtn.classList.toggle("loading", !!active);
      refreshBtn.disabled = !!active;
      if (active) setStatus("正在加载…", false);
    }

    /* ---------- 对外接口 ---------- */
    return {
      element: host,
      /**
       * 把悬浮层挂到指定全屏宿主；无宿主时挂回 body。
       * 挂载后重新 clamp，避免从页面坐标切入全屏容器时位置偏移或越界。
       */
      remount(result) {
        const element = result && result.element;
        const videoFullscreen = !!(result && result.videoFullscreen);
        let parent = element || document.body;

        // video 独占原生全屏 top layer 时，普通容器不可见；用 modal dialog 提升到同层
        if (videoFullscreen) {
          parent = ensureTopLayerDialog();
        } else {
          destroyTopLayerDialog();
        }

        if (host.parentNode !== parent) parent.appendChild(host);
        clampPosition(orb.classList.contains("expanded"));
        // 进出全屏后播放器区域会变，遮罩要跟着重算
        syncShield();
      },
      renderData,
      showError,
      setLoading,
      setRefreshHandler(fn) { refreshHandler = fn; },
      onExpand(fn) { expandHandlers.push(fn); },
      onCollapse(fn) { collapseHandlers.push(fn); },
      isExpanded() { return orb.classList.contains("expanded"); },
      mountedTo() { return host.parentNode ? host.parentNode.nodeName : "none"; },
    };
  }

  NS.ui = { create };
})();
