/**
 * 装配入口（manifest 的 js 数组里最后加载）
 * 依赖顺序：adapter -> bridge -> ui -> main，由 manifest.json 的数组顺序保证。
 * content script 不支持 ESM，所以四个文件共用 window.NBAF 命名空间。
 */
(function () {
  const NS = window.NBAF;
  if (!NS || !NS.adapter || !NS.bridge || !NS.ui) return;

  const mid = NS.adapter.getMid();
  const ui = NS.ui.create();

  let latest = null;
  let inFlight = false;
  let autoTimer = null;

  async function refresh(force) {
    if (inFlight) return;
    if (!mid) {
      ui.showError("未识别到比赛 ID。请确认这是腾讯体育 NBA 比赛直播页，且地址栏含 mid 参数。");
      return;
    }
    inFlight = true;
    ui.setLoading(true);
    const result = await NS.bridge.fetchData(mid, !!force);
    ui.setLoading(false);
    inFlight = false;

    if (!result || !result.ok) {
      ui.showError((result && result.error) || "未知错误");
      return;
    }
    latest = result.data;
    ui.renderData(latest, !!result.stale, !!result.cached);
  }

  ui.setRefreshHandler(refresh);
  // 永久自动刷新：不提供开关，加载后即启动定时器，展开/收起都不影响。
  // 页面不可见时跳过，避免后台标签页无意义地请求。
  ui.onExpand(() => {
    if (!latest) refresh(false);
  });

  function startAuto() {
    if (autoTimer) return;
    autoTimer = setInterval(() => {
      if (document.visibilityState === "visible") refresh(false);
    }, 15000);
  }

  // 原生全屏 / 网页伪全屏时普通 DOM 会被盖住，必须把悬浮层挂进当前覆盖层内部。
  NS.adapter.watchDom((result) => ui.remount(result));
  ui.remount(NS.adapter.findOverlayHost());

  // 启动即拉取一次数据并开启永久自动刷新（无需用户展开面板）
  refresh(false);
  startAuto();

  // 工具栏图标点击 -> 后台转发到本标签页强制刷新
  chrome.runtime.onMessage.addListener((message) => {
    if (message && message.type === "NBA_REFRESH") refresh(!!message.force);
  });

  // 诊断入口：只输出结构与计数，不输出任何球员数据内容
  window.__NBA_LIVE_DIAGNOSE__ = function () {
    return {
      mid: mid || "(未识别)",
      expanded: ui.isExpanded(),
      hasData: !!latest,
      players: latest ? latest.sides.left.length + latest.sides.right.length : 0,
      mountedTo: ui.mountedTo(),
      fullscreenElement: NS.adapter.nativeFullscreenElement()
        ? NS.adapter.nativeFullscreenElement().tagName
        : "none",
      autoRefresh: true,
    };
  };
})();
