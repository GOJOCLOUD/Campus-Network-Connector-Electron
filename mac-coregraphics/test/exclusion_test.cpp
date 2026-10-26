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

  // ── 「点本窗口把 App 拉起来」的那一下要不要撤掉 ──────────────────
  struct DropCase {
    bool mouse_down;
    bool recording;
    bool last_in_rect;
    double last_age_ms;
    bool expect;
    const char* why;
  };
  const DropCase kDropCases[] = {
      {true, true, true, 0.0, true,
       "鼠标按着 + 在录制 + 最近一次点击落在我们窗口内 + 刚刚发生 ⇒ 撤"},
      {false, true, true, 0.0, false,
       "鼠标没按着(cmd-tab 引起的变前台)⇒ 不撤"},
      {true, false, true, 0.0, false,
       "没在录制 ⇒ 不动已有记录"},
      {true, true, false, 0.0, false,
       "最近一次点击不在我们窗口矩形内 ⇒ 那是别的 App 的点击,不能撤"},
      {true, true, true, kCncActivationWindowMs + 1.0, false,
       "那一下太久以前了 ⇒ 不是激活我们的那一下"},
      {true, true, true, kCncActivationWindowMs, true, "时间窗边界(含)⇒ 撤"},
  };
  for (const DropCase& c : kDropCases) {
    const bool got = cncShouldDropActivationClick(c.mouse_down, c.recording,
                                                  c.last_in_rect, c.last_age_ms);
    if (got != c.expect) {
      std::printf(
          "FAIL: %s\n      (mouse_down=%d, recording=%d, last_in_rect=%d, last_age_ms=%.1f) => %d, 期望 %d\n",
          c.why, c.mouse_down ? 1 : 0, c.recording ? 1 : 0, c.last_in_rect ? 1 : 0,
          c.last_age_ms, got ? 1 : 0, c.expect ? 1 : 0);
      failed += 1;
    }
  }

  const size_t total = sizeof(kCases) / sizeof(kCases[0]) +
                       sizeof(kDropCases) / sizeof(kDropCases[0]);
  if (failed > 0) {
    std::printf("排除判定真值表: %d/%zu 条不通过\n", failed, total);
    return 1;
  }
  std::printf("排除判定真值表: %zu 条全过\n", total);
  return 0;
}
