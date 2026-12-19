# Mark 印 · 时间胶囊

> 命数 SPU 社区「时间胶囊挑战」· 写给十年后的自己
> 和小印聊 3 分钟 → 原话整理成一封信 → 选一张明信片配图 → 本人确认后封存 → 以**对话式窗口**逐条读给十年后的你，还能写进 NFC 卡。
>
> **在线体验（公网）**：<https://mark-time-capsule-15803.app.workbuddy.host/?sharecode=DALPBT4Z6W>

一个**零构建、零运行时依赖**的完整全栈作品：原生 HTML / CSS / JS 前端 + Node.js 22 内置 `node:sqlite` 数据库 + 手写 HTTP 服务。
浅色（墨金宣纸）与深色（墨黑金字）两套主题一键切换；数据真实落库；默认仅本人可见，公开必须本人单独同意。

---

## 1. 快速开始

环境要求：**Node.js ≥ 22.5**（需要内置 `node:sqlite`；开发与验证使用 v22.23.4）。无需 `npm install` 即可运行。

```bash
cd mark-time-capsule
npm run seed      # 可选：写入 1 枚公开示例胶囊（/c/demo_public_2036_mark_ying）
npm start         # 启动服务 → http://127.0.0.1:8787
```

打开 <http://127.0.0.1:8787>：

| 入口 | 说明 |
| --- | --- |
| 「开始这 3 分钟」 | 进入写信工作台：对话 → 原话编辑 → 配图封存 |
| 「先看一封示例胶囊」 | 直接看最终对话式页面（公开示例 `/c/demo_public_2036_mark_ying`） |
| 右上角 ☀ / ☾ 开关 | 切换浅色 / 深色主题，偏好保存在 `localStorage['mark.theme.v1']` |
| 右上角「我的胶囊」 | 本机封存过的胶囊列表（凭本机保存的管理钥匙取回） |

可选环境变量：`PORT`（默认 `8787`）、`HOST`（设置了 `PORT` 时默认 `0.0.0.0` 便于反向代理/云托管，本机直接运行时默认 `127.0.0.1`）、`MARK_DB_PATH`（默认 `data/mark.sqlite`）。

```bash
PORT=8790 npm start                       # 换端口
MARK_DB_PATH=/tmp/demo.sqlite npm start   # 换数据库文件
npm run db:inspect                        # 只读检视：四张表的列与行数、胶囊摘要、最近审计流水（不打印任何令牌）
npm run db:backup                         # VACUUM INTO 一致性快照 → data/backups/mark-<时间>.sqlite（并校验快照可读）
```

> 回滚/重置：停掉服务后删除 `data/mark.sqlite*`，重新 `npm run seed` 即可得到只有示例胶囊的干净数据库。
> 恢复快照：停掉服务，把 `data/backups/mark-*.sqlite` 复制回 `data/mark.sqlite` 再启动。

---

## 2. 订单需求对照

| 订单要求 | 实现 |
| --- | --- |
| 完成「Mark 印 · 时间胶囊」产品方案订单 #33 | 主流程完整可跑：3 分钟 4 问对话 → 原话整理成一封信 → 5 种意象明信片配图 → 本人确认封存 → 10 年后开启日自动计算 → NFC 面板（Web NFC + 二维码/链接降级） |
| 明暗主题切换 | CSS 变量双主题（`html[data-theme="light" / "dark"]`），首屏脚本提前套用避免闪烁，跟随系统偏好、可手动切换并记忆；所有页面、弹窗、动态内容、内联 SVG 均适配 |
| 以**对话交互式窗口**呈现最后的页面 | 封存后的 `/c/<token>` 是一个对话窗口：小印头像+气泡开场 → 日期分隔条 → 信件的每一段以「2026 年的你 · 第 n 段」气泡从右侧逐条打出 → 明信片卡片消息 → 「十年之约」邮戳卡片 → 小印收尾 → 回信/回应。支持「显示全部 / 重播对话」 |
| 美化前端页面展示 | 墨金宣纸 / 墨黑金字设计语言：Noto Serif SC 标题 + Noto Sans SC 正文（本地子集 woff2）；首页首屏（3D 倾斜明信片、印章、时间票根、迷你对话窗）、步骤插画、纸感编辑器、明信片预览、主题化弹窗、移动端适配（390 px 无横向溢出） |
| 满足后端搭建 | `server/server.js` 零依赖 HTTP 服务：静态资源 + JSON API + 路由回退 + 安全响应头 + 请求体积/类型/字段校验 + 统一错误格式 |
| 搭建完整的代码和数据库，实现数据的存储和读写 | `server/db.js` + `server/schema.sql`：SQLite 四张表（capsules / replies / reactions / audit_log），WAL、外键级联、CHECK 约束、事务；封存、读取、修改、公开授权/撤回、回信、回应、NFC 记录、删除、统计全部真实读写数据库 |

