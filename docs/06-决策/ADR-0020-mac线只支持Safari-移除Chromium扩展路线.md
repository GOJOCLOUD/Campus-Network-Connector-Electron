# ADR-0020:mac 线只支持 Safari —— 移除 Chromium 扩展路线

- 状态:**已定**(用户 2026-10-26 明确指令:「我不想做扩展路线…现在的版本把 safari 以外的全部浏览器直接清除掉就行」)
- 日期:2026-10-26
- 相关:ADR-0001(用 Apple Events 注入而非 Safari 扩展)、ADR-0012(平台功能范围)、ADR-0017(扩展的两个根因,历史)
- 性质:**范围定稿**。mac 线的浏览器字体纠正能力 = **只有 Safari**。

---

## 背景

mac 线此前同时存在两条浏览器路线:

| 路线 | 形态 | 实际地位 |
| --- | --- | --- |
| Safari | 桌面程序用 Apple Events 注入守卫(ADR-0001) | ✅ 正式能力,用户零操作(一次性授权开关) |
| Chrome / Edge | 一份独立的 Chromium MV3 扩展,用户自己构建、自己加载 | ⚠️ **从来不是产品承诺** |

第 2 条为什么不算承诺(逐条可核实):

- **不进 mac 安装包**:`package.json` 的 `build.files` 排除了 `apps/`、`tests/`;`zipMac` 也不像 `zipWin` 那样带 `browser-extension/`。
- **桌面程序管不着它**:功能清单里 `chromium-repair` 是 `platforms: ['win32']`,mac 上**连 require 都不做**,界面上没有开关。
- **mac 上没有接管 Chrome 的通路**:产品代码里没有任何 CDP / 调试端口的连接(仓库里的 CDP 引用全在测试 harness,用 puppeteer 驱动测试用 Chrome)。
- **Windows 交付包里的扩展来自 Tauri 仓**:`tools/lab/package-deliverables.cjs` 的 `ensureChromiumExtension()` 在 **Tauri 仓**里构建扩展 ⇒ 本仓删掉扩展源码**不影响** Windows 交付包。

⇒ 它只是一个"顺带能用"的独立产物,却让 mac 版看上去支持所有浏览器 —— **口径不实**。

---

## 决策

**mac 线的浏览器字体纠正只支持 Safari。** Chrome / Edge / Brave 等其它浏览器在 mac 版**一律不适配**。

### 删除清单(2026-10-26,mac 分支)

| 类别 | 内容 |
| --- | --- |
| 源码 | `apps/chromium-extension/`(整目录) |
| 构建 | `tools/build.mjs` 的 `chromium` 目标(默认目标改为 `safari`) |
| 门禁 | `tools/verify/verify-chromium-extension.cjs`、`tools/verify/verify-extension-id.cjs` |
| 端到端 | `tests/e2e/copy-repair.test.ts`、`tests/e2e/harness.mjs` |
| 文档 | `docs/05-运维/安装指南-macOS-Chrome-Edge.md` |
| CI | 「Glyph grid + extension ID gates」并成栅格门禁;「Chromium extension build + e2e test」整步移除 |
| 脚本 | `package.json` 的 `test:e2e` |

### 保留不动(逐条有理由)

| 保留项 | 理由 |
| --- | --- |
| `packages/core/`、`packages/browser-adapters/` | **Safari 路线在用**:`build-vendor.mjs` 从 `browser-adapters/shared/src/page-guard.ts` 构建 `vendor/page-guard.js`,进安装包 |
| `vendor/` | 进安装包的注入产物 |
| `tools/verify/verify-glyph-grid.cjs` | 守的是**核心侧**常量(`packages/core/.../grid.ts` 的 `REFERENCE_GRID_SIZE` 与参考库栅格一致),与扩展无关 |
| `tests/e2e/server.mjs`、`tests/fixtures/` | 被 `tools/proto-*.mjs`、`tools/safari-*.mjs` 大量引用 |
| `apps/safari-extension/`、`tools/build.mjs` 的 `safari` 目标 | 属 Safari 侧(ADR-0001 已定不用它,留着不碍事) |

