/**
 * 「文档页」外壳 —— **指引页**与**用户协议**共用的这一套(2026-10-26)。
 *
 * ## 为什么抽出来
 *
 * 这两页都是「替换当前步骤内容区」的长文档页,踩的是**同一批坑**:
 *
 *   · 标题栏跟着正文一起滚走 ⇒ 滚到一半「返回」找不到了;
 *   · 正文一长,底部的按钮被顶到屏幕外(协议里「我同意」要滚很久才看得到);
 *   · 外层(Stepper 的内容区)**自己也在滚** ⇒ 出现**两条滚动条**,滚哪个都不对劲;
 *   · 协议正文是一坨 `whitespace-pre-wrap` 的纯文本 ⇒ markdown 标记(`#`/`##`/`-`)
 *     原样显示,标题和正文一样大,读不下去。
 *
 * 所以统一成**三段式**:
 *
 * | 段 | 行为 |
 * | --- | --- |
 * | 标题栏 | **固定**(标题 + 一句说明 + 「返回」) |
 * | 正文 | **唯一可滚的地方** |
 * | 操作栏 | **固定**(协议里是「拒绝 / 我同意」) |
 *
 * 滚动只发生在正文里 —— 外层内容区在有「内容替换」时不再自己滚
 * (见 `Stepper.jsx` 的 `contentOverride` 槽位)。
 *
 * ## 高度为什么写死 460px(而不是 vh)
 *
 * 两个 App 的窗口**不是一回事**,得分开说:
 *
 * · **Electron**:窗口**固定** 520×640(`main.js` 的 BrowserWindow 写死、
 *   `resizable: false`,而且全仓**没有任何**改窗口大小的调用)
 *   ⇒ 文档区能占多少是**可以算**的:
 *
 *   ```
 *   窗口高            640
 *     − 顶部 pt-10      40
 *     − 步骤圈那一行    96   (p-8 上下各 32 + 32px 的圈)
 *     − 底部 pb-2        8
 *     ────────────────────
 *     可用高度         495
 *   ```
 *
 *   取 **460**:留 35px 余量。
 *
 * · **Tauri**:窗口高度**跟着卡片走**(`src/tauri-bridge.js` 的 `fitWindow`
 *   → Rust 的 `window_fit_to_content`:窗口高度 = 卡片底边 + 16,最多到屏幕高)。
 *   这时「文档区**自己封顶**」才要紧 —— 定死 460px ⇒ 卡片底边 598
 *   ⇒ 窗口 **614px**。(改之前那版协议整段铺开,实测要 747px,笔记本屏幕装不下。)
 *
 * **为什么用 px 而不是 vh**:Tauri 的窗口高度由**内容**决定,
 * 文档区若写成 vh,就变成「窗口高(内容定) → vh → 文档区高 → 卡片高 → 窗口高」
 * 互相决定 —— 收敛点是个不好算的数,遇上「不许超过屏幕高度」的封顶还会来回抖。
 * 定死 px 才没有这个环;而且 px 的好处是**这个数字与窗口无关**,
 * 两个 App 的布局完全一样(界面层逐字照搬的前提,ADR-0013)。
 *
 * (实测:Electron 真实窗口 520×640 下文档区 top=137 / bottom=597,完整落在视口内;
 *  Tauri 侧卡片底边同样是 598 ⇒ 窗口 614px,本机屏幕 1080 装得下。)
 */
export default function DocPanel({
  testId,
  title,
  subtitle,
  onClose,
  children,
  footer,
}) {
  return (
    <div data-testid={testId} className="flex flex-col max-h-[460px]">
      {/* ① 标题栏:固定 */}
      <div
        data-testid={`${testId}-header`}
        className="shrink-0 flex items-start justify-between gap-4 pb-3 border-b border-gray-100"
      >
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-gray-900">{title}</h3>
          {subtitle ? (
            <p className="text-xs text-gray-500 mt-1 leading-relaxed">{subtitle}</p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="shrink-0 text-sm text-gray-500 hover:text-gray-700 px-2 py-1"
          aria-label="返回"
        >
          返回
        </button>
      </div>

      {/* ② 正文:唯一可滚的地方 */}
      <div data-testid={`${testId}-body`} className="flex-1 min-h-0 overflow-y-auto py-3 pr-1">
        {children}
      </div>

      {/* ③ 操作栏:固定 */}
      {footer ? (
        <div
          data-testid={`${testId}-footer`}
          className="shrink-0 pt-3 border-t border-gray-100"
        >
          {footer}
        </div>
      ) : null}
    </div>
  )
}
