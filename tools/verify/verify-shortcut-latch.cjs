/**
 * 快捷键 latch(触发许可)的回归测试。
 *
 * ## 要盯住的行为
 *
 * 用户的要求(2026-10-23):
 * > 「触发之后 Ctrl+D 整个按键就不再会继续影响它了,
 * > 除非下一次重新按住 Ctrl,再点击相应的字母」
 *
 * ⇒ **触发一次就被消费掉**;Control 不松开,就一直不触发;
 * **必须松开再重新按住**,才允许下一次触发。
 *
 * ## 为什么必须能自动测
 *
 * 「默认执行」的动作是**回放** —— 一次误触发就是往用户的屏幕上乱点一串
 * 合成点击。所以这个闸属于**不能靠手测**的那类:手测触发一次就得收拾一次。
 *
 * 闸本身在 `shortcut-latch.cjs`(纯函数,不需要 Electron 运行时),
 * 与 Tauri 版 `commands/native/hotkey.rs` 的 `Latch` **同口径**
 * (见 ADR-0024)。
 */
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const { createShortcutLatch } = require(path.resolve(__dirname, '..', '..', 'shortcut-latch.cjs'));

test('触发一次之后,Control 还按着就不许再触发', () => {
  const latch = createShortcutLatch();
  assert.strictEqual(latch.isArmed(), true, '一开始就该是武装的');
  assert.strictEqual(latch.tryFire(), true, '第一次应该放行');
  assert.strictEqual(latch.tryFire(), false, 'Control 还按着,第二次必须被挡住');
  assert.strictEqual(latch.isArmed(), false, '触发之后就不该再武装');
});

test('Control 松开 ⇒ 重新武装;再按住 Control ⇒ 还能触发一次', () => {
  const latch = createShortcutLatch();
  latch.tryFire();
  assert.strictEqual(latch.tryFire(), false, '还锁着');
  // Control 松开
  latch.onCtrlChange(false);
  assert.strictEqual(latch.isArmed(), true, '松开就该彻底解锁');
  // 重新按住 Control
  latch.onCtrlChange(true);
  assert.strictEqual(latch.tryFire(), true, '重新按住之后应该能再触发一次');
  assert.strictEqual(latch.tryFire(), false, '但仍然只能触发一次');
});

test('迟到的「Control 按下」不能解除 latch', () => {
  // 这正是 ADR-0023 描述的乱序场景:系统热键的回调与只读监听的回调
  // **谁先到不确定**。若「Control 按下」那一下能把 latch 解开,
  // 用户按住 Ctrl 连按就会连着触发 —— 正好是 latch 要防的事。
  const latch = createShortcutLatch();
  assert.strictEqual(latch.tryFire(), true, '主键先到 ⇒ 先触发');
  // 修饰键的边沿随后才到
  latch.onCtrlChange(true);
  assert.strictEqual(latch.isArmed(), false, '迟到的 Control 按下不该解除 latch');
  assert.strictEqual(latch.tryFire(), false, '还锁着');
  // Control 松开 ⇒ 才能重新武装
  latch.onCtrlChange(false);
  assert.strictEqual(latch.isArmed(), true, '松开才解锁');
});

test('没进触发路径就不会消费许可', () => {
  // 「没匹配上就不消费 latch」:调用方**只在快捷键真的匹配上时**才调
  // tryFire();没匹配上的路径压根不进这个状态机。
  const latch = createShortcutLatch();
  // 模拟"没有快捷键命中"—— 什么都不调
  assert.strictEqual(latch.isArmed(), true, '没匹配上不该把许可消费掉');
  assert.strictEqual(latch.tryFire(), true, '许可还在,第一次该放行');
});

// ── 兜底解锁(2026-11-02 实测事故)────────────────────────────────────
//
// 事故形态:⌃D 连着命中 14 次之后再按就没反应了。
// App 自己落的 diag.json 里 `tap.alive=true` 但 `latchArmed=false`
// ⇒ 观察器活着,闩锁锁着 ⇒ 插件回调照常触发,但被**静默拒掉**。
//
// 根因:解锁**只有**一条路(事件边沿),而那一条路会丢 ——
// tap 被系统关掉 / 重建窗口内的按键 / 安全输入期间一个事件都没有。
// 丢一次 ⇒ 永远锁着 ⇒ 快捷键**永久失灵**。
//
// 兜底:直接问系统「物理上 Control 现在按着没有」(轮询),不依赖任何事件。