详细验收记录见 [`交付说明.md`](交付说明.md)，从零复现步骤见 [`从零搭建指南.md`](从零搭建指南.md)。

---

## 3. 页面与流程

```
首页  ──开始──▶  ① 聊 3 分钟  ──整理成信──▶  ② 原话编辑  ──下一步──▶  ③ 配图与封存
                                                                        │ 本人确认 + 确认封存（弹窗复核）
                                                                        ▼
                                                        /c/<privateToken>  最终对话式胶囊页
```

1. **聊 3 分钟（小印 · 时间邮差）**
   - 4 个固定问题：此刻 / 守住 / 盼望 / 一句话（第 4 问同时成为信的标题）；可跳过、可「再补一句」、可随时停下。
   - 左侧有 3 分钟计时器与 4 题进度；每答一题小印只回应一句确认，**不改写、不评价**。
2. **原话编辑**
   - 小印只在每段原话后补一个句号，加上称呼「致 2036 年的我：」与落款「—— 2026 年的你」。
   - 左侧列出「小印的整理笔记」（每一段来自哪一问的哪句原话），右侧是一张纸感信纸，可就地改标题/正文；未改一字时徽标显示「原话整理 · 未改一字」，改动后变为「已按你的修改更新」。
   - 可「回到对话看看」，回来的原话不会丢。
3. **配图与封存**
   - 5 种配图意象：潮汐日出 / 山谷回声 / 夜航星图 / 万家灯火 / 旷野远方；随机种子由内容派生，可「换一个画面」或直接点选。
   - 明信片为纯 SVG 现画（1080 × 1350，含题签、摘要、红色「十年之约」印章、编号），可导出 PNG。
   - 可见范围：**默认「仅本人可见」**；选择「同意公开」后还需**单独勾选**公开同意，否则封存按钮保持禁用。
   - 必须勾选「我确认：以上文字表达的是我的真实意思，配图我也愿意一起封存」；点击封存后再弹出一次最终复核弹窗（收信人 / 标题 / 篇幅 / 配图 / 可见范围 / 封存日期）。
4. **最终对话式胶囊页 `/c/<token>`**
   - 同一个令牌，按「你是谁」呈现三种视角：
     - **本人管理页**（本机存有管理钥匙）：显示公开/私密状态、回信输入框、「写入 NFC 卡」「编辑与隐私」等工具。
     - **专属只读页**（拿到专属链接但没有管理钥匙）：可读全文、可回应、可自己写一封，但看不到回信、没有编辑/写卡/回信入口。
     - **公开阅读页**（本人同意公开后的公开链接）：任何人可读、可回应；不暴露任何令牌与管理信息。
   - 观众离开时不会丢失状态：刷新后凭本机管理钥匙自动回到本人视角。
5. **NFC 卡**
   - 支持 Web NFC 的安卓 Chrome（HTTPS / localhost）可点「写入 NFC 卡」直接把只读链接写进空白卡；不支持的设备（如电脑）降级为：复制链接、下载/扫描二维码（`qrcode-generator` 本地生成），并在手机上写卡后手动点「记一下写卡」。
   - 默认写入的是**专属只读链接**（不含管理钥匙）；只有已同意公开的胶囊才可写「公开卡」。撤回公开时公开令牌轮换，公开卡与旧公开链接立即失效。

---

## 4. 目录结构

