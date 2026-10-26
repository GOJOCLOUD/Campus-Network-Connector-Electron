// 排除判定的**真值表**用例。
//
// 判定的逻辑在 `../src/exclusion.h` 里(原生模块 main.mm 也 include 同一份)
// ⇒ 这里跑的就是线上跑的那段,不会出现「测的和跑的不是一个东西」。
//
// 跑法见 `tools/verify/verify-recording-exclusion.cjs`:
// 它编译本文件、跑一遍、再拿同一张表去核对构建出来的原生模块。
//
// 背景(2026-10-26 用户判定):「录制功能为什么点击多次只能录上两个」。
// 根因是排除判定**只看几何位置**:自己的窗口摆在屏幕右侧 x=700..1220,
// 用户在浏览器里点页面时,落在这一带的点击被当成「点自己身上」丢掉。
// 修法是排除必须**加一条「我们是不是前台」**。
#include <cstdio>

#include "../src/exclusion.h"

namespace {

struct Case {
  bool in_rect;
  bool active;
  double focus_age_ms;
  bool expect;
  const char* why;
};

const Case kCases[] = {
    // ── 自己是前台 ────────────────────────────────────────────────
    {true, true, 0.0, true,
     "自己是前台 + 落在窗口矩形内 ⇒ 排除(点自己界面上的按钮)"},
    {true, true, 1e9, true,
     "自己是前台 ⇒ 排除(宽限期过期也不影响)"},
    // ── 自己不是前台 ──────────────────────────────────────────────
    {true, false, 10000.0, false,
     "自己不是前台 + 坐标落在窗口矩形内 ⇒ **不排除**"
     "(点在别的 App 上,那种点击必须录下来)"},
    {true, false, 100.0, true,
     "刚成为前台(点自己按钮时,置前台发生在点击之后)⇒ 仍然排除"},
    {true, false, kCncFocusGraceMs, true,
     "宽限期边界(正好等于)⇒ 仍然排除"},
    {true, false, kCncFocusGraceMs + 1.0, false,
     "宽限期过了 ⇒ 不排除"},
    // ── 不在矩形内 ────────────────────────────────────────────────
    {false, true, 0.0, false, "不在窗口矩形内 ⇒ 一律不排除(不管前台不前台)"},
    {false, false, 0.0, false, "不在窗口矩形内 ⇒ 一律不排除(不管前台不前台)"},
};

}  // namespace

int main() {
  int failed = 0;
  for (const Case& c : kCases) {
    const bool got = cncShouldExclude(c.in_rect, c.active, c.focus_age_ms);
    if (got != c.expect) {
      std::printf(
          "FAIL: %s\n      (in_rect=%d, active=%d, focus_age_ms=%.1f) => %d, 期望 %d\n",
          c.why, c.in_rect ? 1 : 0, c.active ? 1 : 0, c.focus_age_ms,
          got ? 1 : 0, c.expect ? 1 : 0);
      failed += 1;
    }
  }
  if (failed > 0) {
    std::printf("排除判定真值表: %d/%zu 条不通过\n", failed,
                sizeof(kCases) / sizeof(kCases[0]));
    return 1;
  }
  std::printf("排除判定真值表: %zu 条全过\n", sizeof(kCases) / sizeof(kCases[0]));
  return 0;
}
