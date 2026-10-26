/**
 * 权限指引 —— **组件内呈现**的一段内容(不是黑底弹窗),走 `DocPanel` 那套三段式。
 *
 * ## 为什么要有它
 *
 * macOS 把「本软件需要的能力」散在**三个不同的地方**:
 *   · 系统设置 → 隐私与安全性 → 辅助功能
 *   · 系统设置 → 隐私与安全性 → 自动化
 *   · Safari 自己的「开发」菜单
 *
 * 以前这些路径是**散着写在界面文字里**的(错误提示后面跟一大串箭头),
 * 用户看到的是"一坨字",不知道该点哪儿、也不清楚不开会怎样。
 *
 * 现在:界面里只留**一个入口**(键盘面板的小问号),**讲解全部收在这个组件里**,
 * 每条权限写清三件事:**覆盖哪些功能 / 去哪儿开 / 不开会怎样**。
 *
 * ## 为什么是「组件内」而不是弹窗
 *
 * 2026-10-26 用户口径:「不要单独写一个黑底界面,很丑」。
 * 所以这里**不画遮罩、不另起一层浮层** —— 它直接**替换当前步骤的内容区**
 * (由 App.jsx 通过 Stepper 的 `contentOverride` 传进来),
 * 和别的步骤长得一样,看完点「返回」就回到原来的那一屏。
 *
 * ## 排版节奏(2026-10-26 用户口径:「丑死了,你不会留白吗?」)
 *
 * 和用户协议**同一套规矩**(两边都遵守「节 > 段 > 行」):
 *
 *   · 块与块之间 20px;块内「去哪���开 / 为什么需要」两组之间 16px;
 *   · 小标签(12px)与它下面的内容之间 8px —— 标签是**路标**,不是正文;
 *   · 正文 13px / 行高 1.75,块标题 14px 加粗 —— 标题比正文大一号;
 *   · 块内左右各 16px、上下各 12~16px,不把字贴到边框上。
 *
 * ## 事实依据（逐条可核，不是推断）
 *
 *   · **辅助功能** —— `mac-coregraphics/src/main.mm` 的 `requireAccessibility()`
 *     显式拦了三处:模拟点击 / 键入文本 / 发送按键。
 *     **「录制」两个 App 不一样**:Electron 用**主动** mouse tap
 *     (`kCGEventTapOptionDefault`)⇒ 需要辅助功能;
 *     Tauri 用 **ListenOnly** tap(`commands/native/recording.rs` 里明写
 *     「这一档不需要「辅助功能」权限…比 Electron 版少一道坎」)⇒ 不需要。
 *     所以这一条由调用方用 `recordingNeedsAccessibility` 传进来 —— 写死任何一个
 *     都会对另一个 App 说谎。
 *     缺权限时 macOS **静默丢弃**合成事件(命令返回成功,屏幕上什么都没发生)。
 *   · **自动化** —— Safari 复制修复靠 Apple Events(`do JavaScript`)控制 Safari,
 *     第一次会向系统索要「自动化」授权。
 *   · **Safari 的「允许来自 Apple Events 的 JavaScript」** ——
 *     `src/features/safari-repair/README.md`「首次使用需要的一次性授权」。
 *     Safari 默认禁止外部进程执行页面 JS,**这个开关只能用户自己勾**。
 *   · **不需要授权的** —— 输入源读取/切换走系统的输入源 API(TIS),
 *     不发合成事件,所以不经过「辅助功能」这道闸。
 *
 * ## 边界
 *
 *   · 只覆盖 **Safari**(mac 线的浏览器字体纠正只支持 Safari,见 ADR-0020)。
 *   · 本页面**不代改**任何系统隐私设置,只把人**送到**对应的设置页 ——
 *     改不改由用户决定(见 ADR-0021)。
 */
import DocPanel from '../components/DocPanel'