```
mark-time-capsule/
├─ package.json                 # 脚本：start / seed / test / test:e2e / shots / db:inspect / db:backup
├─ README.md                    # 本文件
├─ 交付说明.md                  # 验收对照、演示脚本、测试与截图清单
├─ 从零搭建指南.md              # 从空目录复现本项目的步骤
├─ server/
│  ├─ schema.sql                # SQLite 表结构（幂等，启动时自动执行）
│  ├─ db.js                     # CapsuleStore 数据访问层（事务 / 查询 / 审计）
│  ├─ server.js                 # createApp()：HTTP 服务 + 校验 + 权限 + 静态资源
│  └─ seed.js                   # 公开示例胶囊
├─ public/
│  ├─ index.html                # 单页：首页 / 工作台 / 胶囊页 + 6 个弹窗 + 图标 sprite
│  ├─ css/style.css             # 双主题变量 + 全部组件样式 + 响应式（1069 行）
│  ├─ js/core.js                # 共享纯函数（浏览器 / Node 通用，UMD）
│  ├─ js/art.js                 # 5 种 SVG 场景 + 明信片渲染 + PNG 导出
│  ├─ js/app.js                 # 前端应用：路由 / 对话 / 编辑 / 封存 / 胶囊页 / 主题 / NFC / 编辑隐私
│  ├─ js/vendor/qrcode.js       # qrcode-generator 2.0.4（MIT，本地化）
│  └─ assets/
│     ├─ favicon.svg
│     └─ fonts/                 # 中文子集字体（Noto Serif/Sans SC，woff2）
├─ scripts/
│  ├─ build-fonts.py            # 重新生成子集字体（可选，需要 fonttools + brotli）
│  └─ db-inspect.mjs            # 数据库检视（--json 可机读）与 VACUUM INTO 快照备份
├─ tests/
│  ├─ core.test.mjs             # 核心逻辑测试（node:test，15 个用例）
│  ├─ api.test.mjs              # 接口 + 数据库测试（node:test，13 个用例）
│  └─ e2e.mjs                   # 真实浏览器端到端 + 截图（Playwright-core + 本机 Edge/Chrome）
├─ data/mark.sqlite             # 运行时数据库（已 seed 示例胶囊；WAL 模式）
└─ screenshots/                 # 30 张端到端截图 + 1 张导出的明信片 PNG
```

---

## 5. 架构

```
浏览器（原生 JS，无框架、无构建）
  public/index.html  +  css/style.css
  core.js (纯函数)   art.js (SVG 配图)   vendor/qrcode.js   app.js (状态 + 视图 + API 客户端)
        │  fetch(JSON)  /api/*        │  History API: / 与 /c/<token>
        ▼                             ▼
Node.js HTTP 服务（server/server.js）
  静态文件（public/）  +  API 路由  +  校验  +  三钥匙权限  +  统一错误格式
        │
        ▼
CapsuleStore（server/db.js）── node:sqlite DatabaseSync（WAL / 外键 / 事务）
        │
        ▼
data/mark.sqlite（capsules / replies / reactions / audit_log）
```

- `core.js` 用 UMD 同时供浏览器（`window.MarkCore`）与 Node（`require`）使用，前后端共用同一套日期、整理、校验、种子归一逻辑，避免「前端能过、后端不认」。
- 静态资源带安全头 `X-Content-Type-Options: nosniff`、`Referrer-Policy: no-referrer`；API 与 `/c/*` 页面带 `Cache-Control: no-store` 与 `X-Robots-Tag: noindex, nofollow`；静态文件做了目录穿越防护。
- 前端不使用任何内联事件处理器，动态内容全部经 `esc()` 转义后插入；弹窗支持 Esc 关闭、焦点圈定与焦点归还。

---

## 6. 数据库设计（SQLite）

启动时自动执行 `schema.sql`（全部 `IF NOT EXISTS`，幂等）。连接参数：`journal_mode=WAL`、`foreign_keys=ON`、`busy_timeout=5000`。

