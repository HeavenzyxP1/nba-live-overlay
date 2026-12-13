/**
 * 站点适配层（隔离世界）—— 所有与腾讯体育页面结构相关的探测都集中在这里。
 * 站点改版时只改本文件，数据层与 UI 零改动。
 * 实测自 2026-12-13：直播页 https://sports.qq.com/kbsweb/game.htm?mid=<competitionId>:<matchId>
 *
 * 全屏挂载的三条路径：
 *   1) 原生全屏且全屏元素是普通容器 → 直接挂进去（腾讯 TxPlayer 的实际做法）；
 *   2) 原生全屏且全屏元素是 <video> → video 是 replaced element，内部子树不渲染，
 *      上移挂到它的父容器；若父容器不在全屏层内，则由 ui 的 dialog 兜底；
 *   3) 网页伪全屏（CSS fixed 覆盖视口，不触发 Fullscreen API）→ 从视口采样点的
 *      命中栈里找覆盖层，找不到再全量遍历，兼容深层嵌套的播放器容器。
 */
(function () {
  const NS = (window.NBAF = window.NBAF || {});

  /** 从地址栏解析比赛 ID，兼容 query 与路径两种形态 */
  function getMid() {
    try {
      const url = new URL(location.href);
      const direct =
        url.searchParams.get("mid") ||
        url.searchParams.get("matchId") ||
        url.searchParams.get("matchid") ||
        "";
      if (direct) return direct;
      const fromPath = location.pathname.match(/(?:game|match)[\/=_-](\d{6}:\d{6,}|\d{7,})/i);
      return fromPath ? fromPath[1] : "";
    } catch (_) {
      return "";
    }
  }

  function nativeFullscreenElement() {
    return document.fullscreenElement || document.webkitFullscreenElement || null;
  }

  /** 判断节点是否是覆盖视口的可见定位层 */
  function isCoveringLayer(node, vw, vh) {
    if (!(node instanceof HTMLElement)) return false;
    if (node.id === "nba-live-overlay-root") return false; // 排除自己
    const style = window.getComputedStyle(node);
    if (style.display === "none" || style.visibility === "hidden") return false;
    if (parseFloat(style.opacity || "1") === 0) return false;
    if (style.position !== "fixed" && style.position !== "absolute") return false;
    const rect = node.getBoundingClientRect();
    return rect.width >= vw * 0.85 && rect.height >= vh * 0.85;
  }

  /**
   * 判断是否 replaced element：这类元素内部子树不渲染，
   * 全屏时必须用 dialog 兜底提升，不能把悬浮层挂进它内部。
   * 腾讯体育播放器是 <iframe src=kbsweb/video-player.htm>（同源），
   * 全屏时 fullscreenElement 就是这个 iframe —— 这是此前全屏失效的根因。
   */
  function isReplacedFullscreen(el) {
    if (!el) return false;
    const tag = el.tagName;
    return tag === "VIDEO" || tag === "IFRAME";
  }

  /**
   * 找到当前覆盖视口的「层」，悬浮层必须挂进它内部才能显示在最上层。
   * 返回 null 表示没有全屏层，UI 应挂回 body 或关闭 dialog 兜底。
   */
  function findOverlayHost() {
    // 路径 1/2：原生全屏
    const native = nativeFullscreenElement();
    if (native) {
      if (isReplacedFullscreen(native)) {
        // video / iframe 都是 replaced element，挂进去不渲染，统一走 dialog 提升到 top layer
        return { element: native, videoFullscreen: true };
      }
      return { element: native, videoFullscreen: false };
    }

    // 路径 3：网页伪全屏
    const vw = window.innerWidth || 1;
    const vh = window.innerHeight || 1;

    // 3a. 从视口采样点的命中栈里找（最贴近用户实际看到的最上层）
    const samples = [[vw * 0.5, vh * 0.5], [vw * 0.5, vh * 0.12], [vw * 0.12, vh * 0.5]];
    for (const [x, y] of samples) {
      let stack = [];
      try { stack = document.elementsFromPoint(x, y) || []; } catch (_) {}
      for (const el of stack) {
        if (isCoveringLayer(el, vw, vh)) return { element: el, videoFullscreen: false };
      }
    }

    // 3b. 兜底全量遍历（兼容 pointer-events:none 等命中栈取不到的情况）
    let best = null;
    let bestZ = -Infinity;
    const all = document.querySelectorAll("div, section, main, article, body > *");
    for (const el of all) {
      if (!isCoveringLayer(el, vw, vh)) continue;
      const z = parseInt(window.getComputedStyle(el).zIndex, 10) || 0;
      if (z >= bestZ) { best = el; bestZ = z; }
    }
    return best ? { element: best, videoFullscreen: false } : null;
  }

  /**
   * 监听全屏 / 播放器容器变化。用 120ms 节流 + 宿主变化判定，
   * 避免播放器频繁改 class/style 导致反复重排与重复挂载。
   */
  function watchDom(callback) {
    let scheduled = false;
    let lastElement = null; // 直接比较元素引用，避免拼字符串把不同元素误判为相同
    let lastReplaced = null;
    let initialized = false;

    const scheduleCheck = () => {
      if (scheduled) return;
      scheduled = true;
      setTimeout(() => {
        scheduled = false;
        const result = findOverlayHost();
        const element = result ? result.element : null;
        const replaced = result ? result.videoFullscreen : false;
        if (!initialized || element !== lastElement || replaced !== lastReplaced) {
          initialized = true;
          lastElement = element;
          lastReplaced = replaced;
          callback(result);
        }
      }, 120);
    };

    const observer = new MutationObserver(scheduleCheck);
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "style", "id"],
    });
    document.addEventListener("fullscreenchange", scheduleCheck, true);
    document.addEventListener("webkitfullscreenchange", scheduleCheck, true);
    window.addEventListener("resize", scheduleCheck, true);
    window.addEventListener("orientationchange", scheduleCheck, true);

    // 轮询兜底：iframe 全屏时主文档可能收不到 fullscreenchange / DOM 无变化，
    // 低频轮询确保一定能捕获 fullscreenElement 的切换。
    const poll = setInterval(scheduleCheck, 500);

    // 首帧补一次，覆盖脚本加载时已进入全屏的情况
    scheduleCheck();

    return {
      observer,
      dispose() { observer.disconnect(); clearInterval(poll); },
    };
  }

  NS.adapter = { getMid, findOverlayHost, nativeFullscreenElement, watchDom };
})();
