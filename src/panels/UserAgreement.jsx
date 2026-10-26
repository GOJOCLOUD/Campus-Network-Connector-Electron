/**
 * 用户协议 —— **组件内呈现**的一段内容(不是黑底弹窗),走 `DocPanel` 那套三段式。
 *
 * ## 布局(2026-10-26 用户口径:「用户协议布局很烂」→「丑死了,你不会留白吗?」)
 *
 * 改过两轮:
 *
 * 1. 第一轮把黑底弹窗改成了**组件内呈现**(ADR-0022),
 *    解决了「一个独立界面」和 markdown 标记原样显示;
 * 2. 第二轮发现**还是丑** —— 整篇像一堵字墙:
 *    标题和正文**同一个字号**(14px,只靠加粗区分)、
 *    段与段之间 8px、节与节之间 16px、标题栏贴着正文。
 *    于是这一轮定的是**排版节奏**,不是「把 markdown 渲染出来」:
 *
 *    | | 之前 | 现在 |
 *    | --- | --- | --- |
 *    | 章节标题 | 14px(和正文同号) | **15px**,真的比正文大一号 |
 *    | 正文 | 14px | **13px**,行高 1.8 |
 *    | 节与节 | 16px | **32px** |
 *    | 段与段 | 8px | **14px** |
 *    | 标题与下文 | 6px | **12px** |
 *
 *    规矩是「**节 > 段 > 行**」:节与节的间距必须明显大于段与段,
 *    否则读者分不清哪里换了一节(判据 ⑮ 就在盯这一条)。
 *
 * 三段式外壳在 `components/DocPanel.jsx`:
 * 标题栏固定(标题 + 「返回」)/ 正文可滚(唯一可滚的地方)/ 操作栏固定。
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
          <div className="flex justify-end gap-2.5">
            <button type="button" onClick={onClose}
              className="bg-gray-500 hover:bg-gray-600 text-white text-sm px-5 py-2.5 rounded-lg">拒绝</button>
            <button type="button" onClick={onAccept}
              className="bg-blue-600 hover:bg-blue-700 text-white text-sm px-5 py-2.5 rounded-lg">我同意</button>
          </div>
        ) : (
          <div className="flex justify-end">
            <button type="button" onClick={onClose}
              className="bg-blue-600 hover:bg-blue-700 text-white text-sm px-5 py-2.5 rounded-lg">知道了</button>
          </div>
        )
      }
    >
      <div className="space-y-8">
        {sections.map((sec) => {
          const paragraphs = sec.paragraphs || []
          const items = sec.items || []
          return (
            <section key={sec.title}>
              <h4 className="text-base font-semibold text-gray-900 mb-3">{sec.title}</h4>
              {paragraphs.length ? (
                <div className="space-y-3.5">
                  {paragraphs.map((p, i) => (
                    <p key={i} className="text-[13px] text-gray-700 leading-[1.8]">
                      {inline(p)}
                    </p>
                  ))}
                </div>
              ) : null}
              {items.length ? (
                <ul
                  className={
                    'text-[13px] text-gray-700 leading-[1.8] list-disc pl-5 space-y-2 marker:text-gray-300' +
                    (paragraphs.length ? ' mt-3.5' : '')
                  }
                >
                  {items.map((it, i) => (
                    <li key={i}>{inline(it)}</li>
                  ))}
                </ul>
              ) : null}
            </section>
          )
        })}
      </div>
    </DocPanel>
  )
}
