/**
 * Control 观察器 + 闩锁兜底的**接线**不变量(静态检查)。
 *
 * ## 要盯住的行为
 *
 * 2026-11-02 实测事故:**⌃D 连着命中 14 次之后再按就没反应了。**
 * App 自己落的 `diag.json` 里 `tap.alive=true` 但 `latchArmed=false`
 * ⇒ 观察器活着,闩锁锁着 ⇒ 插件回调照常触发,但被**静默拒掉**。
 *
 * 根因:闩锁的解锁**只有**一条路(事件边沿),而那一条路会丢
 * (tap 被系统关掉 / 重建窗口内的按键 / 安全输入期间一个事件都没有)
 * ⇒ 丢一次 ⇒ **永远锁着** ⇒ 快捷键永久失灵,且界面一句提示都没有。
 *
 * 所以现在有**两路**来源:
 *   ① 事件边沿(快路径)—— 只读 tap 送来的 Control 按下/松开;
 *   ② **兜底轮询** —— 直接问系统「物理上 Control 现在按着没有」。
 *
 * ## 为什么必须有这条(静态检查)
 *
 * 单测只验**纯状态机**(`shortcut-latch.cjs`)。但真正出事的是**接线**:
 * 轮询没被接上、读的不是**物理**状态、tap 被关掉后不重建 ——
 * 这些单测全都发现不了(单测里的 latch 是孤立的)。
 *
 * 这条用例盯的是**接线形状**:
 *   ① 物理状态读的是 **HIDSystemState**(硬件),不是 CombinedSessionState
 *      (后者会把别的 App 合成的修饰键也算进来 ⇒ 「没按着」永远不成立);
 *   ② tap 被系统关掉之后会**重建**(旧版:线程直接退出 ⇒ 再也没有边沿);
 *   ③ 重建后基线按**物理状态**校正(否则下一下真正的「松开」会被丢掉);
 *   ④ 主进程**真的**把轮询接上了(周期 = `CONTROL_POLL_MS`);
 *   ⑤ 诊断字段是**活的**(不是启动时的常量 —— 旧版会误导排查)。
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
const latchCjs = read('shortcut-latch.cjs');

/** 从某个标记开始,取到该函数/块结束(列 0 的 `}`)。 */
function blockFrom(text, marker) {
  const start = text.indexOf(marker);
  assert.ok(start >= 0, `找不到 ${marker}`);
  const end = text.indexOf('\n}', start);
  return text.slice(start, end < 0 ? undefined : end);
}

test('物理状态读的是硬件状态(HIDSystemState),不是会话合并状态', () => {
  // ⚠️ `kCGEventSourceStateCombinedSessionState` 会把**别的 App 合成的**
  // 修饰键也算进去(我们自己回放时就在合成按键)⇒
  // 「Control 没按着」这个判断**永远不成立** ⇒ 兜底解锁形同虚设。
  assert.match(
    mainMm,
    /CGEventSourceFlagsState\(kCGEventSourceStateHIDSystemState\)/,
    '物理状态读的不是硬件状态 —— 会把合成的修饰键也算进来 ⇒ 兜底永远不生效'
  );
  assert.ok(
    !/CGEventSourceFlagsState\(kCGEventSourceStateCombinedSessionState\)/.test(mainMm),
    '用的是会话合并状态 —— 别的 App 合成的修饰键会把「没按着」永远顶掉'
  );
  assert.match(
    mainMm,
    /kCGEventFlagMaskControl/,
    '没有判 Control 那一位 —— 读到的是别的修饰键'
  );
});