test('事件边沿丢了一次「松开」,兜底轮询把闩锁解锁', () => {
  const latch = createShortcutLatch();
  latch.onCtrlChange(true); // Control 按下
  assert.strictEqual(latch.tryFire(), true, '第一次应该放行');
  assert.strictEqual(latch.isArmed(), false, '触发之后就不该还武装着');
  assert.strictEqual(latch.isBlocked(), true, '触发之后就是锁着的');

  // ⚠️ 这一下「Control 松开」的**事件边沿丢了** —— 什么都没来。
  // 兜底轮询看到物理上 Control 已经没按着 ⇒ 强制解锁。
  assert.strictEqual(latch.onCtrlPoll(false), true, '兜底轮询应该把闩锁解锁');
  assert.strictEqual(latch.isArmed(), true, '解锁之后必须重新武装');
  assert.strictEqual(latch.isBlocked(), false, '解锁之后不该还锁着');
  assert.strictEqual(latch.tryFire(), true, '再按一次必须还能触发 —— 这就是修复的那件事');
});

test('物理上 Control 还按着时,轮询不能解锁', () => {
  // 这是「按住 Ctrl 连按不连发」的保护:用户还按着 Control,
  // 闩锁必须继续锁着。轮询**只负责松开方向**,不负责按下方向。
  const latch = createShortcutLatch();
  latch.onCtrlChange(true);
  assert.strictEqual(latch.tryFire(), true);
  assert.strictEqual(latch.onCtrlPoll(true), false, '还按着就不该解锁');
  assert.strictEqual(latch.isArmed(), false, '还按着就必须继续锁着');
  assert.strictEqual(latch.tryFire(), false, '还按着就不许再触发');
});

test('闩锁本来没锁时,轮询不动它', () => {
  const latch = createShortcutLatch();
  assert.strictEqual(latch.onCtrlPoll(false), false, '本来没锁,不用解锁');
  assert.strictEqual(latch.isArmed(), true, '状态不能被改坏');
  assert.strictEqual(latch.isBlocked(), false);
});

test('「按住连按不连发」在加了兜底之后仍然成立', () => {
  // 完整序列:按下 → 触发 → 还按着(迟到的按下边沿 + 轮询都说还按着)
  // → 仍锁着 → 松开 → 重新武装 → 再触发一次。
  const latch = createShortcutLatch();
  latch.onCtrlChange(true);
  assert.strictEqual(latch.tryFire(), true, '第一次放行');

  // 用户没松开 Control,又按了一次(迟到的「按下」边沿到了)
  latch.onCtrlChange(true);
  assert.strictEqual(latch.tryFire(), false, '没松开就不许再触发');
  assert.strictEqual(latch.onCtrlPoll(true), false, '物理上还按着,轮询也不许解锁');
  assert.strictEqual(latch.tryFire(), false, '还是不许再触发');

  // 松开了
  latch.onCtrlChange(false);
  assert.strictEqual(latch.isArmed(), true, '松开才重新武装');
  assert.strictEqual(latch.tryFire(), true, '重新按住之后能再触发一次');
});

test('边沿与轮询同时说「松开」也不会把状态弄坏', () => {
  // 两路来源会同时报「松开」(轮询比边沿晚一点到)。
  // 解锁是**幂等**的:解两次还是「武装着」,不会解出别的东西来。
  const latch = createShortcutLatch();
  latch.onCtrlChange(true);
  latch.tryFire();
  latch.onCtrlChange(false);
  latch.onCtrlPoll(false);
  assert.strictEqual(latch.isArmed(), true);
  assert.strictEqual(latch.isBlocked(), false);
  assert.strictEqual(latch.tryFire(), true);
  // 再来一次「按住 → 触发」
  latch.onCtrlChange(true);
  assert.strictEqual(latch.tryFire(), false, '触发过一次就该锁上');
  assert.strictEqual(latch.isArmed(), false);
});

test('兜底轮询不能把「刚触发」的状态改坏(轮询说没按着但闩锁没锁)', () => {
  // 触发之前闩锁是「武装且没锁」的。轮询说 Control 没按着
  // (比如用户按得太快,轮询采样时已经松开了)——
  // 这时不该有任何副作用。
  const latch = createShortcutLatch();
  latch.onCtrlChange(true);
  assert.strictEqual(latch.onCtrlPoll(false), false, '没锁着就没什么可解');
  assert.strictEqual(latch.isArmed(), true, '还武装着');
  assert.strictEqual(latch.tryFire(), true, '该触发还是要触发');
});
