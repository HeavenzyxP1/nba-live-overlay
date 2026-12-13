/**
 * Service Worker：扩展源取数 + 轻量缓存
 *
 * MV3 红线：SW 随时可能被回收，内存变量不能当唯一数据源。
 * 这里的 memoryCache 只用于 10 秒内的重复请求去重；失败时作为 stale 兜底，
 * 真正的状态在 content 侧由 UI 自己持有。
 */
import { fetchBoxScore } from "./data-source.js";

const CACHE_TTL_MS = 10000;
const memoryCache = new Map(); // mid -> { data, at }

function readCached(mid) {
  const hit = memoryCache.get(mid);
  if (!hit) return null;
  if (Date.now() - hit.at > CACHE_TTL_MS) return null;
  return hit.data;
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== "NBA_FETCH") return false;

  (async () => {
    const rawMid = String(message.mid || "");
    try {
      const cached = readCached(rawMid);
      if (cached && !message.force) {
        sendResponse({ ok: true, data: cached, cached: true });
        return;
      }
      const data = await fetchBoxScore(rawMid);
      memoryCache.set(rawMid, { data, at: Date.now() });
      sendResponse({ ok: true, data, cached: false });
    } catch (error) {
      // 取数失败时若有短暂缓存，回传旧数据并显式标记 stale，由 UI 提示「非最新」。
      const cached = readCached(rawMid);
      if (cached) {
        sendResponse({ ok: true, data: cached, stale: true, error: error?.message || String(error) });
      } else {
        sendResponse({ ok: false, error: error?.message || String(error) });
      }
    }
  })();

  return true; // 异步 sendResponse，必须保持消息通道打开
});

// 工具栏图标点击 = 强制刷新当前标签页面板
chrome.action.onClicked.addListener(async (tab) => {
  if (tab?.id == null) return;
  try {
    await chrome.tabs.sendMessage(tab.id, { type: "NBA_REFRESH", force: true });
  } catch (_) {
    // 当前标签页不是匹配站点，没有 content script 接收，忽略。
  }
});
