// ── 排除判定(纯逻辑,两仓同口径)─────────────────────────────────────
//
// 单独放在头文件里,是为了让**同一份逻辑**能被两处共用:
//   ① 原生模块(`main.mm`)—— 线上真正跑的判定;
//   ② 一条独立的 C++ 用例(`tools/verify/verify-recording-exclusion.cjs` 编译并跑)
//      —— 不用先装 App、不用「辅助功能」权限就能验判定本身。
// 两边共用一份代码 ⇒ **用例测的就是线上跑的那段**,不会「测的和跑的不是一个东西」。
//
// Rust 版同名同语义:`tauri-app/src-tauri/src/commands/native/recording.rs`
// 的 `should_exclude`。两边改一处必须同时改另一处(ADR-0038)。
#ifndef CNC_EXCLUSION_H
#define CNC_EXCLUSION_H

/// 「刚刚成为前台」还能算「点在自己身上」的宽限时间(毫秒)。
///
/// 为什么要这个宽限:用户点**自己窗口**上的按钮时,系统是**先**把点击交给
/// 事件 tap、**后**才把本 App 置为前台的。判定那一刻 `active` 可能还是
/// `false` ⇒ 不加宽限的话,「结束」按钮那一下会被当成外部点击录进去。
static constexpr double kCncFocusGraceMs = 500.0;

/// 排除判定(**纯函数**)。
///
/// - `inRect`     —— 点落在自己窗口的矩形内;
/// - `active`     —— 自己现在是**前台** App;
/// - `focusAgeMs` —— 距上次成为前台过了多久(毫秒);`+inf` = 从来没在前台过。
///
/// **只在自己是前台时,落在自己窗口上的点击才算「点自己身上」。**
///
/// 为什么必须有 `active` 这一条(2026-10-26 用户判定:「录制功能为什么点击
/// 多次只能录上两个」):光按几何位置排除是**错的** —— 自己的窗口可能压在
/// 别的 App 上,用户在那个 App 里点到的坐标**恰好落在我们窗口的矩形内**,
/// 却**不是**点在我们的界面上。纯几何判定会把这些点击统统丢掉
/// (实测两个 App 的窗口都摆在屏幕右侧 x=700..1220,在浏览器里点页面时大量
///  点击被丢,最后只剩零星几条 —— **「2」不是上限,是落点位置**)。
///
/// `focusAgeMs` 的宽限期:点自己窗口的按钮时,「置前台」发生在点击**之后**,
/// 判定那一刻 `active` 还没翻过来 ⇒ 宽限期内仍然算「点自己身上」。
static inline bool cncShouldExclude(bool inRect, bool active, double focusAgeMs) {
    if (!inRect) return false;
    if (active) return true;
    return focusAgeMs <= kCncFocusGraceMs;
}

#endif  // CNC_EXCLUSION_H
