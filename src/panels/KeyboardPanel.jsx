/**
 * 第 4 步:键盘输入(拼音自动键入)+ 功能开关区。
 */
import FeatureToggles from './FeatureToggles'

export default function KeyboardPanel({
  name,
  onNameChange,
  onPinyinInput,
  onClearText,
  pinyinCountdown,
  message,
  featureList,
  featureStatus,
  onToggleFeature,
  showAccessibilityBadge,
  accessibilityTrusted,
  onOpenPermissionGuide,
}) {
  // 「辅助功能」授权状态:一个小问号就够,不做成占一整条的大横幅。
  // 红=还不能用(模拟点击/回放/键入发不出去),绿=可以用,灰=状态未知。
  // **Windows 没有「辅助功能」**(SendInput 不需要授权)→ 那边根本不显示这个小问号
  // (App.jsx 传的是 `showAccessibilityBadge: isMac`,Windows 上恒为 false)。
  //
  // 2026-10-26:小问号**不再直接跳系统设置**,改为打开「权限指引」小页面 ——
  // 那个页面把**所有**功能要的权限(辅助功能 / 自动化 / Safari 的开关)列在一起,
  // 讲解也都在那里,不在这个界面上写明文(见 ADR-0021)。
  const trusted = accessibilityTrusted === true
  const unknown = accessibilityTrusted === null || accessibilityTrusted === undefined
  const badgeClass = unknown
    ? 'text-gray-400 border-gray-300 bg-gray-50'
    : trusted
      ? 'text-emerald-600 border-emerald-300 bg-emerald-50'
      : 'text-red-600 border-red-300 bg-red-50'
  // 提示语保持短:详细说明在「权限指引」页里(颜色已表示辅助功能的状态)。
  const badgeTitle = '权限指引（点开看各功能需要哪些授权、去哪儿开）'

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <h2>键盘输入</h2>
        {showAccessibilityBadge !== false && (
          <button
            type="button"
            onClick={() => onOpenPermissionGuide?.()}
            title={badgeTitle}
            aria-label={badgeTitle}
            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold leading-none transition hover:opacity-80 ${badgeClass}`}
          >
            ?
          </button>
        )}
      </div>
      {<FeatureToggles featureList={featureList} featureStatus={featureStatus} onToggle={onToggleFeature} onOpenPermissionGuide={onOpenPermissionGuide} />}
      <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded px-3 py-2 mb-2">输入完成前不要尝试操作电脑，否则可能导致电脑死机（强制重启可以解决）</p>
      <div className="relative w-full mb-3">
        <textarea
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
          placeholder="输入要键入的内容（中英文均可）"
          className="bg-gray-100 text-gray-900 border border-gray-300 rounded px-3 py-2 w-full min-h-[2.5rem] resize-y pr-7"
          rows={3} style={{ resize: 'vertical' }} title="右下角可拖拽拉高"
        />
        <span className="absolute bottom-1.5 right-1.5 pointer-events-none text-gray-400 select-none" aria-hidden>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" className="opacity-70">
            <path d="M12 16l-4-4h3V8h2v4h3l-4 4z" />
          </svg>
        </span>
      </div>
      <p className="text-[12px] leading-relaxed text-gray-500 -mt-1 mb-2">
        快捷键 <span className="font-medium text-gray-700">⌃D</span> 会把剪贴板内容键入到
        <span className="font-medium text-gray-900">当前有焦点的输入框</span>：先点一下要输入的那个框，再按快捷键。
      </p>
      <div className="flex items-center gap-2 flex-wrap">
        <button type="button" onClick={() => onPinyinInput(name || '')}
          className="bg-blue-600 hover:bg-blue-700 text-white font-medium py-1.5 px-4 rounded-lg transition duration-300 shadow-md active:scale-95 transform">开始输入（3s 后键入）</button>
        <button type="button" onClick={onClearText}
          className="bg-gray-200 hover:bg-gray-300 text-gray-600 font-medium py-1.5 px-4 rounded-lg transition duration-300 active:scale-95 transform">清空</button>
      </div>
      {pinyinCountdown > 0 && (
        <p className="text-sm text-yellow-500 mt-2">{pinyinCountdown} 秒后开始输入，请将光标移动到目标位置</p>
      )}
      {message && pinyinCountdown === 0 && (
        <p className="text-sm text-gray-500 mt-2">{message}</p>
      )}
    </>
  )
}
