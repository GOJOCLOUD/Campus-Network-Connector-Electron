/**
 * 快捷键**键位**的回归测试(静态检查)。
 *
 * ## 要盯住的行为
 *
 * 2026-10-26 用户口径:
 * > 「还原成 ctrl+D,容错大一点儿」
 *
 * ⇒ 剪贴板直入是 **⌃D**(**只要 Control,不要 Shift**);默认执行是 **⌃S**。
 *
 * ## 为什么必须能自动测
 *
 * 键位这件事上过一次当:2026-10-25 把 ⌃D 换成 ⌃⇧D,2026-10-26 又换回来。
 * 两次都是**手滑式**地改的 —— 改漏一处,症状是「按了没反应」,
 * 而界面上一个字都不会提示(快捷键坏了本来就是静默的)。
 *
 * 这条闸盯的是**键位本身**:
 *   ① 主进程登记的是哪两个组合键(以及**没有**登记旧的 ⌃⇧D);
 *   ② 触发路径**过了 latch**(否则按住 Ctrl 连按会连着回放 ⇒ 往屏幕上乱点);
 *   ③ 界面里那处应用内判定**不要** `e.shiftKey`;
 *   ④ 界面文案写的是 ⌃D(文案与实现对不上 = 排障时被带偏);
 *   ⑤ 诊断字段名与键位一致(`shortcutCtrlD`,不是 `shortcutCtrlShiftD`)。
 *
 * 全部是**静态**检查 —— 不装 App、不需要「辅助功能」权限、秒级出结果。
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const mainJs = read('main.js');
const appJsx = read('src/App.jsx');
const guideJsx = read('src/panels/PermissionGuide.jsx');

test('主进程登记的是 ⌃S 和 ⌃D', () => {
  assert.match(
    mainJs,
    /globalShortcut\.register\('Ctrl\+S'/,
    '主进程没有登记 Ctrl+S(默认执行/回放)'
  );
  assert.match(
    mainJs,
    /globalShortcut\.register\('Ctrl\+D'/,
    '主进程没有登记 Ctrl+D(剪贴板直入)—— 2026-10-26 起键位是 ⌃D'
  );
});

test('旧的 ⌃⇧D 不再登记(否则两个键位同时生效)', () => {
  assert.ok(
    !/globalShortcut\.register\('Ctrl\+Shift\+D'/.test(mainJs),
    '还在登记 Ctrl+Shift+D —— 键位有两个,用户按哪个都不确定'
  );
  assert.ok(
    !/globalShortcut\.register\('Ctrl\+Shift\+S'/.test(mainJs),
    '还在登记 Ctrl+Shift+S —— 键位有两个,用户按哪个都不确定'
  );
});

test('登记的回调过了 latch(按住 Ctrl 连按不会连着回放)', () => {
  // `fire()` 是所有登记回调的唯一入口 ⇒ 它必须先过 latch。
  //
  // ⚠️ 这里盯的是**守卫的形状**,不是「文件里出现过 latch.tryFire()」——
  // 后者连 `if (false && !latch.tryFire())` 这种**被短路**的写法也放过
  // (变异自检里真的漏过一次)。守卫必须是:
  //   「拿得到观察源 **且** latch 拒绝放行 ⇒ 直接 return,动作不执行」
  const start = mainJs.indexOf('const fire = (fn, name)');
  assert.ok(start >= 0, '找不到 fire() —— 登记回调的入口变了');
  const end = mainJs.indexOf('\n  };', start);
  const body = mainJs.slice(start, end < 0 ? undefined : end);
  assert.match(
    body,
    /if\s*\(\s*canLatch\s*&&\s*!\s*latch\.tryFire\(\)\s*\)/,
    'fire() 没有按「拿得到观察源 且 latch 拒绝」这个形状守门 —— ' +
      '按住 Ctrl 连按会连着触发「默认执行」(回放 ⇒ 乱点)'
  );
  // 守门那一段必须**真的 return**(不 return 就只是记了个状态,动作照样执行)。
  const guard = body.slice(body.indexOf('if (canLatch'));
  assert.match(
    guard.slice(0, guard.indexOf('}')),
    /\breturn\b/,
    'latch 守门那一段没有 return —— 动作照样会执行,latch 白设'
  );
});

test('界面里那处应用内判定是 ⌃D(不要 Shift)', () => {
  assert.match(
    appJsx,
    /e\.ctrlKey\s*&&\s*e\.code\s*===\s*'KeyD'/,
    "界面里没有 'e.ctrlKey && e.code === \\'KeyD\\'' 这条判定"
  );
  // 限定作用域:只看那条判定所在的这一行 —— 全文件搜 `shiftKey` 会误命中别的代码。
  const line = appJsx
    .split('\n')
    .find((l) => l.includes("e.code === 'KeyD'"));
  assert.ok(line, '找不到 KeyD 的判定那一行');
  assert.ok(
    !line.includes('shiftKey'),
    `KeyD 的判定里还带着 Shift: ${line.trim()} —— 键位已经改成只要 Control`
  );
});

test('界面文案写的是 ⌃D', () => {
  assert.match(
    guideJsx,
    /剪贴板直入（⌃D）/,
    '权限指引里写的不是「剪贴板直入（⌃D）」—— 文案与实现对不上'
  );
  assert.ok(
    !guideJsx.includes('⌃⇧D'),
    '权限指引里还留着 ⌃⇧D —— 那是旧键位'
  );
});

test('诊断字段名与键位一致(shortcutCtrlD)', () => {
  assert.match(
    mainJs,
    /shortcutCtrlD:\s*shortcutStatus\.ctrlD/,
    "诊断载荷里没有 shortcutCtrlD —— 排障时看不到 '这个键有没有注册成功'"
  );
  assert.ok(
    !mainJs.includes('shortcutCtrlShiftD'),
    '诊断字段还叫 shortcutCtrlShiftD —— 键位已经是 ⌃D 了,名字会带偏排障'
  );
});

test('启动日志那一行写的是 Ctrl+D', () => {
  assert.match(
    mainJs,
    /\[shortcut\] Ctrl\+S=\$\{ok1\} Ctrl\+D=\$\{ok2\}/,
    '启动日志里的键位不是 Ctrl+D —— 故障排查文档按这行写'
  );
});
