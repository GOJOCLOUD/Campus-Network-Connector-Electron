/**
 * 用户协议 —— **组件内呈现**的一段内容(不是黑底弹窗),走 `DocPanel` 那套三段式。
 *
 * ## 布局(2026-10-26 用户口径:「用户协议布局很烂」)
 *
 * 以前是一整段 `whitespace-pre-wrap` 的 markdown 纯文本 ⇒ 界面上
 * `## 1. 重要提示`、`- 试用时长：604800s` 这些**标记原样显示**,
 * 标题和正文一样大,「我同意」还被长文顶到屏幕外。
 *
 * 现在:
 *   · 文案改成**结构化数据**(`lib/user-agreement.js` 里不再是 markdown 字符串),
 *     界面渲染成**真标题 + 真列表 + 真段落**;
 *   · 三段式外壳在 `components/DocPanel.jsx`:
 *     标题栏固定(标题 + 「返回」)/ 正文可滚(唯一可滚的地方)/ 操作栏固定。
 *
 * mode='accept_to_start_trial' 时操作栏是「拒绝 / 我同意」
 * (从第 1 页「开始试用」进来时),否则是「知道了」。
 */
import DocPanel from '../components/DocPanel'

/**
 * 行内的 `**粗体**` → 真正的 <strong>。
 *
 * 文案里保留 `**` 只是为了「一眼能看出哪里是强调」;
 * 这个界面**没有 markdown 渲染器**,所以要在这里翻成真标签,
 * 否则用户看到的就是一堆星号。
 */
function inline(text) {
  return String(text || '')
    .split('**')
    .map((seg, i) =>
      i % 2 === 1
        ? <strong key={i} className="font-semibold text-gray-900">{seg}</strong>
        : <span key={i}>{seg}</span>
    )
}

export default function UserAgreement({
  mode,
  agreement,
  onAccept,
  onClose,
}) {
  const sections = (agreement && agreement.sections) || []
  return (
    <DocPanel
      testId="user-agreement"
      title={(agreement && agreement.title) || '用户协议与免责条款'}
      subtitle={agreement && agreement.subtitle}
      onClose={onClose}
      footer={
        mode === 'accept_to_start_trial' ? (
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose}
              className="bg-gray-500 hover:bg-gray-600 text-white text-sm px-4 py-2 rounded">拒绝</button>
            <button type="button" onClick={onAccept}
              className="bg-blue-600 hover:bg-blue-700 text-white text-sm px-4 py-2 rounded">我同意</button>
          </div>
        ) : (
          <div className="flex justify-end">
            <button type="button" onClick={onClose}
              className="bg-blue-600 hover:bg-blue-700 text-white text-sm px-4 py-2 rounded">知道了</button>
          </div>
        )
      }
    >
      <div className="space-y-4">
        {sections.map((sec) => (
          <section key={sec.title}>
            <h4 className="text-sm font-semibold text-gray-900 mb-1.5">{sec.title}</h4>
            {(sec.paragraphs || []).map((p, i) => (
              <p key={i} className="text-sm text-gray-700 leading-relaxed mb-2 last:mb-0">
                {inline(p)}
              </p>
            ))}
            {(sec.items || []).length ? (
              <ul className="text-sm text-gray-700 leading-relaxed list-disc pl-5 space-y-1">
                {sec.items.map((it, i) => (
                  <li key={i}>{inline(it)}</li>
                ))}
              </ul>
            ) : null}
          </section>
        ))}
      </div>
    </DocPanel>
  )
}
