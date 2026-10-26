/**
 * 录制「排除判定」的回归用例(2026-10-26 用户判定:
 * 「录制功能为什么点击多次只能录上两个?应该是出问题了」)。
 *
 * ## 这条用例盯的是什么
 *
 * 录制的排除矩形**不能只看几何位置**。
 *
 * 原来的判定是:`点落在自己窗口的矩形内 ⇒ 丢掉`。这在「自己的窗口压在别的
 * App 上面」时就是**错的** —— 用户在那个 App 里点到的坐标**恰好落在我们窗口
 * 的矩形内**,却**不是**点在我们的界面上,那些点击会被统统丢掉。
 *
 * 实测两个 App 的窗口都摆在屏幕右侧 x=700..1220,用户在浏览器里点页面时,
 * 大量点击被丢,最后只剩零星两条 ⇒ **「2」不是上限,是落点位置**。
 *
 * 修法(两仓同口径):
 *   排除 = 落在窗口矩形内 **且** 我们现在是**前台**;
 *   外加 500ms 的**宽限期**兜住「点自己窗口的按钮时,置前台发生在点击之后」
 *   那个竞态。
 *
 * ## 为什么用 C++ 用例 + 同一个头文件
 *
 * 判定逻辑放在 `mac-coregraphics/src/exclusion.h` 里:
 *   - 原生模块 `main.mm` **include 同一份**;
 *   - 本用例编译同一份去跑。
 * ⇒ **测的就是线上跑的那段**,不会出现「测的和跑的不是一个东西」。
 *
 * 跑法不需要装 App、不需要「辅助功能」权限 —— 纯逻辑,秒级出结果。
 *
 * ## 三条判据
 *
 * ① **真值表**:把 `shouldExclude` 的全部输入组合跑一遍(编译头文件那份)。
 * ② **产物一致**:构建出来的原生模块导出的 `shouldExclude` 必须给出**同样**的
 *    答案 —— 头文件改了但 `main.mm` 没重新编译时,这条会红。
 * ③ **没有另起一份**:原生模块源码里必须真的 include 那个头文件并调用它,
 *    不许自己抄一份判定逻辑。
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const HEADER = path.join(ROOT, 'mac-coregraphics', 'src', 'exclusion.h');
const TEST_SRC = path.join(ROOT, 'mac-coregraphics', 'test', 'exclusion_test.cpp');
const MAIN_SRC = path.join(ROOT, 'mac-coregraphics', 'src', 'main.mm');
const BUILT = path.join(ROOT, 'mac-coregraphics', 'build', 'Release', 'mac-coregraphics.node');

/** 真值表 —— 和 `exclusion_test.cpp` 里那张是同一张。 */
const TRUTH_TABLE = [
  // [inRect, active, focusAgeMs, 期望]
  [true, true, 0.0, true],
  [true, true, 1e9, true],
  [true, false, 10000.0, false],
  [true, false, 100.0, true],
  [true, false, 500.0, true],
  [true, false, 501.0, false],
  [false, true, 0.0, false],
  [false, false, 0.0, false],
];

/**
 * 「点本窗口把 App 拉到前台」的那一下要不要撤掉 —— 真值表。
 * [mouseDown, recording, hasLast, lastInRect, 期望]
 */
const DROP_TABLE = [
  // [mouseDown, recording, lastInRect, lastAgeMs, 期望]
  [true, true, true, 0, true],
  [false, true, true, 0, false],
  [true, false, true, 0, false],
  [true, true, false, 0, false],
  [true, true, true, 301, false],
  [true, true, true, 300, true],
];

/**
 * 建一个**本用例专属**的临时目录,跑完删掉。
 *
 * 删之前核实:路径在系统临时目录下、名字是本用例的固定前缀、不是符号链接。
 */
function withTempDir(fn) {
  const base = fs.realpathSync(os.tmpdir());
  const dir = fs.mkdtempSync(path.join(base, 'cnc-exclusion-'));
  try {
    return fn(dir);
  } finally {
    const resolved = fs.realpathSync(dir);
    assert.ok(
      resolved.startsWith(base + path.sep) && path.basename(resolved).startsWith('cnc-exclusion-'),
      `临时目录不是本用例创建的(${resolved})——不许删`
    );
    assert.ok(!fs.lstatSync(resolved).isSymbolicLink(), '临时目录是符号链接——不许删');
    fs.rmSync(resolved, { recursive: true, force: true });
  }
}

