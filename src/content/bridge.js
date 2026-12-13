/**
 * content <-> service worker 消息桥（隔离世界，不能用 ESM import）
 * 所有跨域取数必须在 SW 侧完成；这里只发消息、收结果、兜超时。
 */
(function () {
  const NS = (window.NBAF = window.NBAF || {});
  const TIMEOUT_MS = 16000;

  function fetchData(mid, force) {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (result) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(
          result && typeof result === "object"
            ? result
            : { ok: false, error: "扩展后台无响应，请重新加载扩展" }
        );
      };

      const timer = setTimeout(() => {
        finish({ ok: false, error: "请求超时，请检查网络或稍后重试" });
      }, TIMEOUT_MS);

      try {
        chrome.runtime.sendMessage({ type: "NBA_FETCH", mid: mid, force: !!force }, (response) => {
          if (chrome.runtime.lastError) {
            finish({ ok: false, error: chrome.runtime.lastError.message || "消息通道错误" });
            return;
          }
          finish(response);
        });
      } catch (error) {
        finish({ ok: false, error: String(error && error.message ? error.message : error) });
      }
    });
  }

  NS.bridge = { fetchData };
})();