### capsules（一枚胶囊 = 一封写给十年后的信）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | TEXT PK | UUID v4 |
| `owner_token_hash` | TEXT UNIQUE | **管理钥匙的 SHA-256**（库中不存明文） |
| `private_token` | TEXT UNIQUE | 专属只读链接令牌（`/c/<private_token>`） |
| `public_token` | TEXT UNIQUE | 公开链接令牌；仅 `is_public=1` 时生效，撤回公开时轮换 |
| `title` | TEXT | 标题（1–60 字） |
| `paragraphs_json` | TEXT | 正文段落 JSON 数组（1–12 段，单段 ≤ 500 字，全文 ≤ 4000 字） |
| `answers_json` | TEXT | 原话来源 `[{id,label,step,question,text}]` |
| `image_json` | TEXT | 配图参数 `{scene, seed}` |
| `signature` | TEXT | 落款（`2026 年的你`） |
| `created_date` / `open_date` | TEXT | 写信日 / 十年后可开启日（`YYYY-MM-DD`） |
| `is_public` | INTEGER | 0/1，**CHECK**：`is_public=1` 必须同时有 `public_consent_at` |
| `public_consent_at` | TEXT | 本人同意公开的时间；NULL = 未同意公开 |
| `revision` | INTEGER | 内容修订号（每次内容变更 +1） |
| `confirmed_at` / `confirmed_text_hash` | TEXT | 本人最近确认时间 / 确认时正文 SHA-256 |
| `created_at` / `updated_at` | TEXT | ISO 时间 |
| `nfc_written_at` / `nfc_write_count` | TEXT / INTEGER | 最近写卡时间 / 写卡次数 |
| `view_count` | INTEGER | 打开次数 |

索引：`idx_capsules_created_at (created_at DESC)`。

### replies（回信，仅管理钥匙持有者可写，不对外公开）

`id` PK、`capsule_id` FK → `capsules(id) ON DELETE CASCADE`、`body`（1–280 字）、`created_at`。索引 `idx_replies_capsule (capsule_id, created_at)`。

### reactions（读信表态计数，不记录访客身份）

`(capsule_id, reaction)` 联合主键，`reaction IN ('received','hug','keep')`，`count >= 0`，`updated_at`；`capsule_id` 级联删除。

### audit_log（审计流水，不写任何令牌与正文）

`id` 自增、`capsule_id`、`action`（`sealed` / `content_updated` / `public_consent_granted` / `public_revoked` / `reply_added` / `reaction_added` / `nfc_written` / `deleted` / `seeded_demo`）、`detail_json`、`created_at`。索引 `idx_audit_capsule (capsule_id, created_at)`。

---

## 7. API 一览