test('排除判定:只有在「自己是前台」时,落在自己窗口上的点击才算点自己身上', () => {
  assert.ok(fs.existsSync(HEADER), '缺少 ' + HEADER);
  assert.ok(fs.existsSync(TEST_SRC), '缺少 ' + TEST_SRC);

  const result = withTempDir((dir) => {
    const bin = path.join(dir, 'exclusion_test');
    const build = spawnSync(
      'clang++',
      ['-std=c++17', '-O0', '-o', bin, TEST_SRC],
      { encoding: 'utf8' }
    );
    assert.strictEqual(
      build.status,
      0,
      '编译真值表用例失败:\n' + (build.stderr || build.stdout)
    );
    return spawnSync(bin, [], { encoding: 'utf8' });
  });

  assert.strictEqual(result.status, 0, '真值表用例没过:\n' + (result.stdout || result.stderr));
  assert.match(result.stdout, /全过/, '真值表用例没有跑完:\n' + result.stdout);
});

test('构建出来的原生模块:shouldExclude 与真值表一致(防止改了头文件没重新编译)', (t) => {
  if (!fs.existsSync(BUILT)) {
    t.skip('还没构建原生模块(跑 `npm run build:native` 之后再验这一条)');
    return;
  }
  let native;
  try {
    native = require(BUILT);
  } catch (e) {
    t.skip('原生模块在本机 Node 里加载不了(这次测不了): ' + e.message);
    return;
  }
  assert.strictEqual(
    typeof native.shouldExclude,
    'function',
    '原生模块没有导出 shouldExclude —— 判定没法在产物上核对'
  );
  for (const [inRect, active, age, expect] of TRUTH_TABLE) {
    const got = native.shouldExclude(inRect, active, age);
    assert.strictEqual(
      got,
      expect,
      `shouldExclude(${inRect}, ${active}, ${age}) 应为 ${expect},实际 ${got}`
    );
  }
  assert.strictEqual(
    typeof native.shouldDropActivationClick,
    'function',
    '原生模块没有导出 shouldDropActivationClick —— 「激活我们的那一下」没法在产物上核对'
  );
  for (const [mouseDown, recording, lastInRect, lastAgeMs, expect] of DROP_TABLE) {
    const got = native.shouldDropActivationClick(mouseDown, recording, lastInRect, lastAgeMs);
    assert.strictEqual(
      got,
      expect,
      `shouldDropActivationClick(${mouseDown}, ${recording}, ${lastInRect}, ${lastAgeMs}) ` +
        `应为 ${expect},实际 ${got}`
    );
  }
});

test('原生层真的会在「变前台」那一刻撤掉那一下点击', () => {
  const src = fs.readFileSync(MAIN_SRC, 'utf8');
  // 只看 SetWindowActive 的函数体 —— 整个文件里搜会误命中别处。
  const start = src.indexOf('Napi::Value SetWindowActive');
  assert.ok(start >= 0, '没找到 SetWindowActive');
  const end = src.indexOf('\nNapi::Value ', start + 10);
  const body = src.slice(start, end < 0 ? undefined : end);
  assert.match(
    body,
    /dropActivationClick\(\)/,
    'SetWindowActive 里没有调用 dropActivationClick —— ' +
      '「点本窗口把 App 拉起来」的那一下不会被撤掉 ⇒ 点「结束」也会被计入次数'
  );
  // 撤掉那一下的前提是「鼠标此刻按着」⇒ **录制那个 tap** 必须监听鼠标抬起。
  // 只看 tap 创建那一句 —— 整个文件里搜会误命中发合成点击用的那个 MouseUp。
  const tapMask = src.match(
    /CGEventMaskBit\(kCGEventLeftMouseDown\)([^)]*kCGEventLeftMouseUp)?/
  );
  assert.ok(tapMask, '没找到录制 tap 的事件掩码');
  assert.match(
    tapMask[0],
    /kCGEventLeftMouseUp/,
    '录制 tap 没有监听鼠标抬起 —— 分辨不出「鼠标点击引起的变前台」和 cmd-tab'
  );
});

test('原生模块真的用的是那个头文件(不许自己抄一份判定)', () => {
  const src = fs.readFileSync(MAIN_SRC, 'utf8');
  assert.match(
    src,
    /#include\s+"exclusion\.h"/,
    'main.mm 没有 include exclusion.h —— 判定逻辑可能已经和用例跑的不是同一份'
  );
  assert.match(
    src,
    /cncShouldExclude\s*\(/,
    'main.mm 没有调用 cncShouldExclude —— 判定可能已经和用例跑的不是同一份'
  );
});

test('自检跑完必须把前台状态还原(不能留在假的上面)', () => {
  const src = fs.readFileSync(MAIN_SRC, 'utf8');
  assert.match(
    src,
    /savedWindowActive/,
    'main.mm 里找不到自检时保存的前台状态 —— 自检可能把状态留在假的上面'
  );
  assert.match(
    src,
    /g_windowActive\.store\(\s*savedWindowActive\s*\)/,
    '自检结束时没有把前台状态还原 —— 自检一跑,这个 App 就以为自己不是前台,' +
      '后面点「结束」按钮会被记成一次外部点击'
  );
  assert.match(
    src,
    /g_focusAtMs\.store\(\s*savedFocusAtMs\s*\)/,
    '自检结束时没有把「上次成为前台的时刻」还原'
  );
});
