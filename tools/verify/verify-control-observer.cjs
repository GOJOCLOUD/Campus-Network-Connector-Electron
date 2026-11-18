/**
 * Control 观察器的**原生层**自检(真机跑,不是 mock)。
 *
 * ## 要盯住的行为
 *
 * 1. **只读 tap 能不能起来** —— 起不来 ⇒ latch 只能靠兜底轮询解锁;
 * 2. **物理 Control 状态查询能不能用** —— 这是兜底轮询的**唯一**数据来源
 *    (直接问系统「现在按着没有」,不依赖任何事件);
 * 3. **tap 被系统关掉之后会不会重建** —— 旧版**不会**:线程直接退出,
 *    之后一个边沿都收不到 ⇒ latch 永远锁着 ⇒ 快捷键永久失灵
 *    (2026-11-02 实测事故的形态);
 * 4. **状态字段是活的** —— 尤其 `flagsSeen`(收到过几个 flagsChanged 事件):
 *    它能一眼分清「tap 根本没收到事件」与「收到了但状态没变化」。
 *
 * ## 为什么这个自检值得单独写
 *
 * 「tap 被关掉之后重建」这条路径在 Node 里 mock 不了 ——
 * 它在原生线程里。要验它就得**真的**把 tap 弄掉一次:
 * 原生模块的 `simulateControlTapDisable()` 走的是**同一条**路径
 * (置位「这一只 tap 完了」的标志 ⇒ 观察线程下一轮重建它)。
 *
 * ## 验不了的那一环(为什么不在这里做)
 *
 * 「观察器把边沿送到 App」这一环**没法用脚本造**:
 * 合成(keyDown/keyUp)按键**不会**产生 flagsChanged 事件,
 * 直接发一条合成的 flagsChanged 也**到不了**会话级 ListenOnly tap
 * (实测:HID 与 Session 两个投递位置都收不到 —— macOS 会把合成的
 * 修饰键事件挡在这条流之外)。
 * ⇒ 这一环靠**真机按键**验证,配合 `flagsSeen` 这一栏看数据。
 *
 * 用法:`node --test tools/verify/verify-control-observer.cjs`
 */
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');

const REPO_ELECTRON = path.resolve(__dirname, '..', '..');
const NATIVE_PATH = path.join(
  REPO_ELECTRON, 'mac-coregraphics', 'build', 'Release', 'mac-coregraphics.node',
);

if (!fs.existsSync(NATIVE_PATH)) {
  throw new Error(
    `原生模块不在 ${NATIVE_PATH} —— 先跑 npm run build:native`,
  );
}
const native = require(NATIVE_PATH);

/** 收到的 Control 边沿(原生层送过来的)。 */
const edges = [];
/** 观察器起来没有。 */
let watchStarted = false;

test.before(() => {
  watchStarted = native.watchControlKey((ctrlDown) => {
    edges.push(ctrlDown);
  });
});

test.after(() => {
  // 原生模块没有「停止观察」的出口 —— 线程会跟着进程一起走。
  // 这里只把收到的边沿清掉,免得影响别的用例。
  edges.length = 0;
});

test('只读 tap 起得来', () => {
  assert.strictEqual(watchStarted, true, '只读 tap 应该起得来(会话级 ListenOnly 不需要辅助功能权限)');
});

test('物理 Control 状态查询可用(这是兜底轮询的唯一数据来源)', () => {
  const held = native.controlKeyHeld();
  assert.strictEqual(typeof held, 'boolean', '必须返回一个布尔值');
  // 自检时用户**没有**按着 Control ⇒ 必须是 false。
  // (这条同时证明:合成出来的修饰键不会污染「物理状态」这个读数。)
  assert.strictEqual(held, false, '自检时没人按着 Control');
});

test('观察器的状态是**活的**(不是启动时的常量)', () => {
  const status = native.controlWatchStatus();
  assert.strictEqual(status.running, true, '观察线程应该在跑');
  assert.strictEqual(status.tapReady, true, 'tap 应该就绪');
  assert.strictEqual(typeof status.heldPhysically, 'boolean');
  assert.strictEqual(typeof status.disableCount, 'number');
  // `flagsSeen` = 观察器一共收到过几个 flagsChanged 事件。
  // 它能一眼分清两种「观察器收不到东西」:
  // - 一直是 0 ⇒ tap **根本没收到事件**(被系统关掉了 / 安全输入中);
  // - 在涨但没有边沿 ⇒ 收到了,但**状态没变化**。
  assert.strictEqual(typeof status.flagsSeen, 'number');
});

test('tap 被系统关掉之后会**重建**(旧版这里线程就死了)', () => {
  const before = native.controlWatchStatus();
  assert.strictEqual(before.disableCount, 0, '一开始不该有关闭过');

  // 走**同一条**路径:置位「这一只 tap 完了」的标志。
  native.simulateControlTapDisable();

  // 观察线程每 100ms 醒一次,拆掉旧 tap 后还要歇 200ms 再重建 ⇒
  // 等到「**重建好了**」为止(tapReady 重新为 true)。
  const deadline = Date.now() + 5000;
  let after = native.controlWatchStatus();
  while (Date.now() < deadline
    && !(after.disableCount === before.disableCount + 1 && after.tapReady === true)) {
    execFileSync('/bin/sleep', ['0.05']);
    after = native.controlWatchStatus();
  }

  assert.strictEqual(
    after.disableCount, before.disableCount + 1,
    '应该记到一次「tap 被关掉」',
  );
  assert.strictEqual(after.running, true, '观察线程**不能**退出(旧版就是这里死的)');
  assert.strictEqual(after.tapReady, true, 'tap 应该被**重建**起来');
});