---

## 为什么不是「用 CDP / BiDi 覆盖其它浏览器」

判定轴只有三条:**① 用户零操作 ② 作用于用户日常浏览器实例 ③ 保留登录态**。

| 方案 | ① | ② | ③ | 结论 |
| --- | --- | --- | --- | --- |
| **Apple Events(Safari)** | ✅ | ✅ | ✅ | mac 上唯一三件套齐全 |
| CDP(桌面程序自起浏览器) | ✅ | ❌ | ⚠️ | 用户换窗口,登录态重置 |
| CDP autoConnect(Chrome 144+) | ❌ 每次点授权 | ✅ | ✅ | 要开开关 + 每次授权 + 常驻横幅 |
| WebDriver BiDi / WebDriver | ❌ | ❌ | ⚠️ | 会话制,同样换窗口 |
| 剪贴板层 | — | — | — | **结构上不成立**(页面禁复制 ⇒ OS 收不到内容;剪贴板也不带字体作用域) |

**能跨浏览器的协议都是会话制;能接管用户日常实例的通道只有 Apple Events,而它是 Safari 独占的特权。**
⇒ 在 mac 上"覆盖 Chrome/Edge"与"用户零操作 + 保留登录态"**不可兼得**。

> 完整调研(含 Chromium 源码与官方文档出处、Windows 侧候选方法对照)见容器层
> `docs/01-需求/调研-Windows与macOS的浏览器控制方法对照.md`。

---

## 影响

| 项 | 之前 | 之后 |
| --- | --- | --- |
| mac 版浏览器字体纠正 | Safari(桌面程序驱动)+ Chrome/Edge(需自行构建安装扩展) | **只有 Safari**(桌面程序驱动,一个开关) |
| 桌面程序界面 | 不变 | **不变**(本来就没有 Chrome/Edge 开关) |
| CI 门禁 | 扩展打包门禁 + 扩展 ID 门禁 + 扩展 e2e | 只剩**栅格门禁**(核心侧) |
| **CI 的端到端覆盖** | 扩展 e2e 证明"网页上复制出来是明文" | **没有**(见下) |
| win 线 | 扩展路线(win 分支自己的 ADR) | **不受影响** —— 两个分支各有一份,不互相回流 |

### ⚠️ 这次删除的真实代价

CI 里**不再有**任何"网页上复制出来是明文"的端到端用例:

- 被删的 `tests/e2e/copy-repair.test.ts` 是**唯一**在 CI 里的那条(真实 Chrome + 系统剪贴板);
- Safari 路线的真机端到端是 `tools/verify/verify-app-e2e.cjs` 与 `tools/lab/e2e-clipboard.cjs`,它们需要**真实登录的超星页面**,进不了 CI。

⇒ **补法(待授权)**:把 `npm test`(safari-repair 功能自测)接进 CI,至少守住产品侧逻辑;真机端到端仍靠本机脚本。
本 ADR 落地时**未**新增 CI 步骤(超出本次授权范围),记在这里备案。

---

## 验收

- [x] `apps/chromium-extension/` 不存在;`tools/build.mjs` 只剩 `safari` 目标;`npm run test:e2e` 已删
- [x] 全仓 grep "chromium-extension" 只剩三处**说明性**文字:本 ADR、`tools/build.mjs` 头部那句「已删除」说明、历史记录(`04-测试/测试与验收记录.md`、ADR-0017)
- [x] `dist-core/chromium/`(已删路线的旧构建产物)已从磁盘移除 —— 不留"看着还在"的残骸
- [x] CI YAML 可解析,步骤列表里没有扩展相关步骤
- [x] `npm run test:core` 与 `npm test`(Safari 功能自测)仍全绿
- [x] 容器层 `docs/05-运维/安装指南-macOS-Chrome-Edge.md` 同步删除,跨线文档口径一致