test('tap 被系统关掉之后会重建(旧版这里线程就死了)', () => {
  const cb = blockFrom(mainMm, 'static CGEventRef controlTapCallback');
  // ⚠️ 旧版在这里把 `g_controlWatchRunning` 置 false ⇒ 整条观察线程退出
  // ⇒ 之后**再也不会有 Control 的边沿** ⇒ 闩锁永远锁着 ⇒ 快捷键永久失灵。
  assert.ok(
    !/g_controlWatchRunning\s*=\s*false/.test(cb),
    'tap 被关掉时把观察线程停了 —— 之后一个边沿都收不到 ⇒ 快捷键会永久失灵'
  );
  assert.match(
    cb,
    /g_controlTapDisabled\s*=\s*true/,
    'tap 被关掉时没有标记「这一只 tap 完了」—— 外层循环不知道要重建'
  );

  const thread = blockFrom(mainMm, 'static void controlWatchThreadFunc');
  // 重建 = 建 tap 的那几行在**循环里面**。
  assert.match(
    thread,
    /while\s*\(g_controlWatchRunning\.load\(\)\)/,
    '观察线程没有外层循环 —— tap 被关掉之后不会重建'
  );
  const loopAt = thread.indexOf('while (g_controlWatchRunning.load())');
  const tapAt = thread.indexOf('CGEventTapCreate(');
  assert.ok(
    loopAt >= 0 && tapAt > loopAt,
    '建 tap 不在循环里面 —— 只建一次,tap 被关掉就彻底没了'
  );
  assert.match(
    thread,
    /CGEventTapEnable\(tap,\s*true\)/,
    '重建之后没有重新启用 tap —— 重建出来的是个不会工作的 tap'
  );
});

test('重建之后基线按物理状态校正(否则下一下「松开」会被丢掉)', () => {
  const thread = blockFrom(mainMm, 'static void controlWatchThreadFunc');
  assert.match(
    thread,
    /g_controlDown\.store\(controlKeyHeldPhysically\(\)\)/,
    '重建之后没有按物理状态校正基线 —— 边沿检测会漏掉真正的「松开」⇒ 闩锁卡死'
  );
});

test('主进程把兜底轮询接上了(周期 = CONTROL_POLL_MS)', () => {
  // 判据限定在**轮询那一段**里 —— main.js 里还有别的 setInterval。
  const pollAt = mainJs.indexOf("nativeCall('controlKeyHeld')");
  assert.ok(pollAt >= 0, '主进程没有读物理 Control 状态 —— 兜底轮询没接上');
  const region = mainJs.slice(Math.max(0, pollAt - 1200), pollAt + 1200);
  assert.match(
    region,
    /latch\.onCtrlPoll\(held\)/,
    '读到了物理状态却没喂给闩锁 —— 兜底轮询没接上'
  );
  assert.match(
    region,
    /setInterval\([\s\S]{0,900}?CONTROL_POLL_MS/,
    '兜底轮询没有定时跑 —— 读到状态也没用'
  );
  assert.match(
    mainJs,
    /const CONTROL_POLL_MS\s*=\s*100;/,
    '轮询周期不是 100ms —— 与 Tauri 版不同口径'
  );
});

test('闩锁的兜底通道是单向的(只解锁,不负责「按下」)', () => {
  const fn = blockFrom(latchCjs, 'onCtrlPoll(held) {');
  assert.match(
    fn,
    /if\s*\(held\)\s*return false;/,
    '轮询读到「还按着」时没有直接返回 —— 兜底会误解锁 ⇒ 「按住 Ctrl 连按不连发」的保护被弄丢'
  );
  assert.match(
    fn,
    /if\s*\(!blocked\)\s*return false;/,
    '闩锁本来没锁时也会「解锁」—— 状态被改坏'
  );
  assert.match(
    fn,
    /blocked\s*=\s*false;[\s\S]{0,120}?armed\s*=\s*true;/,
    '兜底解锁没有同时清掉 blocked 并重新武装 —— 下一次触发还是会被挡住'
  );
});

test('诊断字段是活的(不是启动时的常量)', () => {
  // 旧版:`controlWatcherRunning` 是启动那一刻的常量 ⇒
  // 观察器死了它还报「在跑」⇒ 排查时被直接带偏(2026-11-02 事故的原因之一)。
  assert.match(
    mainJs,
    /shortcutStatus\.controlWatcherRunning\s*=\s*status\.running === true && status\.tapReady === true/,
    '诊断字段没有跟着原生层的实时状态更新 —— 观察器死了界面还显示「在跑」'
  );
  assert.match(
    mainMm,
    /Napi::Function::New\(env,\s*ControlWatchStatus\)/,
    '原生层没有导出观察器的实时状态 —— 诊断只能靠启动时的常量'
  );
});
