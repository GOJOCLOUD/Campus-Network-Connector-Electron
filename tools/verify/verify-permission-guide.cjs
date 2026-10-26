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

async function openApp(browser, base, snapshot) {
  const page = await browser.newPage();
  await page.setViewport({ width: 520, height: 900 });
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
