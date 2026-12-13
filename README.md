# NBA 直播球员数据悬浮面板（Chrome MV3）

在腾讯体育 NBA 比赛直播页叠加一个可拖拽的小悬浮球；点击后平滑展开为深色磨砂玻璃面板，展示双方球员的上场时间 / 得分 / 篮板 / 助攻 / 抢断 / 盖帽 / 犯规 / 失误 / 投篮几中几 / 三分几中几。原生全屏或网页伪全屏下依然可见。

![面板效果预览](preview.png)

## 目录结构

```
nba-live-overlay/
├── manifest.json                     # MV3 配置：权限、host 权限、页面匹配
├── README.md
├── icons/
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
└── src/
    ├── background/
    │   ├── service-worker.js         # 消息分发、10 秒去重缓存、失败 stale 兜底
    │   └── data-source.js            # 腾讯体育接口适配层：取数 + 字段归一化
    └── content/
        ├── adapter.js                # 站点适配层：mid 解析、全屏承载层探测
        ├── bridge.js                 # content <-> SW 消息桥（含超时）
        ├── ui.js                     # Shadow DOM 悬浮球 / 面板 / 拖拽 / 样式
        └── main.js                   # 装配入口、自动刷新调度、诊断入口
```

## 字体

界面使用**系统默认中文黑体栈**，不内嵌任何字体文件，也不声明 `web_accessible_resources`：

```css
font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
```

- macOS 上为苹方，Windows 上为微软雅黑，各平台显示本机原生观感。
- 字重：标题与标签用 `600`，总计行与得分数字用 `700`，其余正文 `400`。
- 好处是扩展体积小（约 600KB）、无字体授权与分发问题。

## 加载与打包

1. 打开 `chrome://extensions`，开启「开发者模式」。
2. 点「加载已解压的扩展程序」，选择 `nba-live-overlay` 目录。
3. 打开一场腾讯体育 NBA 直播（地址含 `mid=`），页面右下区域附近出现悬浮球。
4. 需要 `.crx`：在同一页面点「打包扩展程序」，选中该目录与一个私钥文件即可生成。

### 已生成的打包产物

- `nba-live-overlay.crx`（工程目录同级，约 244 KB）—— 可直接分发的安装包。
- `nba-live-overlay.pem`（工程目录同级）—— 签名私钥，扩展 ID 为 `fiblgaplbfkckhlbmegeibdfjjbcglfh`。

> 后续更新打包**必须复用同一个 `.pem`**，否则扩展 ID 改变，已安装用户会被当作全新扩展。命令行打包示例：
> `chrome.exe --pack-extension=<扩展目录> --pack-extension-key=<pem 路径>`

## 权限与页面匹配

| 配置项 | 值 | 原因 |
|---|---|---|
| `permissions` | `[]` | 只用到 `runtime` / `action` / `tabs.sendMessage`，均无需显式权限 |
| `host_permissions` | `https://matchweb.sports.qq.com/*` | 数据接口。响应**不带 CORS 头**，必须由扩展源（SW）发起请求 |
| `content_scripts.matches` | `sports.qq.com/kbsweb/*`、`kbs/*`、`nba/*`、`kbs.sports.qq.com/*`、`nba.stats.qq.com/*` | 直播页与数据页；不写 `<all_urls>` |
| `run_at` / `all_frames` | `document_idle` / `false` | 避免 iframe 重复注入 |

## 数据读取逻辑

- 接口：`GET https://matchweb.sports.qq.com/kbs/matchStat?mid=<competitionId>:<matchId>`
- 比赛 ID 从当前页面地址栏 `mid` 参数解析；纯数字 mid 会尝试多种拼接形态。
- 球员数据在 `data.playerStats.left/right[].row`，字段下标集中在 `data-source.js` 的 `FIELD_INDEX`：

  `号码 / 姓名 / 时间 / 得分 / 篮板 / 助攻 / 投篮 / 三分 / 罚球 / 抢断 / 盖帽 / 失误 / 犯规 / +/-`

- 面板列：上场时间 / 得分 / 篮板 / 助攻 / 抢断 / 盖帽 / 犯规 / 失误 / 投篮（命中/出手，如 `9/21`）/ 三分（如 `4/9`）；不展示命中率百分比，直接给出几中几原始值。
- 着色规则（绿=好 / 红=差，0 出手不着色）：
  - 投篮：有命中按命中率（≥70% 绿、<25% 红）；**0 命中时按出手数，出手 >5 标红**、出手少中性。
  - 三分：有命中按命中率（≥60% 绿、<20% 红）；**0 命中时按出手数，出手 >4 标红**、出手少中性。
  - 篮板 / 助攻：**≥10 标绿**（两双门槛），仅球员行。
  - 犯规 >5、失误 >4 标红——**仅对球员行**；底部「统计」总计行的犯规/失误是全队累加，标红无意义，保持中性色。总计行另用分隔线与加粗和球员行区分。
- **选择器与字段映射实测自 2026-12-13 快照，腾讯体育改版后需重验 `data-source.js`。**

## 交互说明