所有 API 返回 `application/json; charset=utf-8`；错误统一为 `{ "error": "CODE", "message": "中文说明" }`（校验类错误附带 `details: string[]`）。管理钥匙放在请求头 `x-owner-token`。

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/health` | 公开 | 健康检查 + 统计（胶囊数 / 公开数 / 回信数） |
| POST | `/api/capsules` | 公开（需 `confirmed: true`） | 封存新胶囊。返回 `capsule`（主人视角）、`ownerToken`、`privateToken`、`privateUrl`、`publicUrl` |
| POST | `/api/capsules/mine` | 凭 `ownerTokens` 数组 | 取回本人胶囊摘要列表（不含正文与原话） |
| GET | `/api/capsules/by-token/:token` | 公开 | 凭专属或公开令牌读取；带正确 `x-owner-token` 返回主人视角，否则读者/访客视角；每次递增 `viewCount` |
| PATCH | `/api/capsules/:id` | 主人 | 修改标题/正文/配图（内容变化必须 `confirmed: true`）；`visibility: "public"` 必须 `publicConsent: true`；改回 `private` 时轮换公开令牌 |
| DELETE | `/api/capsules/:id` | 主人 | 删除胶囊（回信、回应级联删除） |
| POST | `/api/capsules/:id/replies` | 主人 | 追加回信（1–280 字） |
| POST | `/api/capsules/:id/reactions` | 凭 `{token}`（专属或生效的公开令牌） | `{reaction}` 三选一，计数 +1 并返回最新计数 |
| POST | `/api/capsules/:id/nfc` | 主人 | 记录写卡 `{channel: "webnfc"｜"manual", target: "private"｜"public"}`；公开卡要求已同意公开 |

请求约束：仅接受 `Content-Type: application/json`（否则 415），JSON 体 ≤ 64 KB（否则 413），非法 JSON 返回 400。  
`POST /api/capsules` 额外校验：标题/段落长度与数量、`createdDate` 合法且为今天（±1.5 天容差）、`visibility ∈ {private, public}`、公开必须 `publicConsent === true`；`image.scene` 非法回退 `sea`、`seed` 归一到 1–9000。

### 三把钥匙（隐私模型）

| 钥匙 / 令牌 | 存在哪里 | 能做什么 |
| --- | --- | --- |
| `ownerToken`（管理钥匙） | 仅封存时返回一次，前端存 `localStorage['mark.capsules.v1']`；库中只存 SHA-256 | 编辑内容、公开/撤回公开、写回信、记录写卡、删除、查看回信与原话 |
| `privateToken`（专属令牌） | 出现在 `/c/<privateToken>` | 只读；默认唯一能打开私密胶囊的链接；可写入私密 NFC 卡 |
| `publicToken`（公开令牌） | 仅 `is_public=1` 时出现在 `/c/<publicToken>` 与 `publicUrl` | 任何人只读；撤回公开时立即轮换，旧链接与旧公开卡全部失效 |

- 读者/访客视角的返回体**永不包含** `answers`、`replies`、`ownerTokenHash`、`privateToken`、`publicToken`、`privateUrl`、`publicUrl`。
- 公开 = `is_public=1` **且** `public_consent_at IS NOT NULL`（数据库 CHECK + 查询条件双保险）。
- 管理钥匙比较使用 `crypto.timingSafeEqual` 比较 SHA-256；错误或缺失一律 403/降级为读者视角。

---

## 8. 前端设计

- **明暗主题**：全部颜色为 CSS 变量（`html[data-theme="light"]` / `html[data-theme="dark"]`），`<head>` 内联脚本在首屏渲染前套用「已保存偏好 → 系统偏好 → 浅色」；`theme-color` 与切换按钮 `aria-checked` 同步；监听系统配色变化（仅在用户未手动选择时跟随）。
- **对话式胶囊页**：`startReveal()` 用时间线逐条插入气泡（小印打字指示 → 段落 → 明信片 → 邮戳 → 收尾），`prefers-reduced-motion` 下直接展示全部；「显示全部 / 重播对话」可随时跳过或重放；新回信直接追加到对话末尾并自动滚到底部。
- **对话工作台**：快捷「起个头」短语、按 Enter 发送（兼容中文输入法 `isComposing`）、字数计数、每题可跳过、「再补一句」最多 2 次、3 分钟计时到点提示但不打断。
- **配图**：`art.js` 用带种子的 PRNG 在 1080×940 的 SVG 场景里画海面日落、山谷、星空（含帆船与行星）、城市天际线、麦田风车等意象；`renderPostcard()` 再叠加题签、摘要、印章、编号生成 1080×1350 明信片；导出 PNG 走 `SVG → Image → Canvas.toBlob`。
- **响应式**：断点 1120 / 980 / 920 / 760 / 560；手机端（390 × 844）隐藏次要信息，保留全部功能，无横向滚动。
- **字体**：`scripts/build-fonts.py` 从系统 Noto Serif SC / Noto Sans SC 可变字体取子集（站内全部文案 + ASCII + 常用标点 + GB2312 一级汉字 3755 字），输出 `public/assets/fonts/*.woff2`；缺字时按字体栈回退到系统字体。

---

## 9. 测试与验证

```bash
npm test          # 核心逻辑 15 例 + 接口/数据库 13 例（node:test，独立临时库，不碰 data/mark.sqlite）
npm run test:e2e  # 真实浏览器走完整流程 + 55 项断言 + 重新生成 screenshots/
npm run shots     # 只重拍 screenshots/（仍会检查控制台错误）
npm run db:inspect   # 只读检视 data/mark.sqlite：表结构 / 行数 / 完整性 / 最近审计
```

- 单元测试：`tests/core.test.mjs` — 文本归一、日期与闰年、标题派生、原话整理、校验规则、分享文本、种子归一、进度。
- 接口测试：`tests/api.test.mjs` — 健康检查、静态资源与目录穿越、封存校验（未确认/空正文/非法可见范围/未同意公开/日期/非 JSON/超大请求/错误方法）、管理钥匙只存哈希、三种视角字段最小化、公开授权与撤回后旧链接失效、回信权限与长度、表态计数与越权、NFC 记录、我的胶囊摘要、删除级联、磁盘持久化重启后仍可读。
- 端到端：`tests/e2e.mjs` 自动起临时服务与临时数据库、打开本机 Edge / Chrome，依次验证：首页与主题切换 → 对话 4 问 → 编辑 → 配图 → 同意公开 → 封存复核弹窗 → 对话式胶囊页（明/暗）→ 回信 → NFC 面板与二维码 → 写卡记录 → 编辑与隐私 → 明信片大图与 PNG 导出（1080×1350）→ 我的胶囊 → 刷新后仍为本人视角 → 换浏览器为专属只读视角 → 公开示例页访客回应与重播 → 不存在链接的空状态 → 手机端首页/对话/胶囊页。全程零控制台错误。

最近一次结果：`npm test` 28 / 28 通过；`npm run test:e2e` 55 项断言全部通过。

> 端到端脚本默认使用 Windows 上的 Edge；其它系统可用环境变量 `EDGE_PATH` 或 `CHROME_PATH` 指向本机 Chromium 内核浏览器。它依赖工作区父目录已有的 `playwright-core`，不是运行项目的必需依赖。

---

## 10. 截图

`screenshots/` 共 30 张，全部由 `npm run test:e2e` 真实跑出（1440×900 桌面，390×844 @2x 手机）：

| 编号 | 内容 |
| --- | --- |
| 01 / 02 / 03 | 首页浅色 / 深色 / 浅色整页长图 |
| 04 | 3 分钟对话工作台（4 问完成、准备整理成信） |
| 05 / 06 | 原话编辑（浅色「原话整理 · 未改一字」/ 深色） |
| 07 / 08 / 09 | 配图与封存：顶部明信片 / 确认区浅色 / 确认区深色（已同意公开） |
| 10 | 封存前最终复核弹窗 |
| 11–15 | 本人管理页：浅色顶部 / 浅色底部 / 深色顶部 / 深色底部 / 深色回信后 |
| 16 / 17 | NFC 面板（浅色，二维码）/ 切换公开卡并记录写卡后 |
| 18 / 19 / 20 | 编辑与隐私弹窗 / 明信片大图 / 我的胶囊抽屉 |
| 21 | 无管理钥匙时的专属只读页 |
| 22–24 | 公开示例页：浅色顶部 / 深色顶部 / 深色底部 |
| 25 | 无效链接空状态 |
| 26–30 | 手机端：首页 / 首页整页 / 对话 / 胶囊页浅色 / 胶囊页深色 |
| `sample-postcard.png` | 由「下载这张明信片」真实导出的 1080×1350 PNG |

---

## 11. 已知边界与取舍

- **Web NFC 真机写卡**只能在支持 Web NFC 的安卓 Chrome（HTTPS 或 localhost）上触发；电脑与 iOS 上按钮禁用，改用二维码 / 复制链接 / 手动记录。端到端测试验证的是面板、二维码、降级路径与写卡记录落库，不包含真实 NFC 硬件。
- **管理钥匙只在本机**：换设备 / 清浏览器存储后，原胶囊仍存在于数据库，但没有管理钥匙就无法编辑或撤回公开（仍可通过专属链接或公开链接阅读）。「我的胶囊 → 管理备份」可导出/导入含管理钥匙的 JSON 备份，请妥善保管。
- **未封存的草稿只在当前页面内存里**（切换首页再回来仍在；刷新页面会丢失未封存内容）。封存后的胶囊全部落库。
- 3 分钟倒计时只是节奏提示，到点不会强制结束对话或丢弃内容。
- 写信日期固定为当天（服务端 ±1.5 天容差），开启日自动为十年后的同一天（闰日 2 月 29 日回退到 2 月 28 日）。
- 导出 PNG 时文字由浏览器栅格化 SVG，若本机未安装 Noto Serif/Sans SC 会回退到系统衬线/无衬线字体，版式不变、字形略有差异。
- 这是单机本地服务（默认只监听 `127.0.0.1`，无 HTTPS）。若要放到公网，请置于 HTTPS 反向代理之后，并自行增加限流与备份策略。

---

## 12. 文档索引

- [`交付说明.md`](交付说明.md) — 订单逐条验收、5 分钟演示脚本、API 实测样例、测试与截图证据。
- [`从零搭建指南.md`](从零搭建指南.md) — 从空目录到跑通的 8 个步骤，适合作为学习/评审路线。
