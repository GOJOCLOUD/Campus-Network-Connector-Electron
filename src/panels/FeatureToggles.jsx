/**
 * 功能开关区 —— 由功能清单驱动,新增功能自动出现,前端不用改。
 *
 * ## 权限说明为什么不在这里写
 *
 * 以前失败原因后面直接跟一大串路径("系统设置 → …→ 打开 Safari 开关;开发菜单 → …"),
 * 用户在**最后一个界面**看到的是一坨字,也不知道该点哪儿。
 * 现在那一段改成一个「查看权限指引」的入口 —— 讲解全部收在
 * `PermissionGuide.jsx` 里(逐功能:覆盖什么 / 去哪儿开 / 不开会怎样)。
 */
export default function FeatureToggles({ featureList, featureStatus, onToggle, onOpenPermissionGuide }) {
  return (
<>
  {featureList.map((f) => {
    const st = featureStatus[f.id]
    if (st && st.supported === false) return null
    const on = !!(st && st.enabled)
    const stateText = !st
      ? ''
      : !on
        ? '关闭中'
        : st.injected
          ? '已接管'
          : '已开启'
    // 失败原因必须露出来:后台把错误记在 lastError 里,但界面不显示,
    // 用户只看到"已开启"却什么都没发生,根本无从判断是权限还是别的问题。
    const err = st && st.lastError ? String(st.lastError) : ''
    // Safari 没开是**中性状态**,不是故障:打开 Safari 后会自动接管。
    const safariOff = !!(st && st.safariRunning === false)
    return (
      <div key={f.id} className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded px-3 py-2 mb-2">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="font-medium">{f.title}</span>
            <span className="ml-2 text-xs">
              {stateText ? stateText + '：' : ''}
              {f.description}
            </span>
          </div>
          <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); onToggle(f.prefix, !on) }}
            className={'shrink-0 font-medium py-1.5 px-4 rounded-lg transition duration-300 active:scale-95 transform ' + (on ? 'bg-blue-600 hover:bg-blue-700 text-white shadow-md' : 'bg-gray-200 hover:bg-gray-300 text-gray-600')}>
            {on ? '关闭' : '开启'}
          </button>
        </div>
        {safariOff ? (
          <div className="mt-1.5 text-xs text-gray-600">
            Safari 未运行 —— 打开 Safari 后会自动接管(本软件不会替你启动它)。
          </div>
        ) : null}
        {/* 功能自带的提示(中性信息,不是错误)——
            Windows 的「浏览器复制修复」用它说明「重启浏览器后生效」。
            没有 hint 就不渲染 ⇒ mac 侧界面一个字都不变。 */}
        {st && st.hint ? (
          <div className="mt-1.5 text-xs text-gray-600">{st.hint}</div>
        ) : null}
        {err ? (
          <div className="mt-1.5 text-xs text-red-700 break-words">
            失败原因:{err}
            {/* 路径与讲解**不在这里明文**(见文件头)—— 只给一个入口。
                只要有失败原因就给:mac 线上这个功能的失败几乎都是权限/Apple Events
                相关,而判断「是哪一种」需要看整页,不是看一行字。 */}
            <button
              type="button"
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); onOpenPermissionGuide?.() }}
              className="block mt-0.5 underline underline-offset-2 hover:text-red-800 text-left"
            >
              查看权限指引
            </button>
          </div>
        ) : null}
      </div>
    )
  })}
</>
  )
}
