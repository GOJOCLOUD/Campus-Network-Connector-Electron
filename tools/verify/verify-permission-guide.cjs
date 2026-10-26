/**
 * 「权限指引」+「用户协议」**组件内呈现**的回归测试。
 *
 * ## 盯的是什么
 *
 * 2026-10-26 之前,权限路径是**散着写在界面文字里**的:
 *   · 第 4 页的小问号 tooltip 里一长串「没有「辅助功能」权限:…(点我去系统设置打开)」;
 *   · 功能失败原因后面跟着一段「系统设置 → 隐私与安全性 → 自动化 → …;开发菜单 → …」。
 *
 * 之后改成:小问号**不再直接跳系统设置**,而是打开一个「权限指引」页面,
 * **讲解全部收在那个组件里**(PermissionGuide.jsx),逐功能写清
 * 「覆盖什么 / 去哪儿开 / 不开会怎样」。第 4 页上**不再有权限路径的明文**。
 *
 * 再后来(还是 2026-10-26)用户指出:「不要单独写一个黑底界面,很丑,
 * 包括之前的用户协议也要改」⇒ 两个页面都改成**组件内呈现**:
 * **替换掉步骤内容区**(Stepper 的 `contentOverride` 槽位),不再画黑底遮罩。
 *
 * ## 判据(每条都要能被旧实现抓住)
 *
 *   ① 点小问号 → **弹出指引页**,而不是直接跳系统设置
 *      (旧实现点一下就 `openAccessibilitySettings` ⇒ 计数会 >0 ⇒ 变红);
 *   ② 指引页里能查到三样东西:辅助功能、macOS 自动化、Safari 的
 *      「允许来自 Apple Events 的 JavaScript」,以及每一项的「去哪儿开」;
 *   ③ 第 4 页正文**不含**权限路径明文
 *      (旧实现里那串「系统设置 → 隐私与安全性 → 自动化」就在页面上 ⇒ 变红);
 *   ④ 功能失败时给的是「查看权限指引」入口,点它也进指引页。
 *   ⑤ **【新】指引页不是黑底弹窗**:页面上不存在任何 `fixed + inset-0 + bg-black`
 *      的遮罩浮层,且指引页**长在步骤卡片里**(.rounded-4xl 之内)
 *      —— 旧实现是 `fixed inset-0 bg-black bg-opacity-50` ⇒ 变红;
 *   ⑥ **【新】点「返回」→ 指引页消失,第 4 页内容回来**(不是关掉整个界面);
 *   ⑦ **【新】用户协议也是组件内呈现**:点「开始试用」→ 协议出现在步骤内容区,
 *      没有黑底遮罩,正文里**不出现 markdown 星号**(粗体渲染成真的 <strong>);
 *   ⑧ **【新】点「我同意」→ 真的调了 startTrial**,协议页消失。
 *
 * 再后来(还是 2026-10-26)用户指出:「用户协议布局很烂,我怀疑连接的地方也一样,优化」。
 * 查出来的**同一种病**在两页都有:标题栏跟着正文滚走、外层内容区自己也在滚
 * (⇒ 两条滚动条)、协议正文是一坨 markdown 纯文本(⇒ `##`/`-`/星号原样显示,
 * 标题和正文一样大)、按钮被长文顶到屏幕外。
 *
 * 于是补了 5 条判据(⑨～⑬):
 *   ⑨ 协议正文**不得出现 markdown 标记**(`##`、行首 `- `、`**` 都没有);
 *   ⑩ 协议正文必须渲染成**真标题 + 真列表**(`<h4>`/`<ul>`/`<li>` 都在);
 *   ⑪ **整个面板只有一条滚动条**:外层内容区不滚,正文区自己滚;
 *   ⑫ **标题栏与操作栏固定**:正文滚到底后,「返回」和「我同意」位置**一动不动**,
 *      而且还在视口里(不是被长文顶到屏幕外);
 *   ⑬ 试用期显示成「7 天」,不是「604800s」。
 *
 * 再后来(还是 2026-10-26)用户判定:「丑死了,你不会留白吗?」——
 * 布局虽然不再是 markdown 纯文本了,但**还是一堵字墙**:
 * 章节标题和正文**同一个字号**(只靠加粗区分)、节与节之间 16px、段与段之间 8px、
 * 标题栏贴着正文。于是补了 3 条判据(⑭～⑯),盯的是**层级**而不是具体数字:
 *
 *   ⑭ **字号层级**:标题的字号必须**严格大于**正文
 *      (内容区里带直接文字的元素的最大字号 = 正文,标题本身排除在外);
 *   ⑮ **间距层级**:外层的间距必须**大于**内层的间距
 *      (协议:节 > 段 > 列表项;指引:块 > 块内的组)—— 留白要分出层级,
 *      不是「到处多留一点」;
 *   ⑯ **头尾留白**:标题栏↔正文、正文↔操作栏 的间距都 ≥ 24px(不贴边)。
 *
 * 再后来(还是 2026-10-26)用户判定:「左右留白,你还是搞错了」——
 * 上下留白对了,**左右还是错的**。实测(真实窗口 520×640):
 * 协议标题文字离卡片左边只剩 **1px**,「返回」文字右缘 **519**,
 * 而卡片右缘只有 **512** ⇒ 「返回」跑到卡片**外面**去了。
 *
 * 病根不是「少加了 padding」,而是**加错了层**:文档页走 `Stepper` 的
 * `contentOverride` 槽位,里面是 `SlideTransition`(`position:absolute;
 * left:0; right:0`)—— 绝对定位的包含块是**定位祖先的 padding box**,
 * 于是外层 `px-8` 被整个跳过,替换内容天生贴边。
 *
 * 于是补了 1 条判据(⑰),盯的是**左右两个方向**:
 *
 *   ⑰ **左右留白**:文字列离卡片左右边缘都 ≥ 24px,而且**左右基本对称**
 *      (|左 − 右| ≤ 4px)—— 少一边的留白、或者一边多一边少,都算错。
 *      另外「返回」文字的右缘必须与正文列的右缘对齐(不许跑到卡片外),
 *      标题与正文必须**在同一列**。
 *
 * 再后来(还是 2026-10-26)用户判定:「拒绝和同意的按钮应该也向上留白啊」。
 * 量出来确实不对称 —— 分隔线**下面**到正文首段是 25px,
 * 而分隔线**上面**到按钮只有 17px;按钮底离卡片下边缘更只有 **1px**
 * (直接压在卡片边框上)。于是补了 1 条判据(⑱):
 *
 *   ⑱ **操作栏上下都要有留白**:分隔线到操作栏内容 ≥ 24px、
 *      操作栏内容到卡片下边缘 ≥ 24px,而且这两侧与正文末段那侧**对称**
 *      (一条分隔线,上下一样宽)。
 *
 * 前端是打桩跑的(`window.cnc` 整个替换掉),所以这条用例不碰真系统设置、
 * 不碰真 Safari —— 它只验**界面行为**。
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const puppeteer = require('puppeteer');

const ROOT = path.resolve(__dirname, '..', '..');
const DIST = path.join(ROOT, 'dist');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
};

/** 激活快照:已激活(能跳到第 4 页) */
const SNAPSHOT_ACTIVATED =
  "({ deviceUuid: 'test-uuid', trialUsed: true, trialExpiresAt: Date.now() + 86400000, licenseValid: true, license: '' })";
