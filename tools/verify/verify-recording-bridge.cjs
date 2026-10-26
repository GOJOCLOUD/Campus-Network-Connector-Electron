/**
 * 录制链路的**接线**不变量(静态检查)。
 *
 * ## 为什么要有这条
 *
 * 「点多次只录上两个」的修复是**一串接线**:
 *
 *   窗口 focus/blur ──→ 原生层「我们是不是前台」 ──→ 排除判定
 *                                        └──→ 前端查 tapFailed、显示被排除数
 *
 * 前面那些用例(真值表 / 界面用例)各自只验一段:
 * 真值表验的是**判定本身**对不对,界面用例验的是**界面**会不会如实显示。
 * 但**中间那根线**没人验 —— 比如 `setWindowActive` 压根没被调用,
 * 那原生层里的 `active` 永远是初始值,判定看着对、实际 bug 还在。
 *
 * 所以这条用例查的是**接线**:
 *   ① preload 用的每个录制通道,主进程**真的注册了**;
 *   ② 「开始录制」这条通道**不许吞异常**(吞了就变回静默失败);
 *   ③ 主进程**真的**在窗口 focus/blur 时把状态推给原生层;
 *   ④ 原生模块**真的导出了**这两个新能力;
 *   ⑤ 界面**真的**去查 `tapFailed`、**真的**去读被排除的点击数。
 *
 * 全部是**静态**检查 —— 不装 App、不需要「辅助功能」权限、秒级出结果。
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const preload = read('preload.js');
const main = read('main.js');
const mainMm = read('mac-coregraphics/src/main.mm');
const appJsx = read('src/App.jsx');

/** 录制用到的全部通道 */
const CHANNELS = [
  'native:startRecording',
  'native:stopRecording',
  'native:getRecordingClicks',
  'native:clearRecordingClicks',
  'native:removeRecordingClick',
  'native:isRecording',
  'native:tapFailed',
  'native:excludedClickCount',
];

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

test('录制通道:preload 用的每个通道主进程都注册了', () => {
  for (const ch of CHANNELS) {
    assert.match(
      preload,
      new RegExp(`ipcRenderer\\.invoke\\(\\s*['"]${esc(ch)}['"]`),
      `preload 里用了 ${ch},但主进程没注册它`
    );
    assert.match(
      main,
      new RegExp(`ipcMain\\.handle\\(\\s*['"]${esc(ch)}['"]`),
      `主进程没有处理 ${ch}`
    );
  }
});

test('开始录制这条通道不许吞异常(吞了就变回静默失败)', () => {
  // 把 `native:startRecording` 那个 handler 的函数体抠出来
  const m = main.match(
    /ipcMain\.handle\(\s*['"]native:startRecording['"][\s\S]*?\n\}\);/
  );
  assert.ok(m, '没找到 native:startRecording 的 handler');
  const body = m[0];
  assert.match(
    body,
    /nativeCallStrict\(\s*['"]startRecording['"]/,
    '开始录制用的是会吞异常的 nativeCall —— 原生层报错也会被吞掉,' +
      '界面照样显示「录制已开始」(静默失败)'
  );
});

test('主进程真的在窗口 focus/blur 时把前台状态推给原生层', () => {
  // 不用 assert.match —— 失败时它会把整个 main.js 吐出来(几万字),没法看。
  const has = (re, what) =>
    assert.ok(re.test(main), what);
  has(
    /on\(\s*['"]focus['"][\s\S]{0,160}?setWindowActive['"]\s*,\s*true\s*\)/,
    '窗口 focus 时没有把「我们是前台」推给原生层 —— 排除判定会一直用初始值'
  );
  has(
    /on\(\s*['"]blur['"][\s\S]{0,160}?setWindowActive['"]\s*,\s*false\s*\)/,
    '窗口 blur 时没有把「我们不是前台」推给原生层'
  );
});

test('原生模块真的导出了这两个新能力', () => {
  assert.match(
    mainMm,
    /exports\.Set\(\s*['"]setWindowActive['"]/,
    '原生模块没有导出 setWindowActive'
  );
  assert.match(
    mainMm,
    /exports\.Set\(\s*['"]excludedClickCount['"]/,
    '原生模块没有导出 excludedClickCount'
  );
  // 导出名字拼错的话,主进程调的是 undefined ⇒ nativeCall 只会打一条 warn,
  // 界面上「已忽略 N 次」永远是 0。
  assert.match(main, /nativeCall\(\s*['"]setWindowActive['"]/);
  assert.match(main, /nativeCall\(\s*['"]excludedClickCount['"]/);
});

test('界面真的去查 tapFailed、真的去读被排除的点击数', () => {
  assert.match(
    appJsx,
    /cnc\.tapFailed\(\)/,
    '界面从不查 tapFailed —— 监听失败时界面会一直显示「录制中」(静默失败)'
  );
  assert.match(
    appJsx,
    /cnc\.excludedClickCount\(/,
    '界面从不读被排除的点击数 —— 用户看不到「少的那几条去哪了」'
  );
});
