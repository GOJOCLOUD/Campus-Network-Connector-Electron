/**
 * 全局热键的**归属仲裁** —— 纯函数(能单独测)。
 *
 * ## 要解决的问题
 *
 * macOS 允许**多个 App 登记同一个全局热键**(Carbon `RegisterEventHotKey`
 * 的文档原文:「The same hot key can, however, be registered by multiple
 * applications.」)⇒ 两个版本(Electron / Tauri)同时登记 ⌃S / ⌃D ⇒
 * **两个都会触发**:
 *
 * - 「默认执行」回放**两遍** ⇒ 往用户屏幕上点两遍;
 * - 「剪贴板直入」把内容敲**两遍**。
 *
 * ⇒ 同一台机器上两个版本同时跑时,**只能有一个拥有全局热键**。
 *
 * ## 规则:起得更早的那个拥有
 *
 * - 另一个版本没在跑 ⇒ 本版本拥有;
 * - 两个都在跑 ⇒ **起得更早的那个**拥有;
 * - 同一秒启动(极少)⇒ 按 **pid** 兜底(小的赢)—— 保证**一定有且只有一个**
 *   拥有者,不会出现「两边都让 ⇒ 谁都不拥有」。
 *
 * ⚠️ **不能**用「检测到对方在跑就让位」:两边同时做 ⇒ **互相让位 ⇒ 谁都不拥有**
 * (实测踩过:两个 App 都开着时快捷键全哑)。必须有**仲裁**。
 *
 * ## 为什么用 `lstart`(绝对启动时间)而不是 `etime`(运行时长)
 *
 * `etime` 是**活的** —— 每秒跳一次,两次读到的值可能差 1 秒 ⇒
 * 两个 App 各自读「我和对方」,得到的两组数**不一定相同** ⇒ 算出来的结论
 * 可能**不一致** ⇒ 有一瞬间两边都以为该自己拥有 ⇒ 双响应。
 *
 * `lstart` 是**死的** —— 进程的启动时刻,**一辈子不变** ⇒
 * 两个 App 读到的**是同一组数** ⇒ 算出来的结论**必然一致** ⇒
 * **同一时刻有且只有一个拥有者**。
 *
 * (2026-10-26 真的踩过这个坑:第一版用 `etime` 且比较方向还写反了 ——
 *  `etime` 越大=起得越早,而代码写的是 `mine < theirs` ⇒ **后起的那个**
 *  反而拥有,与文档写的规则相反。)
 *
 * ## 为什么抽成独立模块
 *
 * `main.js` 要 Electron 运行时才起得来;这个模块是纯函数,
 * `node --test` 直接跑 ⇒ 判据能**真的验行为**(而不是只搜字符串)。
 * 与 Tauri 版 `commands/native/hotkey_core.rs` 里的 `decide_hotkey_owner`
 * **同口径**(见 ADR-0028)。
 */

/** 月份名 → 月份数。`ps -o lstart=` 输出的是英文月份缩写。 */
const MONTHS = {
  Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6,
  Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12,
};

/**
 * 把 `ps -o lstart=` 的输出解析成一个**可比较的整数**。
 *
 * 形如 `Tue Oct 27 08:38:40 2026` ⇒ `20261027083840`。
 *
 * ## 为什么用整数而不是字符串
 *
 * 只比**先后**,不比绝对时刻 ⇒ 拼成一个「年+月+日+时分秒」的整数最省事,
 * 而且**不受本地时区/夏令时**影响(两边读的是同一台机器上 `ps` 吐的
 * 同一个字符串,只比大小)。
 *
 * @param {string} text `ps -o lstart=` 的输出(可有前后空白、日期个位数时中间多一个空格)
 * @returns {number|null} 解析不了 ⇒ `null`(调用方据此**保守让位**)
 */
function parseLstart(text) {
  if (typeof text !== 'string') return null;
  // 日期个位数时 `ps` 会打成 "Oct  6"(两个空格)⇒ 先把连续空白压成一个。
  const parts = text.trim().split(/\s+/);
  if (parts.length < 5) return null;
  const [, monthName, dayText, timeText, yearText] = parts;
  const month = MONTHS[monthName];
  if (!month) return null;
  const day = Number(dayText);
  const year = Number(yearText);
  const time = String(timeText).split(':');
  if (time.length !== 3) return null;
  const hour = Number(time[0]);
  const minute = Number(time[1]);
  const second = Number(time[2]);
  if (![day, year, hour, minute, second].every(Number.isFinite)) return null;
  if (!day || !year || hour > 23 || minute > 59 || second > 59) return null;
  return (
    year * 10000000000 +
    month * 100000000 +
    day * 1000000 +
    hour * 10000 +
    minute * 100 +
    second
  );
}

/**
 * 该不该拥有全局热键(**纯判定**)。
 *
 * @param {number} mineStartKey 本版本的启动时刻(越小 = 起得越早)
 * @param {number} theirsStartKey 另一个版本的启动时刻
 * @param {number} minePid 本版本的 pid
 * @param {number} theirsPid 另一个版本的 pid
 * @returns {boolean} true = 本版本拥有
 *
 * ## 规则
 *
 * 1. **起得更早的拥有**(启动时刻小 = 早);
 * 2. 启动时刻**完全相同**(同一秒启动)⇒ **pid 小的拥有** ——
 *    保证同一时刻**有且只有一个**拥有者,不会出现「都让 ⇒ 谁都不拥有」。
 */
function decideHotkeyOwner(mineStartKey, theirsStartKey, minePid, theirsPid) {
  if (mineStartKey < theirsStartKey) return true; // 我起得更早
  if (mineStartKey > theirsStartKey) return false; // 对方起得更早
  return minePid < theirsPid; // 同一秒 ⇒ pid 兜底
}

module.exports = { parseLstart, decideHotkeyOwner };