/** 激活快照:未激活(停在第 1 页,才看得到「开始试用」) */
const SNAPSHOT_UNACTIVATED =
  "({ deviceUuid: 'test-uuid', trialUsed: false, trialExpiresAt: 0, licenseValid: false, license: '' })";

/**
 * 打桩的 `window.cnc`。
 *
 * 与 `verify-panel-transition.cjs` 同一套外壳,差别在两处:
 *   · 多一个功能清单(safari-repair)且**带着一条失败原因** ⇒ 能验判据 ④;
 *   · 三个「打开设置」的方法都**记账** ⇒ 能验判据 ①(不该被调用)。
 */
const STUB = (snapshot) => `(function () {
  window.__calls = { openAccessibilitySettings: 0, openAutomationSettings: 0, openSafari: 0, startTrial: 0 };
  window.cnc = {
    platform: 'darwin',
    quit() {}, minimize() {}, maximize() {},
    getFeatures: async () => ([{
      id: 'safari-repair',
      title: 'Safari 复制修复',
      description: '把被网页字体混淆的文字还原成你看到的那句话',
      prefix: 'safariRepair',
    }]),
    getFeatureStatus: async () => ({
      supported: true,
      enabled: true,
      injected: false,
      safariRunning: true,
      lastError: 'Safari 不可用，或未开启「允许来自 Apple Events 的 JavaScript」',
    }),
    setFeatureEnabled() {}, setFeatureEnabledSetting() {},
    getNativeStatus: async () => ({ ok: true, platform: 'darwin', accessibilityTrusted: false }),
    getActivationSnapshot: async () => (${snapshot}),
    startTrial: async () => { window.__calls.startTrial++; return {}; },
    saveLicense: async () => ({ ok: true }),
    clearLicense: async () => ({}), migrateLegacyActivation: async () => ({}),
    listFiles: async () => [{ name: 'demo.json' }],
    saveFile: async () => ({ status: 'success' }),
    renameFile: async () => ({ status: 'success' }),
    deleteFile: async () => ({ status: 'success' }),
    readFile: async () => '',
    clipboardReadText: async () => '',
    mouseClick: async () => true, mouseGetPosition: async () => ({ x: 0, y: 0 }),
    sendText: async () => true, sendKey: async () => true,
    getInputSource: async () => '', selectInputSource: async () => true,
    getInputSourceConfig: async () => ({}), saveInputSourceConfig: async () => ({}),
    setCurrentAsInputSource: async () => ({ status: 'success' }),
    playFile: async () => ({ status: 'success' }),
    pinyinInput: async () => ({ status: 'success' }),
    startRecording: async () => true, stopRecording: async () => [],
    getRecordingClicks: async () => [], clearRecordingClicks: async () => true,
    removeRecordingClick: async () => true,
    settings: { setSelectedJson() {} },
    requestAccessibility: async () => true,
    openAccessibilitySettings: async () => { window.__calls.openAccessibilitySettings++; return { ok: true }; },
    openAutomationSettings: async () => { window.__calls.openAutomationSettings++; return { ok: true }; },
    openSafari: async () => { window.__calls.openSafari++; return { ok: true }; },
  };
})();`;

function serveDist(dist) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const rel = decodeURIComponent((req.url || '/').split('?')[0]);
      let file = path.join(dist, rel === '/' ? 'index.html' : rel);
      if (!file.startsWith(dist)) { res.writeHead(403).end(); return; }
      if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(dist, 'index.html');
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

/** 点第 n 个步骤圆圈(1-based)—— 与 verify-panel-transition.cjs 同一套定位法 */
const GOTO = (n) => {
  const circles = [...document.querySelectorAll('div')].filter((d) => {
    const c = typeof d.className === 'string' ? d.className : '';
    return c.includes('h-8') && c.includes('w-8') && c.includes('rounded-full');
  });
  const target = circles[n - 1];
  if (target && target.parentElement) target.parentElement.click();
  return !!target;
};

/** 点「?」小问号(靠 aria-label 认,比靠 class 稳) */
const CLICK_QUESTION = () => {
  const btn = document.querySelector('button[aria-label*="权限指引"]');
  if (!btn) return false;
  btn.click();
  return true;
};

/** 指引页的正文(组件根节点带 data-testid) */
const GUIDE_TEXT = () => {
  const el = document.querySelector('[data-testid="permission-guide"]');
  return el ? el.innerText : '';
};

/**
 * 判据 ⑤ 的探针:页面上有没有「黑底遮罩」浮层。
 *
 * 旧实现是 `fixed inset-0 bg-black bg-opacity-50` 的整屏遮罩;
 * 现在两个页面都**在组件内呈现**,所以这种浮层**一个都不该有**。
 */
const BLACK_OVERLAY_COUNT = () => [...document.querySelectorAll('div')].filter((d) => {
  const c = typeof d.className === 'string' ? d.className : '';
  return c.includes('fixed') && c.includes('inset-0') && c.includes('bg-black');
}).length;

/** 判据 ⑤ 的另一半:目标元素是不是**长在步骤卡片里**(卡片 class 含 rounded-4xl) */
const INSIDE_STEP_CARD = (testid) => {
  const el = document.querySelector(`[data-testid="${testid}"]`);
  return !!(el && el.closest('.rounded-4xl'));
};