export default function PermissionGuide({
  accessibilityTrusted,
  recordingNeedsAccessibility,
  onOpenAccessibilitySettings,
  onOpenAutomationSettings,
  onOpenSafari,
  onClose,
}) {
  const trusted = accessibilityTrusted === true
  const unknown = accessibilityTrusted === null || accessibilityTrusted === undefined
  const statusText = unknown
    ? '正在确认状态'
    : trusted
      ? '已授权'
      : '未授权'
  const statusClass = unknown
    ? 'text-gray-500 bg-gray-100 border-gray-200'
    : trusted
      ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
      : 'text-red-700 bg-red-50 border-red-200'

  const openButton = (label, onClick) => (
    <button
      type="button"
      onClick={onClick}
      className="mt-3 bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium py-2 px-3.5 rounded-lg transition active:scale-95"
    >
      {label}
    </button>
  )

  // 「录制」到底算不算需要「辅助功能」,两个 App 的实现不一样,所以由调用方给:
  //   · Electron:录制用**主动** mouse tap(`CGEventTapOptionDefault`)⇒ 需要;
  //   · Tauri:  录制用 **ListenOnly** tap(`recording.rs` 里明写「不需要辅助功能权限」)⇒ 不需要。
  // 写死任何一个都会对另一个说谎,所以这里按实际实现分两处。
  const needsAcc = ['模拟点击', '键入文本与按键', '拼音自动键入']
  const noNeedsAcc = ['激活授权', '文件管理', '剪贴板直入（⌃⇧D）', '输入源读取与切换', 'keepalive']
  if (recordingNeedsAccessibility) {
    needsAcc.splice(3, 0, '录制')
  } else {
    noNeedsAcc.push('录制')
  }
  needsAcc.push('默认执行（回放）')

  return (
    <DocPanel
      testId="permission-guide"
      title="权限指引"
      subtitle="下面按功能列出「需要哪个授权、去哪儿开、不开会怎样」。这些都是一次性的开关,开过之后长期有效,不用每次都设。"
      onClose={onClose}
      footer={
        <p className="text-xs text-gray-500 leading-[1.7]">
          本软件<span className="font-medium text-gray-900">不会</span>替你修改系统的隐私设置,上面的按钮只是把你送到对应的设置页。
          浏览器只支持 <span className="font-medium text-gray-900">Safari</span>。
        </p>
      }
    >
      <div className="space-y-5">
        {/* ① 辅助功能 */}
        <section className="rounded-xl border border-gray-200 overflow-hidden">
          <div className="flex items-start justify-between gap-3 px-4 py-3 bg-gray-50">
            <div>
              <div data-testid="guide-block-title" className="text-[14px] font-semibold text-gray-900">辅助功能</div>
              <div className="text-xs text-gray-600 mt-1.5 leading-[1.6]">
                覆盖：{needsAcc.join(' · ')}
              </div>
            </div>
            <span className={`shrink-0 text-xs px-2 py-0.5 rounded-full border ${statusClass}`}>
              {statusText}
            </span>
          </div>
          <div data-testid="guide-block-body" className="px-4 py-4 space-y-4">
            <div>
              <div className="text-xs font-medium text-gray-500 mb-2">去哪儿开</div>
              <div className="text-[13px] text-gray-800 leading-[1.75]">
                系统设置 → 隐私与安全性 → 辅助功能 → 把「模拟输入」加进去并勾上
              </div>
              {openButton('打开系统设置', onOpenAccessibilitySettings)}
            </div>
            <div>
              <div className="text-xs font-medium text-gray-500 mb-2">为什么需要</div>
              <div className="text-[13px] text-gray-700 leading-[1.75]">
                这些功能靠<span className="font-medium text-gray-900">合成点击 / 合成按键</span>动作。没有这个授权时,
                macOS 会把事件<span className="font-medium text-gray-900">静默丢弃</span> —— 命令返回成功,屏幕上却什么都没发生,
                看起来就像「软件坏了」。改完请<span className="font-medium text-gray-900">重开本软件</span>再试。
              </div>
            </div>
          </div>
        </section>

        {/* ② Safari 复制修复需要的两个开关 */}
        <section className="rounded-xl border border-gray-200 overflow-hidden">
          <div className="px-4 py-3 bg-gray-50">
            <div data-testid="guide-block-title" className="text-[14px] font-semibold text-gray-900">
              Safari 复制修复（浏览器字体纠正 · 密文还原）
            </div>
            <div className="text-xs text-gray-600 mt-1.5 leading-[1.6]">
              这个功能要<span className="font-medium text-gray-900">两个</span>开关都打开
            </div>
          </div>

          <div data-testid="guide-block-body" className="px-4 py-4 space-y-5">
            <div className="border-l-2 border-gray-200 pl-4 space-y-3">
              <div className="text-[13px] font-medium text-gray-900">① macOS 的「自动化」授权</div>
              <div>
                <div className="text-xs font-medium text-gray-500 mb-2">去哪儿开</div>
                <div className="text-[13px] text-gray-800 leading-[1.75]">
                  系统设置 → 隐私与安全性 → 自动化 → 打开「模拟输入」下面的 Safari
                </div>
                {openButton('打开系统设置', onOpenAutomationSettings)}
              </div>
              <div>
                <div className="text-xs font-medium text-gray-500 mb-2">为什么需要</div>
                <div className="text-[13px] text-gray-700 leading-[1.75]">
                  本软件要通过 Apple Events 让 Safari 执行页面脚本。
                  macOS 第一次会弹窗要授权,点「允许」即可;没授权时注入会直接失败。
                </div>
              </div>
            </div>

            <div className="border-l-2 border-gray-200 pl-4 space-y-3">
              <div className="text-[13px] font-medium text-gray-900">
                ② Safari 的「允许来自 Apple Events 的 JavaScript」
              </div>
              <div>
                <div className="text-xs font-medium text-gray-500 mb-2">去哪儿开</div>
                <div className="text-[13px] text-gray-800 leading-[1.75]">
                  Safari → 设置 → 高级 → 勾选「显示网页开发者功能」
                  → 菜单栏「开发」→ 勾选「允许来自 Apple Events 的 JavaScript」
                </div>
                {openButton('打开 Safari（照上面四步点）', onOpenSafari)}
              </div>
              <div>
                <div className="text-xs font-medium text-gray-500 mb-2">为什么需要</div>
                <div className="text-[13px] text-gray-700 leading-[1.75]">
                  Safari 默认<span className="font-medium text-gray-900">禁止外部进程执行页面 JavaScript</span>,而字体还原必须读页面里的
                  字形和作用域 —— 这一步绕不过去。这个开关<span className="font-medium text-gray-900">只能你自己勾</span>,
                  本软件不会替你改系统的安全设置。没开时复制出来仍然是密文。
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ③ 不需要授权的 */}
        <section className="rounded-xl border border-gray-200 overflow-hidden">
          <div className="px-4 py-3 bg-gray-50">
            <div data-testid="guide-block-title" className="text-[14px] font-semibold text-gray-900">
              这些<span className="font-medium text-gray-900">不需要</span>任何授权
            </div>
          </div>
          <div data-testid="guide-block-body" className="px-4 py-4">
            <div className="text-[13px] text-gray-800 leading-[1.75]">
              {noNeedsAcc.join(' · ')}
            </div>
            <div className="text-xs text-gray-600 mt-2 leading-[1.6]">
              它们不通过合成事件,也不经过 Safari,系统不会向你索要权限。
            </div>
          </div>
        </section>
      </div>
    </DocPanel>
  )
}
