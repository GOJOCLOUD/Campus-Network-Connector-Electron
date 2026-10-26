/**
 * 用户协议 —— **组件内呈现**的一段内容(不是黑底弹窗)。
 *
 * ## 为什么不是弹窗
 *
 * 2026-10-26 用户口径:「不要单独写一个黑底界面,很丑」——
 * 「权限指引」这么改了,**用户协议也这么改**。
 * 所以这里**不画遮罩、不另起浮层**:它直接**替换当前步骤的内容区**
 * (由 App.jsx 通过 Stepper 的 `contentOverride` 传进来),
 * 看完点「返回」就回到原来的那一屏。
 *
 * mode='accept_to_start_trial' 时多一个「我同意」按钮(从第 1 页「开始试用」进来时)。
 */
export default function UserAgreement({
  mode,
  text,
  onAccept,
  onClose,
}) {
  // 文案里用的是 `**粗体**` 标记,但这个界面**没有 markdown 渲染器**
  // —— 直接吐出来的话用户看到的就是一堆星号。
  // 所以这里按 `**` 切成一段段,奇数段包成真正的 <strong>。
  const segments = String(text || '').split('**')
  return (
    <div data-testid="user-agreement" className="space-y-3">
      <div className="flex items-start justify-between gap-4">
        <h3 className="text-lg font-semibold">用户协议</h3>
        <button
          type="button"
          onClick={onClose}
          className="shrink-0 text-gray-500 hover:text-gray-700 px-2 py-1"
          aria-label="返回"
        >
          返回
        </button>
      </div>
      <div className="text-sm text-gray-700 whitespace-pre-wrap">
        {segments.map((seg, i) =>
          i % 2 === 1
            ? <strong key={i} className="font-semibold text-gray-900">{seg}</strong>
            : <span key={i}>{seg}</span>
        )}
      </div>
      <div className="flex justify-end gap-2">
        {mode === 'accept_to_start_trial' ? (
          <>
            <button type="button" onClick={onClose}
              className="bg-gray-500 hover:bg-gray-600 text-white px-4 py-2 rounded">拒绝</button>
            <button type="button" onClick={onAccept} className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded">我同意</button>
          </>
        ) : (
          <button type="button" onClick={onClose}
            className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded">知道了</button>
        )}
      </div>
    </div>
  )
}