/**
 * 判据 ⑪ 的探针:量「文档页」的**滚动结构**。
 *
 * 用户口径(2026-10-26):「用户协议布局很烂,我怀疑连接的地方也一样,优化」。
 * 查出来的病根是**两条滚动条**:
 *   · 外层(Stepper 的步骤内容区)自己也在滚 ⇒ 出现两条滚动条;
 *   · 标题栏跟着正文一起滚走 ⇒ 滚到一半「返回」找不到了;
 *   · 底部的「我同意」被长文顶到屏幕外。
 *
 * 修法:两页共用 `components/DocPanel.jsx` 的三段式 ——
 * **标题栏固定 / 正文唯一可滚 / 操作栏固定**,
 * 并且外层内容区在有替换内容时**不再自己滚**(Stepper 的 `contentOverride` 槽位)。
 *
 * 这里量的就是这三件事:
 *   · `wrapperScrolls` 必须为 false —— 外层不滚;
 *   · `bodyScrolls`   必须为 true  —— 正文自己滚(长文才有地方放);
 *   · `header` / `footerButtons` 的位置 —— 供「滚到底后它们还在不在原位」用。
 */
const SCROLL_STRUCTURE = (testid) => {
  const root = document.querySelector(`[data-testid="${testid}"]`);
  if (!root) return null;
  // 外层内容区 = Stepper 里那个带 `space-y-2` 的 motion.div;
  // 正文区 = DocPanel 里那个 `overflow-y-auto` 的 div。
  const wrapper = root.closest('.space-y-2');
  const body = root.querySelector('.overflow-y-auto');
  // 标题栏 / 操作栏 —— 这两块必须是**固定**的(正文怎么滚都不动)。
  const headerEl = root.querySelector(`[data-testid="${testid}-header"]`);
  const footerEl = root.querySelector(`[data-testid="${testid}-footer"]`);
  const scrolls = (el) => {
    if (!el) return false;
    const oy = getComputedStyle(el).overflowY;
    return (oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 1;
  };
  const rect = (el) => {
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return { top: Math.round(b.top), bottom: Math.round(b.bottom) };
  };
  const pad = (el, k) => (el ? parseFloat(getComputedStyle(el)[k]) : 0);
  return {
    viewportH: window.innerHeight,
    wrapperOverflowY: wrapper ? getComputedStyle(wrapper).overflowY : null,
    wrapperScrolls: scrolls(wrapper),
    bodyOverflowY: body ? getComputedStyle(body).overflowY : null,
    bodyScrolls: scrolls(body),
    bodyScrollHeight: body ? body.scrollHeight : 0,
    bodyClientHeight: body ? body.clientHeight : 0,
    // 判据 ⑯:标题栏↔正文、正文↔操作栏 的留白。
    // 元素 rect 量不到**内边距**,所以这里量 padding(视觉上的那一圈空)。
    headerToBody: headerEl && body
      ? Math.round(pad(headerEl, 'paddingBottom') + pad(body, 'paddingTop'))
      : null,
    bodyToFooter: body && footerEl
      ? Math.round(pad(body, 'paddingBottom') + pad(footerEl, 'paddingTop'))
      : null,
    header: rect(headerEl),
    footer: rect(footerEl),
    footerButtons: footerEl
      ? [...footerEl.querySelectorAll('button')].map((b) => ({
          text: b.textContent.trim(),
          ...rect(b),
        }))
      : [],
  };
};

/** 把文档区正文滚到底(验「标题栏/操作栏固定」用) */
const SCROLL_BODY_TO_END = (testid) => {
  const root = document.querySelector(`[data-testid="${testid}"]`);
  const body = root && root.querySelector('.overflow-y-auto');
  if (!body) return false;
  body.scrollTop = body.scrollHeight;
  return true;
};

/**
 * 判据 ⑭ 的探针:**字号阶梯**。
 *
 * 规则只有一条:**标题的字号必须严格大于正文**。
 *
 * 为什么要盯这个:上一版协议正文与章节标题**都是 14px**,只靠加粗区分 ——
 * 用户判定「丑死了,你不会留白吗?」,根子就在这里:没有层级,就是一堵字墙。
 *
 * 比法:内容区里所有**带直接文字**的元素,取**最大**的字号当「正文」;
 * 标题本身(协议的 `<h4>`、指引页的块标题)**排除在外** ——
 * 否则标题自己会把自己「比下去」。
 */
const TYPE_SCALE = (testid) => {
  const root = document.querySelector(`[data-testid="${testid}"]`);
  if (!root) return null;
  const body = root.querySelector('.overflow-y-auto');
  if (!body) return null;
  const fs = (el) => parseFloat(getComputedStyle(el).fontSize);
  const headings = [...root.querySelectorAll('h4, [data-testid="guide-block-title"]')];
  const head = headings.length ? fs(headings[0]) : null;
  let bodyMax = null;
  for (const el of body.querySelectorAll('*')) {
    if (headings.some((h) => h === el || h.contains(el))) continue;
    const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (!hasText) continue;
    const v = fs(el);
    if (bodyMax === null || v > bodyMax) bodyMax = v;
  }
  return { head, bodyMax, headingCount: headings.length };
};

/**
 * 判据 ⑮ 的探针:**间距阶梯**。
 *
 * 规则:**外层的间距必须大于内层的间距**(节 > 段 > 行 / 块 > 组)。
 *
 * 为什么要盯这个:「留白」不是「到处多留一点」,而是**有层级**的 ——
 * 读者要靠间距判断「这里换了一节」。三档间距一旦拉平成一样,
 * 整篇就又退回成一堵字墙。
 *
 * 协议页取三档(节 / 段 / 列表项),指引页取两档(块 / 块内的组)。
 */
const SPACING_SCALE = (testid) => {
  const root = document.querySelector(`[data-testid="${testid}"]`);
  if (!root) return null;
  const body = root.querySelector('.overflow-y-auto');
  if (!body) return null;
  const rect = (el) => el.getBoundingClientRect();
  const visible = (el) => rect(el).height > 0;
  const minGap = (els) => {
    const gaps = [];
    for (let i = 1; i < els.length; i++) {
      if (!visible(els[i - 1]) || !visible(els[i])) continue;
      gaps.push(Math.round(rect(els[i]).top - rect(els[i - 1]).bottom));
    }
    return gaps.length ? Math.min(...gaps) : null;
  };

  const blocks = [...root.querySelectorAll('section')].filter(visible);
  const l1 = minGap(blocks);

  if (root.querySelector('h4')) {
    // 协议页:节 > 段 > 列表项
    const paras = [];
    for (const sec of blocks) {
      const g = minGap([...sec.querySelectorAll('p')].filter(visible));
      if (g !== null) paras.push(g);
    }
    const items = [];
    for (const ul of root.querySelectorAll('ul')) {
      const g = minGap([...ul.querySelectorAll('li')].filter(visible));
      if (g !== null) items.push(g);
    }
    return {
      kind: '节 > 段 > 列表项',
      l1, l2: paras.length ? Math.min(...paras) : null,
      l3: items.length ? Math.min(...items) : null,
    };
  }

  // 指引页:块 > 块内的组
  const groups = [];
  for (const blk of blocks) {
    const bodyEl = blk.querySelector('[data-testid="guide-block-body"]');
    if (!bodyEl) continue;
    const g = minGap([...bodyEl.children].filter(visible));
    if (g !== null) groups.push(g);
  }
  return { kind: '块 > 块内的组', l1, l2: groups.length ? Math.min(...groups) : null, l3: null };
};

/**
 * 判据 ⑰ 的探针:**左右留白**。
 *
 * 用户口径(2026-10-26):「左右留白,你还是搞错了」。
 *
 * 这条判据盯的是**两个方向**,不是「总共有多少留白」:
 *   · 文字列离卡片**左边**和**右边**都要够远(≥ 24px);
 *   · 两边要**基本对称**(|左 − 右| ≤ 4px)—— 一边 32px 一边 1px 也算错。
 *
 * 量的方式:
 *   · `colInsetLeft/Right` —— 正文区去掉左右内边距后的 **content box**
 *     (也就是文字真正能占的那一列)离卡片左右边缘多远;
 *   · `headInsetLeft`     —— **标题文字的墨迹**左缘(用 Range 量真实字形范围,
 *     不是量容器)离卡片左边多远;
 *   · `backInsetRight`    —— **「返回」文字的墨迹**右缘离卡片右边多远
 *     (这一条能抓住「返回」跑到卡片外面去);
 *   · `footInsetLeft/Right` —— 操作栏内容离卡片左右边缘多远。
 *
 * 为什么标题/「返回」要用墨迹:容器量不到**文字实际停在哪**,
 * 而用户看见的正是墨迹。容器对了、墨迹没对齐,一样是错的。
 */
const HORIZONTAL_INSET = (testid) => {
  const root = document.querySelector(`[data-testid="${testid}"]`);
  if (!root) return null;
  const card = root.closest('.rounded-4xl');
  const body = root.querySelector('.overflow-y-auto');
  const header = root.querySelector(`[data-testid="${testid}-header"]`);
  const footer = root.querySelector(`[data-testid="${testid}-footer"]`);
  const heading = root.querySelector('h3');
  if (!card || !body || !header || !heading) return null;

  const cardBox = card.getBoundingClientRect();
  const bodyBox = body.getBoundingClientRect();
  const bs = getComputedStyle(body);
  const padL = parseFloat(bs.paddingLeft) || 0;
  const padR = parseFloat(bs.paddingRight) || 0;

  // 文字列 = 正文区去掉左右内边距后的 content box
  const colLeft = bodyBox.left + padL;
  const colRight = bodyBox.right - padR;

  // 墨迹:用 Range 量文字**真实**的左右缘(不是容器盒)
  const ink = (el) => {
    if (!el) return null;
    const r = document.createRange();
    r.selectNodeContents(el);
    const b = r.getBoundingClientRect();
    return { left: b.left, right: b.right };
  };
  const headInk = ink(heading);
  const backInk = ink(header.querySelector('button'));
  // 操作栏的内容(第一个子元素的盒)—— 按钮/段落都是块级,盒就是内容列
  const footBox = footer && footer.firstElementChild
    ? footer.firstElementChild.getBoundingClientRect()
    : null;

  const r1 = (v) => Math.round(v);
  return {
    cardLeft: r1(cardBox.left),
    cardRight: r1(cardBox.right),
    colInsetLeft: r1(colLeft - cardBox.left),
    colInsetRight: r1(cardBox.right - colRight),
    headInsetLeft: headInk ? r1(headInk.left - cardBox.left) : null,
    backInsetRight: backInk ? r1(cardBox.right - backInk.right) : null,
    footInsetLeft: footBox ? r1(footBox.left - cardBox.left) : null,
    footInsetRight: footBox ? r1(cardBox.right - footBox.right) : null,
  };
};

/**
 * 判据 ⑱ 的探针:**操作栏上下各自的留白**。
 *
 * 用户口径(2026-10-26):「拒绝和同意的按钮应该也向上留白啊」。
 *
 * 量之前先看旧实现是什么样(真实窗口 520×640):
 *
 * | 量 | 旧值 | 问题 |
 * | --- | --- | --- |
 * | 分隔线 → 按钮顶 | **17px** | 比分隔线**下面**到正文首段(25px)窄一大截 ⇒ 挤 |
 * | 按钮底 → 卡片下边缘 | **1px** | 按钮直接压在卡片边框上,一点气都没有 |
 *
 * 所以这条判据盯三件事:
 *   · `footerTop`    —— 分隔线到操作栏内容(协议页是那排按钮)要 ≥ 24px;
 *   · `footerBottom` —— 操作栏内容到卡片下边缘要 ≥ 24px;
 *   · `symmetry`     —— 操作栏**上**的留白与正文末段到分隔线的留白要一样
 *                        (一条分隔线,上下一样宽)。
 *
 * 为什么用「内容」而不是「按钮」:指引页的操作栏里没有按钮,是一段提示文字。
 * 两页都是「footer 的第一个子元素」⇒ 一条判据管两页。
 */
const FOOTER_PADDING = (testid) => {
  const root = document.querySelector(`[data-testid="${testid}"]`);
  if (!root) return null;
  const card = root.closest('.rounded-4xl');
  const footer = root.querySelector(`[data-testid="${testid}-footer"]`);
  const body = root.querySelector('.overflow-y-auto');
  if (!card || !footer || !body) return null;
  const content = footer.firstElementChild;
  if (!content) return null;
  const fb = footer.getBoundingClientRect();
  const cb = card.getBoundingClientRect();
  const kb = content.getBoundingClientRect();
  const bodyBottomPad = parseFloat(getComputedStyle(body).paddingBottom) || 0;
  const footerTop = kb.top - fb.top;
  const r1 = (v) => Math.round(v);
  return {
    footerTop: r1(footerTop),
    footerBottom: r1(cb.bottom - kb.bottom),
    bodyBottomPad: r1(bodyBottomPad),
    symmetry: r1(Math.abs(footerTop - bodyBottomPad)),
  };
};

/**
 * 判据 ⑱ 的断言(两页共用一份)。
 */
function assertFooterPadding(ins, label) {
  assert.ok(ins, `量不到${label}的操作栏留白`);
  assert.ok(ins.footerTop >= 24,
    `${label}的分隔线到操作栏内容只有 ${ins.footerTop}px —— 按钮上方太挤(用户口径:「拒绝和同意的按钮应该也向上留白啊」)`);
  assert.ok(ins.footerBottom >= 24,
    `${label}的操作栏内容离卡片下边缘只有 ${ins.footerBottom}px —— 按钮直接压在卡片边上`);
  assert.ok(ins.symmetry <= 2,
    `${label}的分隔线上下不一样宽(线上 ${ins.footerTop}px / 线下 ${ins.bodyBottomPad}px)—— 一条线应该上下对称`);
}

/**
 * 判据 ⑰ 的断言(两页共用一份)。
 *
 * 规则只写成「谁比谁大 / 谁比谁小」,不写死具体页面的数字 ——
 * 换一页内容、换个字号都不该让这条判据失效。
 */
function assertHorizontalInset(ins, label) {
  assert.ok(ins, `量不到${label}的左右留白`);
  // ① 文字列离左右两边都要够远
  assert.ok(ins.colInsetLeft >= 24,
    `${label}的正文离卡片左边只有 ${ins.colInsetLeft}px —— 字几乎贴着圆角边框(用户口径:「左右留白,你还是搞错了」)`);
  assert.ok(ins.colInsetRight >= 24,
    `${label}的正文离卡片右边只有 ${ins.colInsetRight}px`);
  // ② 左右基本对称
  assert.ok(Math.abs(ins.colInsetLeft - ins.colInsetRight) <= 4,
    `${label}的左右留白不对称(左 ${ins.colInsetLeft}px / 右 ${ins.colInsetRight}px,差 ${Math.abs(ins.colInsetLeft - ins.colInsetRight)}px) —— 两边必须一样宽`);
  // ③ 标题的墨迹离左边也要够远(容器对了字没对齐一样是错)
  assert.ok(ins.headInsetLeft >= 24,
    `${label}的标题离卡片左边只有 ${ins.headInsetLeft}px`);
  // ④ 标题与正文必须同一列
  assert.ok(Math.abs(ins.headInsetLeft - ins.colInsetLeft) <= 2,
    `${label}的标题(左 ${ins.headInsetLeft}px)与正文(左 ${ins.colInsetLeft}px)不在同一列`);
  // ⑤ 「返回」不许跑到卡片外面,右缘还要与正文列对齐
  assert.ok(ins.backInsetRight >= 24,
    `${label}的「返回」离卡片右边只有 ${ins.backInsetRight}px —— 它跑到卡片外面去了`);
  assert.ok(Math.abs(ins.backInsetRight - ins.colInsetRight) <= 4,
    `${label}的「返回」右缘(右 ${ins.backInsetRight}px)与正文列右缘(右 ${ins.colInsetRight}px)没对齐`);
  // ⑥ 操作栏的内容不许贴边、也不许跑到卡片外
  if (ins.footInsetLeft !== null) {
    assert.ok(ins.footInsetLeft >= 24,
      `${label}的操作栏离卡片左边只有 ${ins.footInsetLeft}px`);
    assert.ok(ins.footInsetRight >= 24,
      `${label}的操作栏离卡片右边只有 ${ins.footInsetRight}px`);
  }
}

async function openApp(browser, base, snapshot) {
  const page = await browser.newPage();
  // 视口 = **真实窗口尺寸 520×640**(Electron `main.js` / Tauri `tauri.conf.json`
  // 都是这个数,且 `resizable: false`)。
  //
  // 为什么不能用一个大视口:「按钮会不会被长文顶到屏幕外」这种判据,
  // 在 900px 高的视口下**怎么摆都过** ⇒ 断言变空转。
  // 用真实尺寸,量到的才是用户真实看到的那一屏。
  await page.setViewport({ width: 520, height: 640 });
  await page.evaluateOnNewDocument(STUB(snapshot));
  await page.goto(base, { waitUntil: 'networkidle0' });
  await new Promise((r) => setTimeout(r, 900));
  return page;
}

test('权限指引:小问号进指引页,第 4 页不再有权限路径明文', async (t) => {
  assert.ok(
    fs.existsSync(path.join(DIST, 'index.html')),
    '没有 ' + DIST + '/index.html —— 先跑 `npm run build` 再跑这条用例'
  );
  const { resolveExecutablePath } = require('../chrome-path.cjs');
  const executablePath = resolveExecutablePath();
  assert.ok(executablePath, '找不到 Chrome(puppeteer 没装好?)');

  const server = await serveDist(DIST);
  const base = 'http://127.0.0.1:' + server.address().port + '/';
  const browser = await puppeteer.launch({ headless: true, executablePath, args: ['--no-sandbox'] });
  const page = await openApp(browser, base, SNAPSHOT_ACTIVATED);

  try {
    // ── 到第 4 页(键盘输入 + 功能开关区)──
    const moved = await page.evaluate(GOTO, 4);
    assert.ok(moved, '找不到第 4 个步骤圆圈');
    await new Promise((r) => setTimeout(r, 700));

    // ── 判据 ③:第 4 页正文里**没有**权限路径明文 ──
    const panelText = await page.evaluate(() => document.body.innerText);
    for (const forbidden of [
      '系统设置 → 隐私与安全性 → 自动化',
      '开发菜单 → 允许来自 Apple Events 的 JavaScript',
    ]) {
      assert.ok(
        !panelText.includes(forbidden),
        `第 4 页不该再有权限路径明文「${forbidden}」—— 它应该只存在于「权限指引」页里`
      );
    }

    // ── 判据 ①:点小问号 → 弹出指引页(不是直接跳系统设置)──
    const clicked = await page.evaluate(CLICK_QUESTION);
    assert.ok(clicked, '第 4 页找不到「权限指引」小问号');
    await new Promise((r) => setTimeout(r, 400));

    const guide = await page.evaluate(GUIDE_TEXT);
    assert.ok(guide.includes('权限指引'), '点小问号后没有出现「权限指引」页');

    // ── 判据 ②:三类权限 + 每项的「去哪儿开」都在页里 ──
    for (const must of [
      '辅助功能',
      '自动化',
      '允许来自 Apple Events 的 JavaScript',
      '去哪儿开',
      '为什么需要',
    ]) {
      assert.ok(guide.includes(must), `指引页里少了「${must}」`);
    }
    // 浏览器只支持 Safari —— 不该出现别的浏览器
    for (const forbidden of ['Chrome', 'Edge', 'Brave']) {
      assert.ok(!guide.includes(forbidden), `指引页里不该出现「${forbidden}」`);
    }
    // 界面层**不用 markdown**(仓库约定:用户可见文字里不出现 `**`)——
    // 这个界面没有 markdown 渲染器,星号会原样显示出来。
    assert.ok(!guide.includes('**'), '指引页里出现了 markdown 星号(界面层不渲染 markdown)');
    // 「录制」必须在页里出现(要么在需要辅助功能那一块,要么在不需要那一块)——
    // 两个 App 的实现不同(Electron 主动 tap / Tauri ListenOnly),但**都不许漏**。
    assert.ok(guide.includes('录制'), '指引页里少了「录制」这一项');
    // 「需要」的那一块必须真的列出了辅助功能覆盖的功能
    assert.ok(/覆盖：[^\n]*模拟点击/.test(guide), '辅助功能那一块没有列出覆盖的功能');

    const calls = await page.evaluate(() => window.__calls);
    assert.equal(calls.openAccessibilitySettings, 0,
      '点小问号不该直接跳系统设置(那会把人只送到「辅助功能」一页,漏掉 Safari 的开关)');

    // ── 判据 ⑪:指引页**只有一条滚动条**(外层不滚,正文自己滚) ──
    // 旧实现:外层(步骤内容区)自己也在滚 ⇒ 两条滚动条,滚哪个都不对劲。
    const guideScroll = await page.evaluate(SCROLL_STRUCTURE, 'permission-guide');
    assert.ok(guideScroll, '量不到指引页的滚动结构');
    assert.equal(guideScroll.wrapperScrolls, false,
      `外层步骤内容区不该自己滚(现在 overflowY=${guideScroll.wrapperOverflowY})—— 两页共用三段式外壳,滚动只在正文里`);
    assert.equal(guideScroll.bodyScrolls, true,
      `正文区必须自己滚(overflowY=${guideScroll.bodyOverflowY}, scrollHeight=${guideScroll.bodyScrollHeight}, clientHeight=${guideScroll.bodyClientHeight})—— 长文得有地方放`);

    // ── 判据 ⑭:指引页也必须有**字号层级**(块标题比块内正文大) ──
    const guideType = await page.evaluate(TYPE_SCALE, 'permission-guide');
    assert.ok(guideType, '量不到指引页的字号');
    assert.ok(guideType.head > guideType.bodyMax,
      `指引页的块标题必须比块内正文大(现在 ${guideType.head}px vs 正文 ${guideType.bodyMax}px)—— 标题和正文一样大就是一堵字墙`);

    // ── 判据 ⑮:指引页的间距也必须有层级(块与块 > 块内的组) ──
    const guideSpacing = await page.evaluate(SPACING_SCALE, 'permission-guide');
    assert.ok(guideSpacing, '量不到指引页的间距');
    assert.ok(guideSpacing.l1 !== null && guideSpacing.l2 !== null,
      `量不到指引页的间距层级(${JSON.stringify(guideSpacing)})`);
    assert.ok(guideSpacing.l1 > guideSpacing.l2,
      `指引页「块与块」的间距(${guideSpacing.l1}px)必须大于「块内的组」(${guideSpacing.l2}px)—— 留白要分出层级,不是到处一样多`);

    // ── 判据 ⑯:标题栏↔正文、正文↔操作栏 都得有留白(不贴边) ──
    assert.ok(guideScroll.headerToBody >= 24,
      `标题栏和正文之间太挤了(只有 ${guideScroll.headerToBody}px)—— 用户口径:「你不会留白吗?」`);
    assert.ok(guideScroll.bodyToFooter >= 24,
      `正文和操作栏之间太挤了(只有 ${guideScroll.bodyToFooter}px)`);

    // ── 判据 ⑰:左右留白(两边都够远 + 左右对称) ──
    // 旧实现:替换内容走 `contentOverride` 槽位(绝对定位撑 padding box)
    // ⇒ 外层 `px-8` 被跳过,标题离卡片左边只剩 1px、「返回」跑到卡片外面。
    assertHorizontalInset(
      await page.evaluate(HORIZONTAL_INSET, 'permission-guide'),
      '指引页'
    );

    // ── 判据 ⑱:操作栏内容上下都要有留白,且与正文末段那侧对称 ──
    // 旧实现:分隔线到按钮顶只有 17px(比分隔线下面到正文首段的 25px 窄一大截),
    // 按钮底离卡片下边缘只有 1px(直接压在卡片边框上)。
    assertFooterPadding(
      await page.evaluate(FOOTER_PADDING, 'permission-guide'),
      '指引页'
    );

    // ── 判据 ⑫:标题栏与操作栏**固定**(正文滚到底后位置不动、仍在视口内) ──
    const beforeScroll = guideScroll;
    assert.ok(beforeScroll.header, '指引页没有标题栏');
    assert.ok(beforeScroll.footer, '指引页没有操作栏');
    assert.ok(await page.evaluate(SCROLL_BODY_TO_END, 'permission-guide'), '指引页正文区找不到');
    await new Promise((r) => setTimeout(r, 250));
    const afterScroll = await page.evaluate(SCROLL_STRUCTURE, 'permission-guide');
    assert.deepEqual(afterScroll.header, beforeScroll.header,
      '正文滚到底后标题栏不该动(标题栏必须固定)');
    assert.deepEqual(afterScroll.footer, beforeScroll.footer,
      '正文滚到底后操作栏不该动(操作栏必须固定)');
    assert.ok(afterScroll.footer.bottom <= afterScroll.viewportH,
      `操作栏被长文顶到屏幕外了(bottom=${afterScroll.footer.bottom} > 视口高 ${afterScroll.viewportH})`);

    // ── 判据 ⑤:指引页**不是黑底弹窗**,而且长在步骤卡片里 ──
    const overlays = await page.evaluate(BLACK_OVERLAY_COUNT);
    assert.equal(overlays, 0, `指引页不该有黑底遮罩浮层(现在有 ${overlays} 个)—— 用户口径:不要单独写一个黑底界面`);
    const inCard = await page.evaluate(INSIDE_STEP_CARD, 'permission-guide');
    assert.ok(inCard, '指引页应该长在步骤卡片(.rounded-4xl)里面,而不是浮在卡片外面');

    // ── 指引页里的按钮:「自动化」和「打开 Safari」都能点到 ──
    await page.evaluate(() => {
      const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('打开 Safari'));
      if (btn) btn.click();
    });
    await new Promise((r) => setTimeout(r, 200));
    const afterSafari = await page.evaluate(() => window.__calls);
    assert.equal(afterSafari.openSafari, 1, '指引页的「打开 Safari」按钮没生效');

    // ── 判据 ⑥:点「返回」→ 指引页消失,第 4 页内容回来 ──
    await page.evaluate(() => {
      const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '返回');
      if (btn) btn.click();
    });
    // 退场动画 0.4s + 余量:退场期间元素**还在 DOM 里**(AnimatePresence 挂着它),
    // 所以这里必须等动画走完再断言「没了」。
    await new Promise((r) => setTimeout(r, 1000));
    const gone = await page.evaluate(() => !document.querySelector('[data-testid="permission-guide"]'));
    assert.ok(gone, '点「返回」后指引页应该消失');
    const backText = await page.evaluate(() => document.body.innerText);
    assert.ok(backText.includes('键盘输入'), '点「返回」后应该回到第 4 页(键盘输入)');

    // ── 判据 ④:功能失败原因旁边给的是「查看权限指引」入口,点它进指引页 ──
    const linkClicked = await page.evaluate(() => {
      const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '查看权限指引');
      if (!btn) return false;
      btn.click();
      return true;
    });
    assert.ok(linkClicked, '功能失败时没有「查看权限指引」入口');
    await new Promise((r) => setTimeout(r, 400));
    const guideAgain = await page.evaluate(GUIDE_TEXT);
    assert.ok(guideAgain.includes('允许来自 Apple Events 的 JavaScript'),
      '点「查看权限指引」没有进到指引页');
  } finally {
    await browser.close();
    server.close();
  }
});