- 悬浮球：按住拖拽；轻点（位移 < 4px）展开面板。
- 面板：按住顶部标题栏可拖拽；右上角 `⟳` 手动强制刷新；**没有收起按钮**，点击面板外任意位置即收起。
- 顶部标题 `NBA 球员数据` 右侧显示最近一次更新时间（如 `更新于 14:03:50`），页面底部不再有状态栏。
- **点击外部先收起，并吞掉这一次点击**：展开状态下点击面板以外任意位置，面板收起，且**这一次点击不会传给页面**（点视频不会暂停/播放），避免误触。
  实现分两条路径：
  - **播放器区域（关键）**：腾讯播放器跑在同源 `iframe`（`kbsweb/video-player.htm`）内，点击 iframe 时事件发生在它自己的文档里，主文档的 `document` 监听器根本收不到，`preventDefault`/`stopPropagation` 完全无效。因此改为**物理遮挡**：面板展开时在 `video`/`iframe` 区域之上铺一层透明遮罩（`.shield`，z-index 2147483000，低于 `.orb`），点击落在遮罩上，iframe 收不到；遮罩延后 250ms 才撤除，保证同一次手势的 `pointerup`/`click` 也不会穿透。
  - **其他区域**：document 级 `pointerdown` capture 阶段判定（`composedPath()` 正确处理 Shadow DOM 事件重定向），命中外部即 `setExpanded(false)` + `preventDefault`/`stopPropagation`，并开启 700ms 吞掉窗口拦截同一次手势的后续事件。
  面板内部点击不受影响；面板收起后遮罩与监听全部撤除，后续点击完全正常。遮罩位置在展开时按播放器 `getBoundingClientRect()` 计算，并在 `resize`/`scroll`/进出全屏时重算。
- 自动刷新**永久开启**（无开关）：页面可见时每 15 秒刷新一次，展开/收起都不影响；仅页面不可见时跳过。
- 失败时面板内显示错误原因与「重新加载」按钮；取数失败但存在 10 秒内缓存时，显示上一份数据并在标题旁提示「非最新 · 更新于 …」。

## 全屏为何能看见

原生全屏元素位于浏览器 top layer，普通 DOM 即使 `z-index` 拉满也会被盖住。本扩展监听 `fullscreenchange`/`resize`/DOM 变化，`adapter.js` 探测当前覆盖视口的层，把整个 Shadow host **移动挂载进去**。覆盖三种场景：

1. **原生全屏 · 容器元素**（腾讯 TxPlayer 的常见做法）：挂到 `fullscreenElement` 内部。
2. **原生全屏 · `<video>` 或 `<iframe>` 元素**（**腾讯体育的实际场景**）：播放器是同源 iframe `sports.qq.com/kbsweb/video-player.htm`，全屏时 `fullscreenElement` 就是这个 iframe。video/iframe 都是 replaced element，内部子节点不渲染、父容器又不在 top layer——把悬浮层挂进去会消失，这正是之前全屏失效的根因。此时用 `showModal()` 把承载 `<dialog>` 提升到 top layer 与全屏元素同层显示，dialog 透明且不拦截点击。
3. **网页伪全屏**（CSS `fixed` 铺满视口、不触发 Fullscreen API）：从视口多个采样点的命中栈里找覆盖 ≥85% 的深层定位容器，找不到再全量兜底遍历。

退出全屏时挂回 `document.body` 并销毁 dialog。为防 iframe 全屏时主文档收不到 `fullscreenchange`，额外加了 500ms 低频轮询兜底；宿主变化判定直接比较元素引用（不拼字符串，避免误判）。实测五种切换（容器全屏 / video 全屏 / iframe 全屏 / 深层伪全屏 / 退出）均验证挂载正确、面板可见。

![全屏效果预览](preview-fullscreen.png)

## 本地验收清单

1. 加载扩展无报错；打开直播页出现悬浮球。
2. 轻点悬浮球 → 平滑展开为圆角矩形面板，磨砂背景、文字清晰，两队 tab 可切换。
3. 拖动悬浮球到四个角落，不越界；展开后拖动标题栏同样生效。
4. 点击 `⟳` 数据刷新；断网后点刷新，应出现失败提示与重试按钮。
5. 进入视频全屏 → 面板仍在视频上方可见；退出全屏 → 回到页面正常层级。
6. 控制台执行 `__NBA_LIVE_DIAGNOSE__()`，确认 `mid`、`players` 计数、`fullscreenElement` 与 `mountedTo` 状态符合预期。
7. 禁用再启用扩展 / 刷新页面，确认无残留 DOM 与重复悬浮球。

调试位置：悬浮层在页面 DevTools 的隔离世界上下文；SW 在 `chrome://extensions` 的「Inspect views: service worker」中。

## 这个插件做不了什么 / 合规红线

- 只读取当前用户自己已在本机页面看到的比赛统计，不绕过登录墙、会员限制或付费 wall。
- 不读取或存储 Cookie、账号凭据；接口请求 `credentials: "omit"`。
- 不批量构造请求、不爬取历史赛程或他人数据，数据仅在本机内存中短暂缓存，不落盘、不上传。
- 不做比分预测、投注辅助等用途；数据仅供参考，以腾讯体育官方页面为准。
- 腾讯体育可能调整接口或页面结构，届时 `data-source.js` / `adapter.js` 需重新实测适配。
