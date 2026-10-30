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
const mainMm = read('mac-coregraphics/src/main.mm');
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

test('全局热键的归属有仲裁(否则两个版本会同时响应)', () => {
  // macOS 允许多个 App 登记同一个全局热键(Carbon `RegisterEventHotKey` 的文档:
  //「The same hot key can, however, be registered by multiple applications.」)
  // ⇒ 两个版本都登记 ⌃S / ⌃D ⇒ **两个都会触发**
  // ⇒ 「默认执行」回放两遍(往用户屏幕上点两遍)、「剪贴板直入」敲两遍。
  //
  // ⇒ 规则:**起得更早的那个拥有**。
  // ⚠️ 不能只做「检测到对方在跑就让位」—— 两边同时做会**互相让位**
  // ⇒ 谁都不拥有(实测踩过:两个 App 都开着时快捷键全哑)。
  // ⇒ 必须有**仲裁**:比进程启动时间(`ps -o etime=`),谁更早谁拥有。
  assert.match(
    mainJs,
    /function shouldOwnHotkeys\(\)/,
    '没有归属判定 —— 两个版本会同时响应 ⌃S / ⌃D'
  );
  assert.match(
    mainJs,
    /function otherEditionPid\(\)/,
    '没有「另一个版本的进程 id」的检测'
  );
  // 检测按**进程名**查 Tauri 版(与本版的进程名不会互相误命中)。
  assert.match(
    mainJs,
    /pgrep'\s*,\s*\['-f'\s*,\s*'simuinput-tauri'\]/,
    "检测不是按 Tauri 版的进程名('simuinput-tauri')查的 —— 认错了对象"
  );
  // ⚠️ 方向**不能反**:`ps -o etime=` 是「越大 = 起得越早」,
  // 而 `mine < theirs` 判成的是「**后**起的那个拥有」⇒ 与规则相反。
  // ⇒ 这里不搜字符串,改成**真的跑一遍判定函数**(见下面那条用例)。
  assert.match(
    mainJs,
    /decideHotkeyOwner\(mine, theirs, process\.pid, other\)/,
    '归属判定没有走统一的判定函数 —— 方向对不对没人验得了'
  );
  // 拿到所有权 ⇒ 登记;让位 ⇒ 注销(不然旧的还留着)。
  assert.match(
    mainJs,
    /function syncHotkeyOwnership\(\)/,
    '没有同步归属的函数 —— 登记/注销不会跟着所有权走'
  );
  assert.match(
    mainJs,
    /own\s*&&\s*!hotkeysRegistered[\s\S]{0,200}?registerHotkeys\(\)/,
    '拿到所有权时没有登记全局热键'
  );
  assert.match(
    mainJs,
    /!own\s*&&\s*hotkeysRegistered[\s\S]{0,200}?unregisterHotkeys\(\)/,
    '让位时没有注销全局热键 —— 两个版本仍会同时响应'
  );
  // 要能自愈:一方退出后另一方自动接管 ⇒ 得定期重查。
  assert.match(
    mainJs,
    /setInterval\(syncHotkeyOwnership/,
    '没有定期重查归属 —— 一方退出后另一个不会接管(得重开 App)'
  );
});

test('归属判定的「先后」方向不能反(反了就变成后起的那个拥有)', () => {
  // ⚠️ 这一条是**真的踩过的坑**:第一版写的是 `mine < theirs`,
  // 而 `ps -o etime=`(运行时长)是「越大 = 起得越早」⇒
  // `mine < theirs` 判成的是「**后**起的那个拥有」,与规则相反。
  //
  // ⇒ 判据不能只是「搜到 `mine < theirs` 就当通过」(那等于把 bug 钉死)。
  // ⇒ 这里**真的跑一遍判定函数**,拿具体数值验方向。
  const { decideHotkeyOwner } = require(path.join(ROOT, 'shortcut-ownership.cjs'));

  // `parseLstart` 产出的 key 是「年+月+日+时分秒」⇒ **越小 = 越早**。
  const earlier = 20261027083840;
  const later = 20261027083940;
  assert.equal(
    decideHotkeyOwner(earlier, later, 10, 20),
    true,
    '起得更早的那个没有拥有 —— 方向反了(后起的那个反而拥有 ⇒ 与规则相反)'
  );
  assert.equal(
    decideHotkeyOwner(later, earlier, 10, 20),
    false,
    '起得更晚的那个仍然拥有 —— 方向反了'
  );
  // 同一秒启动 ⇒ 按 pid 兜底(小的赢)——
  // 保证同一时刻**有且只有一个**拥有者(不会出现「都让 ⇒ 谁都不拥有」)。
  assert.equal(decideHotkeyOwner(earlier, earlier, 10, 20), true, '同一秒时 pid 小的那个没有拥有');
  assert.equal(decideHotkeyOwner(earlier, earlier, 20, 10), false, '同一秒时 pid 大的那个仍然拥有');
});

test('「谁起得更早」用绝对启动时刻(lstart),不能用运行时长(etime)', () => {
  // `ps -o etime=` 是**活的** —— 每秒跳一次。两个版本各自读「我和对方」,
  // 两次读到的值可能差一秒 ⇒ **算出来的结论可能不一致** ⇒
  // 有一瞬间两边都以为该自己拥有 ⇒ 双回放。
  //
  // `ps -o lstart=` 是**死的**(启动时刻一辈子不变)⇒ 两个版本读到同一组数
  // ⇒ 结论必然一致。
  const { parseLstart } = require(path.join(ROOT, 'shortcut-ownership.cjs'));

  assert.doesNotMatch(
    mainJs,
    /'etime='/,
    "还在用 `ps -o etime=`(运行时长)—— 两次读到的值可能不同 ⇒ 结论可能不一致 ⇒ 会双响应"
  );
  assert.match(
    mainJs,
    /'lstart='/,
    '没有用 `ps -o lstart=`(绝对启动时刻)—— 两次读到的值必然相同'
  );
  // 解析器:认得 macOS 上 `ps -o lstart=` 的真实格式。
  assert.equal(parseLstart('Tue Oct 27 08:38:40 2026'), 20261027083840);
  // 日期是个位数时 `ps` 会打成两个空格("Oct  6")⇒ 也要认得出。
  assert.equal(parseLstart('Mon Oct  6 22:00:31 2026'), 20261006220031);
  // 解析不了 ⇒ null(调用方据此**保守让位**),不能瞎猜一个值。
  assert.equal(parseLstart('garbage'), null);
  assert.equal(parseLstart(''), null);
});

test('归属判定真的能读懂本机 `ps -o lstart=` 的输出', (t) => {
  // 上面那些是「按格式写的样例」—— 这一条拿**本机真实输出**走一遍:
  // 格式对不上(别的 macOS 版本、或字段变了)会当场暴露,而不是等出事。
  const { execFileSync } = require('node:child_process');
  const { parseLstart } = require(path.join(ROOT, 'shortcut-ownership.cjs'));

  let raw;
  try {
    raw = execFileSync('/bin/ps', ['-o', 'lstart=', '-p', String(process.pid)], {
      encoding: 'utf8',
    }).trim();
  } catch (e) {
    // ⚠️ 有些环境(沙箱/权限闸)不让从 node 里起 `/bin/ps` ⇒ 这一条**没法做**。
    // ⇒ **明着 skip**(不是悄悄算通过):报告里会显示 skipped + 原因。
    // (App 本身不受影响 —— 它是在用户自己的会话里跑的。)
    if (e && (e.code === 'EPERM' || e.code === 'EACCES')) {
      t.skip(`本机不允许从 node 里起 /bin/ps(${e.code}),跳过「本机真实格式」这一核对`);
      return;
    }
    throw e;
  }
  const key = parseLstart(raw);
  assert.ok(
    typeof key === 'number' && key > 0,
    `解析不了本机 \`ps -o lstart=\` 的输出:${JSON.stringify(raw)}`
  );
  // 解析出来的必须是**过去的时刻**(不是未来、也不是 1970)。
  const now = new Date();
  const parsed = new Date(
    Math.floor(key / 10000000000),
    Math.floor((key % 10000000000) / 100000000) - 1,
    Math.floor((key % 100000000) / 1000000),
    Math.floor((key % 1000000) / 10000),
    Math.floor((key % 10000) / 100),
    key % 100
  );
  assert.ok(parsed.getTime() <= now.getTime(), '解析出来的启动时刻在未来 —— 解析错了');
  assert.ok(
    now.getTime() - parsed.getTime() < 86400_000,
    '解析出来的启动时刻超过一天 —— 解析错了'
  );
});

test('逐字键入的间隔**可调**;0 = 整串一次发', () => {
  // ⚠️ 2026-10-30 **用户实测**:间隔 0(背靠背连发)⇒ **接收方 App 把事件丢掉** ——
  // 命中记录写着「已键入 28 个字符」,屏幕上一个字都没有。
  // ⇒ 「每字 30ms」是**必需的**(不是调优出来的),但它太慢(84 字 ≈ 2.5 秒)。
  // ⇒ 做法:间隔做成**可调**设置(`keyTypingIntervalMs`,默认 30 = 验证过能用的值);
  //   并且 **0 = 整串用一次多字符事件发出** —— 接收方只收到少量事件 ⇒ 不会被冲掉,
  //   也没有「一个字一个字慢慢冒」。
  //
  // ⚠️ 判据限定在 **SendText 的函数体**里(同一文件别处本来就有 sleep_for,
  //   全文件搜会误命中 —— 判据要盯变异点本身)。
  const sendText = mainMm.slice(mainMm.indexOf('Napi::Value SendText'));
  const body = sendText.slice(0, sendText.indexOf('\n}'));
  // ① 间隔是**参数**,不是写死的
  assert.match(
    body,
    /info\[1\][^;]*As<Napi::Number>\(\)\.Int32Value\(\)/,
    'SendText 没有从参数读「每字间隔」—— 间隔必须可调'
  );
  // ② 默认值 30(那是实测能用的值;两仓必须同口径)
  assert.match(
    mainMm,
    /constexpr int kKeyTypingDefaultIntervalMs\s*=\s*30;/,
    '默认每字间隔不是 30 —— 与 Tauri 版不同口径'
  );
  // ②' 缺省 fallback 必须**用常量名** —— 写成字面量的话,
  //     以后把常量改了这里不会跟着变(调不动间隔的暗坑)。
  assert.match(
    body,
    /int intervalMs = kKeyTypingDefaultIntervalMs;/,
    '缺省间隔写死了字面量 —— 改了常量不生效'
  );
  // ③ 间隔 > 0 时逐字停顿,用的就是**传进来的**间隔
  assert.match(
    body,
    /sleep_for\(std::chrono::milliseconds\(intervalMs\)\)/,
    '逐字停顿没有用传入的间隔 —— 间隔调不动'
  );
  // ④ 间隔 == 0 ⇒ 整串一次发(不是背靠背连发)
  assert.match(
    body,
    /if \(intervalMs == 0\)/,
    '没有「间隔 0 ⇒ 整串一次发」这条路 —— 0 会被背靠背连发发出去(接收方会丢)'
  );
  // 块大小两仓必须同口径(32)—— 太大收不进事件,太小就退化成"一个字一个字"
  assert.match(
    mainMm,
    /constexpr int kKeyTypingBulkChunkUnits\s*=\s*32;/,
    '整串一次发的块大小不是 32 —— 与 Tauri 版不同口径'
  );
  assert.match(
    body,
    /kKeyTypingBulkChunkUnits/,
    '整串一次发没有分块 —— 长文本可能超事件容量'
  );
  // 代理对保护:emoji 被劈成半个字符是最典型的坏结果
  // ⚠️ 判据匹配**代码形态**而不是字面量 —— 同一函数里那行注释
  //   本来就写着「高代理(0xD800..=0xDBFF)不能落在块尾」,
  //   搜 `/0xD800/` 会被注释误命中 ⇒ 把真正的保护删掉也照样绿。
  assert.match(
    body,
    /last >= 0xD800 && last <= 0xDBFF/,
    '分块没有保护代理对(高代理 0xD800..=0xDBFF)—— emoji 会被劈成半个字符'
  );
  // ⑤ 主进程从设置里读间隔,并在 ⌃D 路径上传下去
  assert.match(
    mainJs,
    /let keyTypingIntervalMsSetting\s*=\s*30;/,
    '主进程没有「每字间隔」这个设置 —— 间隔不可调'
  );
  assert.match(
    mainJs,
    /pinyinType\(t,\s*0,\s*!!autoSwitchImeSetting,\s*keyTypingIntervalMsSetting\)/,
    '⌃D 路径没有把设置里的间隔传下去'
  );
});

