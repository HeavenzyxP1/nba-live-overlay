/**
 * 腾讯体育 NBA 数据适配层 —— 运行在扩展源（service worker）
 *
 * 为什么放在 SW 而不是 content script：
 *   1) matchweb.sports.qq.com 的响应不带 Access-Control-Allow-Origin，
 *      content script 以页面源 fetch 会被浏览器 CORS 拦截；
 *      SW 运行在 chrome-extension:// 源，声明 host_permissions 后不受该限制。
 *   2) SW 无 DOM，正好只负责「取数 + 归一化」这一件事。
 *
 * 站点改版重验点（实测自 2026-12-13 快照）：
 *   - 接口路径 /kbs/matchStat 与 mid 拼接格式；
 *   - row 数组下标（见 FIELD_INDEX），由 data.playerStats.left[].head 反推；
 *   - 若接口改成 head 与 row 一一对齐的新结构，只需改本文件，UI 零改动。
 */

const API_ENDPOINT = "https://matchweb.sports.qq.com/kbs/matchStat";
const REQUEST_TIMEOUT_MS = 12000;

// head: ["号码/球员","时间","得分","篮板","助攻","投篮","三分","罚球","抢断","盖帽","失误","犯规","+/-"]
// row 里「号码/球员」被拆成两列，所以 row 比 head 多一项。
const FIELD_INDEX = Object.freeze({
  number: 0,
  name: 1,
  minutes: 2,
  points: 3,
  rebounds: 4,
  assists: 5,
  fg: 6,
  three: 7,
  ft: 8,
  steals: 9,
  blocks: 10,
  turnovers: 11,
  fouls: 12,
  plusMinus: 13,
});

/**
 * 把 "9/21" 解析成 { label, value, made, attempted }；0 出手显示 "—"。
 * made / attempted 供 UI 在「0 命中」时按出手数判断标红（命中率为 0 时百分比无意义）。
 */
function parseFraction(text) {
  const empty = { label: "—", value: 0, made: 0, attempted: 0 };
  if (typeof text !== "string") return empty;
  const matched = text.match(/^\s*(\d+)\s*\/\s*(\d+)\s*$/);
  if (!matched) return empty;
  const made = Number(matched[1]);
  const attempted = Number(matched[2]);
  if (attempted <= 0) return { label: "—", value: 0, made, attempted };
  const value = (made / attempted) * 100;
  return {
    label: value.toFixed(1) + "%",
    value: Math.round(value * 10) / 10,
    made,
    attempted,
  };
}

function toNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function normalizePlayer(raw) {
  const row = Array.isArray(raw?.row) ? raw.row : [];
  const fg = parseFraction(row[FIELD_INDEX.fg]);
  const three = parseFraction(row[FIELD_INDEX.three]);
  return {
    number: String(row[FIELD_INDEX.number] ?? ""),
    name: String(row[FIELD_INDEX.name] ?? "—"),
    minutes: String(row[FIELD_INDEX.minutes] ?? ""),
    points: toNumber(row[FIELD_INDEX.points]),
    rebounds: toNumber(row[FIELD_INDEX.rebounds]),
    assists: toNumber(row[FIELD_INDEX.assists]),
    steals: toNumber(row[FIELD_INDEX.steals]),
    blocks: toNumber(row[FIELD_INDEX.blocks]),
    turnovers: toNumber(row[FIELD_INDEX.turnovers]),
    fouls: toNumber(row[FIELD_INDEX.fouls]),
    fgText: String(row[FIELD_INDEX.fg] ?? "—"),
    fgPct: fg.label,
    fgValue: fg.value,
    fgMade: fg.made,
    fgAttempted: fg.attempted,
    threeText: String(row[FIELD_INDEX.three] ?? "—"),
    threeValue: three.value,
    threeMade: three.made,
    threeAttempted: three.attempted,
    ftText: String(row[FIELD_INDEX.ft] ?? "—"),
    plusMinus: String(row[FIELD_INDEX.plusMinus] ?? ""),
    position: String(raw?.pos ?? ""),
    avatar: String(raw?.pic ?? ""),
    playerId: String(raw?.playerId ?? ""),
  };
}

function normalizeSide(rawPlayers) {
  if (!Array.isArray(rawPlayers)) return [];
  // 数组首项可能是 { head: [...] } 表头，用 row 是否达标过滤掉。
  return rawPlayers
    .filter((item) => item && Array.isArray(item.row) && item.row.length > FIELD_INDEX.plusMinus)
    .map(normalizePlayer);
}

/**
 * 直播页 URL 里的 mid 有两种形态：
 *   - "100000:55068833"（kbsweb/game.htm?mid=...）
 *   - 纯数字（nba.stats.qq.com/nbascore/?mid=10042400203）
 * 逐个尝试，取第一个真正返回球员数据的。
 */
function buildMidCandidates(rawMid) {
  const value = String(rawMid ?? "").trim();
  if (!value) return [];
  if (value.includes(":")) return [value];
  if (/^\d+$/.test(value)) {
    const candidates = [];
    if (value.length > 8) candidates.push("100000:" + value.slice(-8));
    candidates.push("100000:" + value, value);
    return Array.from(new Set(candidates));
  }
  return [value];
}

async function requestOnce(mid) {
  const url = API_ENDPOINT + "?mid=" + encodeURIComponent(mid);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      cache: "no-store",
      signal: controller.signal,
      credentials: "omit", // 不携带任何 Cookie，符合隐私边界
    });
    if (!response.ok) throw new Error("接口 HTTP " + response.status);
    const json = await response.json();
    if (json?.code !== 0) throw new Error(json?.msg || "接口返回 code=" + json?.code);
    return json?.data || null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * @returns {Promise<{mid, match, sides, fetchedAt}>}
 */
export async function fetchBoxScore(rawMid) {
  const candidates = buildMidCandidates(rawMid);
  if (candidates.length === 0) throw new Error("未能从当前页面解析比赛 ID（mid）");

  let data = null;
  let matchedMid = "";
  let lastError = null;

  for (const mid of candidates) {
    try {
      const result = await requestOnce(mid);
      if (result?.playerStats) {
        data = result;
        matchedMid = mid;
        break;
      }
      lastError = new Error("接口未返回球员数据（比赛可能尚未开始或无统计）");
    } catch (error) {
      lastError = error;
    }
  }

  if (!data) throw lastError || new Error("接口未返回球员数据");

  const info = data.teamInfo || {};
  const left = normalizeSide(data.playerStats.left);
  const right = normalizeSide(data.playerStats.right);
  if (left.length === 0 && right.length === 0) {
    throw new Error("球员数据为空（比赛可能尚未开始）");
  }

  return {
    mid: matchedMid,
    match: {
      leftName: info.leftName || "主队",
      rightName: info.rightName || "客队",
      leftScore: info.leftGoal ?? "—",
      rightScore: info.rightGoal ?? "—",
      leftBadge: info.leftBadge || "",
      rightBadge: info.rightBadge || "",
      period: info.quarterDesc || info.livePeriod || "",
    },
    sides: { left, right },
    fetchedAt: Date.now(),
  };
}