test('用户协议:组件内呈现(不是黑底弹窗),「我同意」真的走流程', async (t) => {
  assert.ok(
    fs.existsSync(path.join(DIST, 'index.html')),
    '没有 ' + DIST + '/index.html —— 先跑 `npm run build` 再跑这条用例'
  );
  const { resolveExecutablePath } = require('../chrome-path.cjs');
  const executablePath = resolveExecutablePath();
  assert.ok(executablePath, '找不到 Chrome(puppeteer 没装好?)');

  const server = await serveDist(DIST);
  const base = 'http://127.0.0.1:' + server.address().port + '/';
  const browser = await puppeteer.launch({ headless: true, executablePath, args: ['--no-sandbox'] });
  // 未激活 ⇒ 停在第 1 页,才看得到「开始试用」入口
  const page = await openApp(browser, base, SNAPSHOT_UNACTIVATED);

  try {
    // ── 判据 ⑦:点「开始试用」→ 用户协议在**组件内**呈现 ──
    const started = await page.evaluate(() => {
      const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('开始试用'));
      if (!btn) return false;
      btn.click();
      return true;
    });
    assert.ok(started, '第 1 页找不到「开始试用」按钮');
    await new Promise((r) => setTimeout(r, 500));

    const agreement = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="user-agreement"]');
      return el ? el.innerText : '';
    });
    assert.ok(agreement.includes('用户协议'), '点「开始试用」后没有出现用户协议');
    assert.ok(agreement.includes('我同意'), '用户协议里没有「我同意」按钮');

    // 不该有黑底遮罩(用户口径:不要单独写一个黑底界面)
    const overlays = await page.evaluate(BLACK_OVERLAY_COUNT);
    assert.equal(overlays, 0, `用户协议不该有黑底遮罩浮层(现在有 ${overlays} 个)`);
    // 而且它长在步骤卡片里
    const inCard = await page.evaluate(INSIDE_STEP_CARD, 'user-agreement');
    assert.ok(inCard, '用户协议应该长在步骤卡片(.rounded-4xl)里面,而不是浮在卡片外面');

    // 协议正文里不该出现 markdown 星号(粗体要渲染成真正的 <strong>)
    assert.ok(!agreement.includes('**'), '用户协议里出现了 markdown 星号(界面层不渲染 markdown)');
    assert.ok(
      await page.evaluate(() => !!document.querySelector('[data-testid="user-agreement"] strong')),
      '用户协议里的粗体应该渲染成真正的 <strong>,不是把 `**` 原样吐出来'
    );

    // ── 判据 ⑨:协议正文**不得出现 markdown 标记** ──
    // 旧实现:正文是一整段 markdown 纯文本,`## 1. 重要提示`、`- 试用时长：604800s`
    // 这些标记**原样显示**,标题和正文一样大。
    assert.ok(!agreement.includes('##'), '用户协议里出现了 markdown 标题标记「##」');
    assert.ok(!/^\s*[-*+]\s/m.test(agreement), '用户协议里出现了 markdown 列表标记(行首的 - / * / +)');
    assert.ok(!agreement.includes('**'), '用户协议里出现了 markdown 粗体标记「**」');

    // ── 判据 ⑩:必须渲染成**真标题 + 真列表** ──
    const structure = await page.evaluate(() => {
      const root = document.querySelector('[data-testid="user-agreement"]');
      return {
        h4: root.querySelectorAll('h4').length,
        ul: root.querySelectorAll('ul').length,
        li: root.querySelectorAll('li').length,
        firstHeading: root.querySelector('h4') ? root.querySelector('h4').textContent.trim() : '',
      };
    });
    assert.ok(structure.h4 >= 7,
      `协议里应该有真标题(<h4>),现在只有 ${structure.h4} 个 —— 标题不能跟正文一样大`);
    assert.ok(structure.ul >= 2 && structure.li >= 6,
      `协议里应该有真列表(<ul>/<li>),现在 ul=${structure.ul} li=${structure.li}`);
    assert.ok(structure.firstHeading.includes('重要提示'),
      `协议的第一个标题应该是「1. 重要提示」,现在是「${structure.firstHeading}」`);

    // ── 判据 ⑬:试用期显示成「7 天」,不是「604800s」 ──
    assert.ok(/试用时长：\s*7\s*天/.test(agreement), '试用期没写成「7 天」');
    assert.ok(!agreement.includes('604800'), '协议里还在写「604800s」这种秒数');

    // ── 判据 ⑭:协议必须有**字号层级**(章节标题比正文大) ──
    // 上一版章节标题和正文都是 14px,只靠加粗区分 ⇒ 用户判「丑死了」。
    const agreeType = await page.evaluate(TYPE_SCALE, 'user-agreement');
    assert.ok(agreeType, '量不到协议的字号');
    assert.ok(agreeType.head > agreeType.bodyMax,
      `协议章节标题必须比正文大(现在 ${agreeType.head}px vs 正文 ${agreeType.bodyMax}px)—— 标题和正文一样大就是一堵字墙`);

    // ── 判据 ⑮:协议的间距也必须有层级(节 > 段 > 列表项) ──
    const agreeSpacing = await page.evaluate(SPACING_SCALE, 'user-agreement');
    assert.ok(agreeSpacing, '量不到协议的间距');
    assert.ok(agreeSpacing.l1 !== null && agreeSpacing.l2 !== null,
      `量不到协议的间距层级(${JSON.stringify(agreeSpacing)})`);
    assert.ok(agreeSpacing.l1 > agreeSpacing.l2,
      `协议「节与节」的间距(${agreeSpacing.l1}px)必须大于「段与段」(${agreeSpacing.l2}px)—— 留白要分出层级,不是到处一样多`);
    if (agreeSpacing.l3 !== null) {
      assert.ok(agreeSpacing.l2 > agreeSpacing.l3,
        `协议「段与段」的间距(${agreeSpacing.l2}px)必须大于「列表项之间」(${agreeSpacing.l3}px)`);
    }

    // ── 判据 ⑪:协议页**只有一条滚动条**(外层不滚,正文自己滚) ──
    const agreeScroll = await page.evaluate(SCROLL_STRUCTURE, 'user-agreement');
    assert.ok(agreeScroll, '量不到协议页的滚动结构');
    assert.equal(agreeScroll.wrapperScrolls, false,
      `外层步骤内容区不该自己滚(现在 overflowY=${agreeScroll.wrapperOverflowY})—— 滚动只在正文里`);
    assert.equal(agreeScroll.bodyScrolls, true,
      `正文区必须自己滚(overflowY=${agreeScroll.bodyOverflowY}, scrollHeight=${agreeScroll.bodyScrollHeight}, clientHeight=${agreeScroll.bodyClientHeight})`);

    // ── 判据 ⑯:标题栏↔正文、正文↔操作栏 都得有留白(不贴边) ──
    assert.ok(agreeScroll.headerToBody >= 24,
      `标题栏和正文之间太挤了(只有 ${agreeScroll.headerToBody}px)—— 用户口径:「你不会留白吗?」`);
    assert.ok(agreeScroll.bodyToFooter >= 24,
      `正文和操作栏之间太挤了(只有 ${agreeScroll.bodyToFooter}px)`);

    // ── 判据 ⑰:左右留白(两边都够远 + 左右对称) ──
    assertHorizontalInset(
      await page.evaluate(HORIZONTAL_INSET, 'user-agreement'),
      '协议页'
    );

    // ── 判据 ⑱:操作栏内容上下都要有留白,且与正文末段那侧对称 ──
    // 用户口径:「拒绝和同意的按钮应该也向上留白啊」
    // 旧实现:分隔线到按钮顶只有 17px、按钮底离卡片下边缘只有 1px。
    assertFooterPadding(
      await page.evaluate(FOOTER_PADDING, 'user-agreement'),
      '协议页'
    );

    // ── 判据 ⑫:标题栏与操作栏**固定**(正文滚到底后位置不动、仍在视口内) ──
    const beforeScroll = agreeScroll;
    assert.ok(beforeScroll.header, '协议页没有标题栏');
    assert.ok(beforeScroll.footer, '协议页没有操作栏');
    assert.ok(await page.evaluate(SCROLL_BODY_TO_END, 'user-agreement'), '协议正文区找不到');
    await new Promise((r) => setTimeout(r, 250));
    const afterScroll = await page.evaluate(SCROLL_STRUCTURE, 'user-agreement');
    assert.deepEqual(afterScroll.header, beforeScroll.header,
      '正文滚到底后标题栏不该动(标题栏必须固定)');
    assert.deepEqual(afterScroll.footer, beforeScroll.footer,
      '正文滚到底后操作栏不该动(操作栏必须固定)');
    assert.ok(afterScroll.footer.bottom <= afterScroll.viewportH,
      `操作栏被长文顶到屏幕外了(bottom=${afterScroll.footer.bottom} > 视口高 ${afterScroll.viewportH})`);
    // 操作栏里的按钮(「拒绝 / 我同意」)必须还在 —— 这正是旧布局里被长文顶没的那排按钮
    for (const b of afterScroll.footerButtons) {
      const before = beforeScroll.footerButtons.find((x) => x.text === b.text);
      assert.deepEqual(b, before, `正文滚到底后按钮「${b.text}」的位置变了(操作栏必须固定)`);
      assert.ok(b.bottom <= afterScroll.viewportH,
        `按钮「${b.text}」被长文顶到屏幕外了(bottom=${b.bottom} > 视口高 ${afterScroll.viewportH})`);
    }
    const acceptStill = afterScroll.footerButtons.find((b) => b.text === '我同意');
    assert.ok(acceptStill, '协议页里找不到「我同意」按钮');
    assert.ok(acceptStill.bottom <= afterScroll.viewportH,
      '「我同意」被长文顶到屏幕外了 —— 这正是要修的那个毛病');

    // ── 判据 ⑧:点「我同意」→ 真的调了 startTrial,协议页消失 ──
    await page.evaluate(() => {
      const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '我同意');
      if (btn) btn.click();
    });
    await new Promise((r) => setTimeout(r, 600));
    const calls = await page.evaluate(() => window.__calls);
    assert.equal(calls.startTrial, 1, '点「我同意」没有走 startTrial');
    const gone = await page.evaluate(() => !document.querySelector('[data-testid="user-agreement"]'));
    assert.ok(gone, '点「我同意」后协议页应该消失');
  } finally {
    await browser.close();
    server.close();
  }
});
