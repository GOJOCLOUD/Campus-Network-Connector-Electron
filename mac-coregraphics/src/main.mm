#include <napi.h>
#include <CoreGraphics/CoreGraphics.h>
#include <Carbon/Carbon.h>
#include <ApplicationServices/ApplicationServices.h>
#include <thread>
#include <atomic>
#include <chrono>
#include <condition_variable>
#include <limits>
#include <mutex>
#include <vector>
#include <unistd.h>

// 排除判定的纯逻辑(单独成文件,好让一条独立用例编译同一份代码 —— 见文件头)
#include "exclusion.h"

// ── 辅助功能权限 ───────────────────────────────────────────────────
//
// 发合成点击/按键(`CGEventPost`)需要 macOS 的「辅助功能」权限。
// **没有权限时系统会静默丢弃事件**:命令照样返回成功,屏幕上却什么都没发生。
// 所以必须查出来报到界面上,并在发之前就拦下来 —— 不然用户只会觉得"软件坏了"
// (这正是 Electron 版之前的状态:回放计数照加,屏幕上一点反应都没有)。
//
// 与 Tauri 版同口径(`commands/native/macos.rs` 的 `require_accessibility`)。
static bool accessibilityTrusted() {
    return AXIsProcessTrusted() ? true : false;
}

/// 请求系统弹出授权提示(用户在弹窗里点「允许」即可)。
static bool requestAccessibility() {
    const void* keys[] = { kAXTrustedCheckOptionPrompt };
    const void* vals[] = { kCFBooleanTrue };
    CFDictionaryRef options = CFDictionaryCreate(
        kCFAllocatorDefault, keys, vals, 1,
        &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks);
    if (!options) return false;
    bool trusted = AXIsProcessTrustedWithOptions(options) ? true : false;
    CFRelease(options);
    return trusted;
}

/// 发合成事件前的**权限闸门**。
///
/// 没有权限 ⇒ 直接抛错,把原因带回去(界面会显示出来),
/// **绝不假装成功** —— 假装成功就是"计数照加、屏幕上什么都没发生"。
static bool requireAccessibility(Napi::Env env, const char* what) {
    if (accessibilityTrusted()) return true;
    Napi::Error::New(
        env,
        std::string(what) +
            "需要「辅助功能」权限:系统设置 → 隐私与安全性 → 辅助功能 → "
            "勾选本应用(改完要重开软件)")
        .ThrowAsJavaScriptException();
    return false;
}

// ── Recording Globals ────────────────────────────────────────────────────
// We use a polling approach instead of ThreadSafeFunction to avoid
// complex N-API threading issues. The JS side polls getRecordingClicks()
// every 100ms (matching the existing frontend pattern).

struct ClickEvent {
    double x, y, elapsed;
};

static std::vector<ClickEvent> g_clicks;
static std::mutex g_clickMutex;
static std::thread g_recordingThread;
static CFMachPortRef g_eventTap = nullptr;
static CFRunLoopRef g_runLoop = nullptr;
static std::atomic<bool> g_recording{false};
static std::atomic<bool> g_startTime{false};
static double g_recordingStartSecs = 0;
static bool g_hasExclude = false;
static CGRect g_excludeRect{};
// 排除矩形会被主进程在窗口 move/resize 时刷新,而点击判定发生在监听线程上
// → 读写要同步。单独一把锁,别跟点击列表那把混在一起(判定路径要短)。
static std::mutex g_excludeMutex;
static std::atomic<bool> g_tapFailed{false};

// ── 排除判定要用的三样东西 ──────────────────────────────────────────
//
// 光按几何位置排除是**错的**(见 exclusion.h 的说明):自己的窗口可能压在别的
// App 上,用户在那个 App 里点到的坐标**恰好落在我们窗口的矩形内**,却**不是**
// 点在我们的界面上 ⇒ 纯几何判定会把这些点击统统丢掉
// (这就是「点多次只录上两个」的根因)。
//
// 所以排除 = 落在窗口矩形内 **且** 我们现在是**前台**。
// 初始值 **true**(保守):万一 focus/blur 事件没送到,也按旧口径排除矩形内的点击,
// 不会退化成「点自己界面上的按钮被记成一次点击」。
static std::atomic<bool> g_windowActive{true};
// 最近一次成为前台的时刻(毫秒,steady_clock);-1 = 从来没在前台过。
static std::atomic<double> g_focusAtMs{-1.0};
// 因「落在这个窗口上」被丢掉的点击次数(诊断用:让「为什么少」看得见)。
static std::atomic<unsigned long long> g_excludedClicks{0};
// 鼠标左键**此刻是不是按着**。
//
// 用来分辨「这次变前台是被鼠标点击引起的」还是「cmd-tab / 点 Dock 引起的」:
// 只有前者才可能是一次「点本窗口把 App 拉起来」的点击。
static std::atomic<bool> g_mouseDown{false};

// ── tap 建好没有 ────────────────────────────────────────────────────
//
// 0 = 还在建;1 = 建好了;2 = 建不起来。
// `recordingStart` **等**它变成 1 或 2 再返回 —— 不等的话界面会说「录制已开始」,
// 但其实一个点击都录不到(**静默失败**,2026-10-26 用户判定)。
static std::mutex g_tapMutex;
static std::condition_variable g_tapCv;
static int g_tapState = 0;

/// 当前时刻(毫秒,steady_clock 单调钟)。
static double steadyNowMs() {
    using namespace std::chrono;
    return duration<double, std::milli>(steady_clock::now().time_since_epoch())
        .count();
}

/// 距上次成为前台过了多久(毫秒);从来没在前台过 = 无穷大。
static double focusAgeMs() {
    double at = g_focusAtMs.load();
    if (at < 0) return std::numeric_limits<double>::infinity();
    return steadyNowMs() - at;
}

// ── Event Tap Callback ───────────────────────────────────────────────────

static CGEventRef tapCallback(CGEventTapProxy proxy, CGEventType type,
                              CGEventRef event, void*) {
    if (type == kCGEventTapDisabledByTimeout ||
        type == kCGEventTapDisabledByUserInput) {
        g_recording = false;
        g_tapFailed = true;
        if (g_runLoop) CFRunLoopStop(g_runLoop);
        return nullptr;
    }

    if (type == kCGEventLeftMouseUp) {
        // 鼠标抬起来了 —— 之后如果本 App 变前台,那**不是**鼠标点击引起的。
        g_mouseDown.store(false);
        return event;
    }

    if (type == kCGEventLeftMouseDown) {
        g_mouseDown.store(true);
        CGPoint loc = CGEventGetLocation(event);
        bool inRect = false;
        {
            std::lock_guard<std::mutex> lock(g_excludeMutex);
            inRect = g_hasExclude && CGRectContainsPoint(g_excludeRect, loc);
        }
        // **只在自己是前台时**才算「点自己身上」——
        // 否则会把「点在别的 App 上、坐标恰好落在我们窗口矩形内」的点击误丢
        // (见 exclusion.h 的 `cncShouldExclude`)。
        bool excluded =
            cncShouldExclude(inRect, g_windowActive.load(), focusAgeMs());
        if (excluded) {
            // 记一笔:让「为什么少」**看得见**(界面上会显示这个数)。
            g_excludedClicks.fetch_add(1);
            return event;
        }

        double now = CFAbsoluteTimeGetCurrent();
        ClickEvent ce{loc.x, loc.y, now - g_recordingStartSecs};
        {
            std::lock_guard<std::mutex> lock(g_clickMutex);
            g_clicks.push_back(ce);
        }
    }

    return event;
}

// ── 快捷键 latch:观察 Control 的按下/松开边沿 ─────────────────────
//
// ## 为什么需要它
//
// 用户的要求(2026-10-23):
// > 「触发之后 Ctrl+D 整个按键就不再会继续影响它了,
// > 除非下一次重新按住 Ctrl,再点击相应的字母」
//
// Electron 的 `globalShortcut` **只在按下时回调**,不告诉你 Control 什么时候
// 松开 ⇒ latch 解不开(按住 Ctrl 连按会连着触发,而「默认执行」是回放,
// 连着触发就是往屏幕上乱点)。
//
// 这里用一个**会话级 ListenOnly** 的键盘 tap 观察 Control 的边沿:
// - **ListenOnly 不需要「辅助功能」权限**(会话级只读监听是例外)
//   —— Electron ad-hoc 签名也能用(和 globalShortcut 一样不需要权限);
// - 也**不需要** active tap 那种"能吞键"的能力 —— 吞键交给系统热键做。
static std::atomic<bool> g_controlDown{false};
static std::atomic<bool> g_controlWatchRunning{false};
static std::atomic<bool> g_controlTapReady{false};
/// 这一只 tap 被系统关掉了(超时 / 用户输入)—— 观察线程要**重建**它。
static std::atomic<bool> g_controlTapDisabled{false};
/// tap 被关掉过几次(诊断用:>0 说明观察源出过事)。
static std::atomic<long> g_controlTapDisableCount{0};
/// 最近一次收到 Control 边沿的时刻(毫秒,steady_clock)。
static std::atomic<double> g_controlLastEdgeAtMs{0};
/// 观察器一共收到过几个 `flagsChanged` 事件(诊断用)。
///
/// 这一栏能一眼分清两种「观察器收不到东西」:
/// - `flagsSeen` 一直是 0 ⇒ tap **根本没收到事件**(被系统关掉了/安全输入中);
/// - `flagsSeen` 在涨但没有边沿 ⇒ 收到了,但**状态没变化**(边沿检测的问题)。
static std::atomic<long> g_controlFlagsSeen{0};
static std::mutex g_controlTsfnMutex;
static Napi::ThreadSafeFunction g_controlTsfn = nullptr;

/// 当前**物理** Control 键是不是按着。
///
/// ## 为什么用 `kCGEventSourceStateHIDSystemState`(硬件状态)
///
/// 不是 `kCGEventSourceStateCombinedSessionState`(会话合并状态):
/// 后者会把**别的 App 合成的**修饰键也算进去(我们自己回放时就在合成按键),
/// 那会让「Control 没按着」这个判断**永远不成立** ⇒ 兜底解锁形同虚设。
///
/// ## 为什么需要它
///
/// 事件边沿(tap)会**丢**:
/// - 系统把 tap 关掉(超时 / 用户输入)—— 那一刻之后的边沿都没了;
/// - tap 重建窗口内发生的按键收不到;
/// - 安全输入(session 级 tap 收不到事件)期间一个事件都没有。
///
/// 而 latch 的解锁**只有**这一条路 ⇒ 丢一次 ⇒ 快捷键**永久失灵**
/// (2026-11-02 实测事故:⌃D 连着命中 14 次之后再按就没反应了,
///  `diag.json` 里 `tap.alive=true` 但 `latchArmed=false`)。
///
/// 这一路是**直接问系统「现在按着没有」**,不依赖任何事件 ⇒ 丢不了。
static bool controlKeyHeldPhysically() {
    CGEventFlags flags = CGEventSourceFlagsState(kCGEventSourceStateHIDSystemState);
    return (flags & kCGEventFlagMaskControl) != 0;
}

static CGEventRef controlTapCallback(CGEventTapProxy, CGEventType type,
                                      CGEventRef event, void*) {
    if (type == kCGEventTapDisabledByTimeout ||
        type == kCGEventTapDisabledByUserInput) {
        // ⚠️ **不要**在这里把 `g_controlWatchRunning` 置 false ——
        // 那样整条观察线程就退出了,之后**再也不会有 Control 的边沿**,
        // latch 永远解不开 ⇒ 快捷键彻底失灵。
        // 这里只标记「**这一只** tap 完了」,外层循环会**重建**它。
        g_controlTapDisabled = true;
        return nullptr;
    }
    if (type == kCGEventFlagsChanged) {
        g_controlFlagsSeen.fetch_add(1);
        bool ctrlDown = (CGEventGetFlags(event) & kCGEventFlagMaskControl) != 0;
        bool before = g_controlDown.load();
        if (ctrlDown != before) {
            g_controlDown.store(ctrlDown);
            g_controlLastEdgeAtMs.store(steadyNowMs());
            Napi::ThreadSafeFunction tsfn = nullptr;
            {
                std::lock_guard<std::mutex> lock(g_controlTsfnMutex);
                tsfn = g_controlTsfn;
            }
            if (tsfn) {
                // NonBlocking:别在 tap 线程上等 JS —— tap 回调一慢,
                // 系统会直接把这个 tap 关掉(监听就没了)。
                //
                // ⚠️ node-addon-api 的 `NonBlockingCall` 只有两个重载:
                //   · `NonBlockingCall(callback)` —— callback 是
                //     `void(Env, Function)`,**按值捕获**即可;
                //   · `NonBlockingCall(DataType* data, callback)` —— data 是**指针**。
                // 这里用第一个重载,把 `ctrlDown` **按值捕获**进 lambda:
                // 不需要在堆上分配、也不会有生命周期问题。
                tsfn.NonBlockingCall([ctrlDown](Napi::Env env, Napi::Function cb) {
                    cb.Call({Napi::Boolean::New(env, ctrlDown)});
                });
            }
        }
    }
    return event;
}

/// 观察线程:建 tap → 跑 → tap 被关掉了就**重建** → 再跑 ……
///
/// ## 为什么要有「重建」
///
/// 旧版只建一次 tap:系统把它关掉(超时 / 用户输入)之后,
/// 线程直接退出 ⇒ **再也不会有 Control 的边沿** ⇒ latch 永远解不开。
/// 2026-11-02 实测事故就是这个形态(观察器还"活着",但一个边沿都收不到)。
static void controlWatchThreadFunc() {
    CFRunLoopRef rl = CFRunLoopGetCurrent();

    while (g_controlWatchRunning.load()) {
        g_controlTapDisabled = false;

        CFMachPortRef tap = CGEventTapCreate(
            kCGSessionEventTap,
            kCGHeadInsertEventTap,
            kCGEventTapOptionListenOnly,
            CGEventMaskBit(kCGEventFlagsChanged),
            controlTapCallback,
            nullptr);

        if (!tap) {
            g_controlTapReady = false;
            g_controlWatchRunning = false;
            return;
        }

        auto rls = CFMachPortCreateRunLoopSource(kCFAllocatorDefault, tap, 0);
        CFRunLoopAddSource(rl, rls, kCFRunLoopCommonModes);
        CGEventTapEnable(tap, true);
        g_controlTapReady = true;

        // 重建 tap 后,基线要按**物理状态**校正 ——
        // 重建窗口内发生的按键我们没收到,原来的基线可能已经不准了
        // (最坏:把「Control 还按着」记成了「没按着」⇒ 后面那一下真正的
        // 「松开」会被当成「没变化」丢掉 ⇒ latch 卡在锁着 ⇒ 快捷键失灵)。
        g_controlDown.store(controlKeyHeldPhysically());

        while (g_controlWatchRunning.load() && !g_controlTapDisabled.load()) {
            CFRunLoopRunInMode(kCFRunLoopDefaultMode, 0.1, false);
        }

        CFRunLoopRemoveSource(rl, rls, kCFRunLoopCommonModes);
        CFMachPortInvalidate(tap);
        CFRelease(tap);
        CFRelease(rls);
        g_controlTapReady = false;
        // 计数放在**重建**这一侧(而不是 tap 回调里)——
        // 「被关掉过几次」要跟「重建过几次」是同一个数,
        // 模拟关掉(`simulateControlTapDisable`)走的也是这条路径。
        g_controlTapDisableCount.fetch_add(1);

        if (!g_controlWatchRunning.load()) break;
        // 歇一下再重建 —— 系统可能还在关 tap 的收尾阶段。
        usleep(200000);
    }
}

// ── Recording Thread ────────────────────────────────────────────────────

static void recordingThreadFunc() {
    CFMachPortRef myTap = CGEventTapCreate(
        kCGSessionEventTap,
        kCGHeadInsertEventTap,
        // **ListenOnly**:只读监听,不改也不吞事件。
        //
        // 会话级(CSessionEventTap)的 ListenOnly **不需要「辅助功能」权限**
        // —— 这是 macOS 的例外(同一个文件里的 Ctrl latch 就是靠这一条
        // 在 ad-hoc 签名下也能用)。改成 ListenOnly 之后:
        // ① 录制不再依赖「辅助功能」授权(那正是用户「两个辅助功能没有给全
        //    所以测试不了」卡住的地方);
        // ② 两仓的原生层行为一致(Rust 版本来就是 ListenOnly)。
        // 与 Rust 版同口径:`commands/native/recording.rs` 的 tap 创建。
        kCGEventTapOptionListenOnly,
        // 监听**按下**和**抬起** —— 按下用来记点击,抬起用来知道
        // 「鼠标此刻是不是按着」(见 `cncShouldDropActivationClick`:
        // 只有被鼠标点击引起的变前台,才可能是「点本窗口把我们拉起来」)。
        CGEventMaskBit(kCGEventLeftMouseDown) | CGEventMaskBit(kCGEventLeftMouseUp),
        tapCallback,
        nullptr);
    g_eventTap = myTap;

    if (!myTap) {
        g_recording = false;
        g_tapFailed = true;
        {
            std::lock_guard<std::mutex> lock(g_tapMutex);
            g_tapState = 2;  // 建不起来
        }
        g_tapCv.notify_all();
        return;
    }

    auto rls = CFMachPortCreateRunLoopSource(kCFAllocatorDefault, myTap, 0);
    CFRunLoopRef myRunLoop = CFRunLoopGetCurrent();
    g_runLoop = myRunLoop;
    CFRunLoopAddSource(myRunLoop, rls, kCFRunLoopCommonModes);
    {
        std::lock_guard<std::mutex> lock(g_tapMutex);
        g_tapState = 1;  // 建好了
    }
    g_tapCv.notify_all();
    CFRunLoopRun();

    // Cleanup
    CFMachPortInvalidate(myTap);
    CFRelease(myTap);
    CFRelease(rls);
    // **只在全局还指着「我们这个」的时候才清空** ——
    // 否则上一条录制线程收尾时会把**新**那条的 run loop / tap 抹掉,
    // 新录制就停不下来了(线程赖着不走,还在偷偷记点击)。
    if (g_eventTap == myTap) g_eventTap = nullptr;
    if (g_runLoop == myRunLoop) g_runLoop = nullptr;
}

// ── N-API Functions ─────────────────────────────────────────────────────

Napi::Value MouseClick(const Napi::CallbackInfo& info) {
    auto env = info.Env();
    if (!requireAccessibility(env, "模拟点击")) return env.Undefined();
    double x = info[0].As<Napi::Number>().DoubleValue();
    double y = info[1].As<Napi::Number>().DoubleValue();
    CGPoint pt = CGPointMake(x, y);

    CGEventRef down = CGEventCreateMouseEvent(
        nullptr, kCGEventLeftMouseDown, pt, kCGMouseButtonLeft);
    CGEventRef up = CGEventCreateMouseEvent(
        nullptr, kCGEventLeftMouseUp, pt, kCGMouseButtonLeft);
    CGEventPost(kCGHIDEventTap, down);
    CGEventPost(kCGHIDEventTap, up);
    CFRelease(down);
    CFRelease(up);
    return Napi::Boolean::New(env, true);
}

Napi::Value MouseGetPosition(const Napi::CallbackInfo& info) {
    auto env = info.Env();
    CGEventRef ev = CGEventCreate(nullptr);
    CGPoint pt = CGEventGetLocation(ev);
    CFRelease(ev);
    auto obj = Napi::Object::New(env);
    obj.Set("x", Napi::Number::New(env, pt.x));
    obj.Set("y", Napi::Number::New(env, pt.y));
    return obj;
}

// 开始/停止录制的核心(**不碰 N-API**)——
// 正式流程和「自检」共用同一套,免得自检验的是另一条路径。
//
// `rect` = 排除矩形 [l, t, r, b](自身窗口的屏幕坐标范围);
// 传空 = 不排除任何位置(自检的对照组用这个)。
//
// 返回 false = **事件监听没建起来**(系统拒绝了监听请求)⇒ 调用方要如实报错。
static bool recordingStart(const double* rect, int rectLen) {
    if (g_recording) return false;
    {
        std::lock_guard<std::mutex> lock(g_excludeMutex);
        g_hasExclude = false;
        if (rect && rectLen == 4) {
            g_excludeRect = CGRectMake(rect[0], rect[1], rect[2] - rect[0], rect[3] - rect[1]);
            g_hasExclude = true;
        }
    }
    {
        std::lock_guard<std::mutex> lock(g_clickMutex);
        g_clicks.clear();
    }
    g_recording = true;
    g_tapFailed = false;
    g_excludedClicks.store(0);
    g_recordingStartSecs = CFAbsoluteTimeGetCurrent();
    {
        std::lock_guard<std::mutex> lock(g_tapMutex);
        g_tapState = 0;  // 还在建
    }

    g_recordingThread = std::thread(recordingThreadFunc);
    g_recordingThread.detach();

    // **等 tap 建好再返回** —— 建不起来就报错,别"假装开始录制"。
    // (Rust 版同口径:`commands/native/recording.rs` 的 `start_recording`。)
    std::unique_lock<std::mutex> lock(g_tapMutex);
    bool settled = g_tapCv.wait_for(lock, std::chrono::seconds(3), [] {
        return g_tapState != 0;
    });
    if (!settled) {
        g_recording = false;
        g_tapFailed = true;
        return false;
    }
    return g_tapState == 1;
}

static void recordingStop() {
    if (g_recording) {
        g_recording = false;
    }
    if (g_runLoop) {
        CFRunLoopStop(g_runLoop);
    }
}

Napi::Value StartRecording(const Napi::CallbackInfo& info) {
    auto env = info.Env();
    if (g_recording) {
        Napi::Error::New(env, "already recording")
            .ThrowAsJavaScriptException();
        return env.Null();
    }

    double rect[4] = {0, 0, 0, 0};
    int rectLen = 0;
    if (info.Length() >= 1 && info[0].IsArray()) {
        auto arr = info[0].As<Napi::Array>();
        if (arr.Length() == 4) {
            for (uint32_t i = 0; i < 4; i++) {
                rect[i] = arr.Get(i).As<Napi::Number>().DoubleValue();
            }
            rectLen = 4;
        }
    }

    bool started = recordingStart(rect, rectLen);
    // `recordingStart` 现在会等 tap 建好;建不起来时它已经把原因记在
    // `g_tapFailed` 里。**如实报错**,不要返回 true 让界面显示「录制已开始」——
    // 那就是静默失败(界面显示在录,其实一个点击都录不到)。
    if (!started) {
        Napi::Error::New(env, "事件监听建不起来(系统拒绝了监听请求)")
            .ThrowAsJavaScriptException();
        return env.Null();
    }
    return Napi::Boolean::New(env, true);
}

Napi::Value StopRecording(const Napi::CallbackInfo& info) {
    recordingStop();
    return Napi::Boolean::New(info.Env(), true);
}

Napi::Value GetRecordingClicks(const Napi::CallbackInfo& info) {
    auto env = info.Env();
    std::lock_guard<std::mutex> lock(g_clickMutex);
    auto arr = Napi::Array::New(env, g_clicks.size());
    for (size_t i = 0; i < g_clicks.size(); i++) {
        auto obj = Napi::Object::New(env);
        obj.Set("x", g_clicks[i].x);
        obj.Set("y", g_clicks[i].y);
        obj.Set("timestamp", g_clicks[i].elapsed);
        arr.Set(i, obj);
    }
    return arr;
}

Napi::Value ClearRecordingClicks(const Napi::CallbackInfo& info) {
    std::lock_guard<std::mutex> lock(g_clickMutex);
    g_clicks.clear();
    return Napi::Boolean::New(info.Env(), true);
}

// 刷新「排除矩形」(自身窗口的屏幕坐标范围)。
//
// 落在这个矩形里的点击**不记** —— 点自己界面上的按钮(尤其「结束」)
// 不该被当成一次外部点击。
//
// 主进程在窗口 move/resize 时调用它,所以矩形始终是当前的:
// 开始录制时拍一张快照是不够的(窗口一动快照就过期了)。
// 传 null / 少于 4 个数 = 不排除任何位置。
Napi::Value SetExcludeRect(const Napi::CallbackInfo& info) {
    auto env = info.Env();
    {
        std::lock_guard<std::mutex> lock(g_excludeMutex);
        g_hasExclude = false;
        if (info.Length() >= 1 && info[0].IsArray()) {
            auto arr = info[0].As<Napi::Array>();
            if (arr.Length() == 4) {
                double l = arr.Get(0u).As<Napi::Number>().DoubleValue();
                double t = arr.Get(1u).As<Napi::Number>().DoubleValue();
                double r = arr.Get(2u).As<Napi::Number>().DoubleValue();
                double b = arr.Get(3u).As<Napi::Number>().DoubleValue();
                g_excludeRect = CGRectMake(l, t, r - l, b - t);
                g_hasExclude = true;
            }
        }
    }
    return Napi::Boolean::New(env, true);
}

// 删掉第 index 次点击(单条删除)。返回有没有删掉。
Napi::Value RemoveRecordingClick(const Napi::CallbackInfo& info) {
    auto env = info.Env();
    if (info.Length() < 1 || !info[0].IsNumber()) {
        return Napi::Boolean::New(env, false);
    }
    int64_t index = info[0].As<Napi::Number>().Int64Value();
    bool removed = false;
    {
        std::lock_guard<std::mutex> lock(g_clickMutex);
        if (index >= 0 && static_cast<size_t>(index) < g_clicks.size()) {
            g_clicks.erase(g_clicks.begin() + static_cast<ptrdiff_t>(index));
            removed = true;
        }
    }
    return Napi::Boolean::New(env, removed);
}

Napi::Value IsRecording(const Napi::CallbackInfo& info) {
    return Napi::Boolean::New(info.Env(), g_recording.load());
}

Napi::Value TapFailed(const Napi::CallbackInfo& info) {
    return Napi::Boolean::New(info.Env(), g_tapFailed.load());
}

// 本 App 从后台变前台时,撤掉「点本窗口把 App 拉起来」的那一下点击。
//
// **为什么要有这一步**(2026-10-26 用户判定:「点结束也在窗口内,却还是会计入次数」):
// 用户点「结束」按钮时,本 App 还**在后台**(他刚在浏览器里点完)。点击事件**先**到
// 事件监听、**后**才把本 App 置为前台 ⇒ 判定那一刻「我们是不是前台」还是
// `false` ⇒ 那一下被当成外部点击记了进去 ⇒ **点结束也会被计入次数**。
//
// 撤掉它之后,用户在别的 App 里点的那些(哪怕坐标恰好落在我们窗口矩形内)
// 仍然照记 —— 那个场景是「我们一直是后台」,没有「变前台」这回事。
static void dropActivationClick() {
    CGRect rect{};
    bool hasExclude = false;
    {
        std::lock_guard<std::mutex> lock(g_excludeMutex);
        rect = g_excludeRect;
        hasExclude = g_hasExclude;
    }
    bool lastInRect = false;
    double lastAgeMs = std::numeric_limits<double>::infinity();
    {
        std::lock_guard<std::mutex> lock(g_clickMutex);
        if (!g_clicks.empty()) {
            const ClickEvent& last = g_clicks.back();
            lastInRect = hasExclude && CGRectContainsPoint(rect, CGPointMake(last.x, last.y));
            // 那一次点击是多久之前发生的?(elapsed 是「距录制开始的秒数」)
            lastAgeMs = (CFAbsoluteTimeGetCurrent() - g_recordingStartSecs - last.elapsed) * 1000.0;
        }
    }
    if (!cncShouldDropActivationClick(g_mouseDown.load(), g_recording.load(),
                                      lastInRect, lastAgeMs)) {
        return;
    }
    {
        std::lock_guard<std::mutex> lock(g_clickMutex);
        if (!g_clicks.empty()) g_clicks.pop_back();
    }
    // 撤掉的这一次也算「被排除」—— 界面上那行「已忽略 N 次」要把它算进去。
    g_excludedClicks.fetch_add(1);
}

// 记下「本 App 现在是不是前台」。
//
// 由主进程在窗口 focus / blur 时调用。排除判定要用它 ——
// 只在自己是前台时,落在自己窗口上的点击才算「点自己身上」
// (见 exclusion.h 的 `cncShouldExclude`)。
Napi::Value SetWindowActive(const Napi::CallbackInfo& info) {
    auto env = info.Env();
    bool active = info.Length() >= 1 && info[0].ToBoolean().Value();
    if (active) {
        // 「从后台变前台」这一刻要判断一下:刚才那一下点击是不是
        // 「点本窗口把 App 拉起来」—— 那一一下**不算**外部点击,得撤掉。
        bool wasActive = g_windowActive.exchange(true);
        g_focusAtMs.store(steadyNowMs());
        if (!wasActive) dropActivationClick();
    } else {
        g_windowActive.store(false);
    }
    return Napi::Boolean::New(env, true);
}

// 因「落在这个窗口上」被丢掉的点击次数(诊断用)。
//
// 让「为什么少」**看得见**:界面上会显示这个数,用户能自己核对
// 「我点的那些到底有多少被当成点自己身上丢掉了」。
Napi::Value ExcludedClickCount(const Napi::CallbackInfo& info) {
    return Napi::Number::New(info.Env(),
                             static_cast<double>(g_excludedClicks.load()));
}

// 「点本窗口把 App 拉到前台」的那一下要不要撤掉(导出来给 Node 用例直接验)。
//
// 参数:mouseDown(布尔)、recording(布尔)、lastInRect(布尔)、lastAgeMs(数字)。
Napi::Value ShouldDropActivationClick(const Napi::CallbackInfo& info) {
    auto env = info.Env();
    bool mouseDown = info.Length() >= 1 && info[0].ToBoolean().Value();
    bool recording = info.Length() >= 2 && info[1].ToBoolean().Value();
    bool lastInRect = info.Length() >= 3 && info[2].ToBoolean().Value();
    double lastAgeMs = info.Length() >= 4
                           ? info[3].As<Napi::Number>().DoubleValue()
                           : std::numeric_limits<double>::infinity();
    return Napi::Boolean::New(
        env, cncShouldDropActivationClick(mouseDown, recording, lastInRect, lastAgeMs));
}
//
// 参数:inRect(布尔)、active(布尔)、focusAgeMs(数字)。
Napi::Value ShouldExclude(const Napi::CallbackInfo& info) {
    auto env = info.Env();
    bool inRect = info.Length() >= 1 && info[0].ToBoolean().Value();
    bool active = info.Length() >= 2 && info[1].ToBoolean().Value();
    double age = info.Length() >= 3
                     ? info[2].As<Napi::Number>().DoubleValue()
                     : std::numeric_limits<double>::infinity();
    return Napi::Boolean::New(env, cncShouldExclude(inRect, active, age));
}

// 逐字键入的**每字间隔**(毫秒);**0 = 整串一次发**。
//
// ## 两种投递方式
//
// - `intervalMs > 0`:逐字发,每字之间停 `intervalMs` 毫秒。
//   ⚠️ 间隔**不能是 0** —— 实测(2026-10-30):背靠背连发时接收方 App
//   会把事件**丢掉**(命中记录写着「已键入 N 个字符」,屏幕上什么都没有)。
//   ⇒ 0 不是「更快」,是「不生效」。
// - `intervalMs == 0`:**整串一次发** —— 一个 keydown + 一个 keyup,
//   unicode 字符串里带整段文本(按 32 个 UTF-16 单元分块,不拆散代理对)。
//   接收方只收到**少量**事件 ⇒ 不会被冲掉,也没有「一个字一个字慢慢冒」。
//
// ⚠️ 两仓必须同口径(Electron 这里是 `SendText`,Tauri 是
// `commands/native/macos.rs` 的 `send_text`)—— 见 ADR-0028 / ADR-0039。
constexpr int kKeyTypingDefaultIntervalMs = 30;
constexpr int kKeyTypingBulkChunkUnits = 32;

Napi::Value SendText(const Napi::CallbackInfo& info) {
    auto env = info.Env();
    if (!requireAccessibility(env, "键入文本")) return env.Undefined();
    std::string text = info[0].As<Napi::String>().Utf8Value();
    if (text.empty()) return env.Undefined();

    // 间隔:调用方没给就用默认(30ms)。0 = 整串一次发。
    int intervalMs = kKeyTypingDefaultIntervalMs;
    if (info.Length() >= 2 && info[1].IsNumber()) {
        intervalMs = info[1].As<Napi::Number>().Int32Value();
        if (intervalMs < 0) intervalMs = 0;
    }

    CFStringRef cfStr = CFStringCreateWithCString(
        kCFAllocatorDefault, text.c_str(), kCFStringEncodingUTF8);
    if (!cfStr) return env.Undefined();
    CGEventSourceRef source =
        CGEventSourceCreate(kCGEventSourceStateHIDSystemState);

    CFIndex length = CFStringGetLength(cfStr);
    if (intervalMs == 0) {
        // 整串一次发:unicode 字符串里带整段文本,按 32 个 UTF-16 单元分块,
        // **不拆散代理对**(emoji 之类会被劈成两半的半个字符)。
        std::vector<UniChar> buf((size_t)length);
        CFStringGetCharacters(cfStr, CFRangeMake(0, length), buf.data());
        CFIndex start = 0;
        while (start < length) {
            CFIndex end = start + kKeyTypingBulkChunkUnits;
            if (end > length) end = length;
            if (end < length) {
                UniChar last = buf[(size_t)end - 1];
                // 高代理(0xD800..0xDBFF)不能落在块尾,否则下一块从低代理开始
                if (last >= 0xD800 && last <= 0xDBFF) end -= 1;
            }
            if (end <= start) end = start + 1;
            CGEventRef down = CGEventCreateKeyboardEvent(source, 0, true);
            CGEventKeyboardSetUnicodeString(down, (UniCharCount)(end - start), &buf[(size_t)start]);
            CGEventPost(kCGHIDEventTap, down);
            CFRelease(down);

            CGEventRef up = CGEventCreateKeyboardEvent(source, 0, false);
            CGEventKeyboardSetUnicodeString(up, (UniCharCount)(end - start), &buf[(size_t)start]);
            CGEventPost(kCGHIDEventTap, up);
            CFRelease(up);
            start = end;
        }
    } else {
        for (CFIndex i = 0; i < length; i++) {
            UniChar ch = CFStringGetCharacterAtIndex(cfStr, i);
            CGEventRef down = CGEventCreateKeyboardEvent(source, 0, true);
            CGEventKeyboardSetUnicodeString(down, 1, &ch);
            CGEventPost(kCGHIDEventTap, down);
            CFRelease(down);

            CGEventRef up = CGEventCreateKeyboardEvent(source, 0, false);
            CGEventKeyboardSetUnicodeString(up, 1, &ch);
            CGEventPost(kCGHIDEventTap, up);
            CFRelease(up);

            std::this_thread::sleep_for(std::chrono::milliseconds(intervalMs));
        }
    }

    CFRelease(source);
    CFRelease(cfStr);
    return Napi::Boolean::New(env, true);
}


Napi::Value SendKey(const Napi::CallbackInfo& info) {
    auto env = info.Env();
    if (!requireAccessibility(env, "发送按键")) return env.Undefined();
    CGKeyCode kc = static_cast<CGKeyCode>(
        info[0].As<Napi::Number>().Int32Value());
    CGEventFlags flags = 0;
    if (info.Length() >= 2 && info[1].IsNumber())
        flags = static_cast<CGEventFlags>(
            info[1].As<Napi::Number>().Int64Value());

    CGEventRef down = CGEventCreateKeyboardEvent(nullptr, kc, true);
    CGEventSetFlags(down, flags);
    CGEventPost(kCGHIDEventTap, down);
    CGEventRef up = CGEventCreateKeyboardEvent(nullptr, kc, false);
    CGEventSetFlags(up, flags);
    CGEventPost(kCGHIDEventTap, up);
    CFRelease(down);
    CFRelease(up);
    return Napi::Boolean::New(env, true);
}

Napi::Value GetCurrentInputSource(const Napi::CallbackInfo& info) {
    auto env = info.Env();
    auto obj = Napi::Object::New(env);
    obj.Set("id", "");
    obj.Set("name", "");
    obj.Set("isASCII", false);

    TISInputSourceRef src = TISCopyCurrentKeyboardInputSource();
    if (!src) return obj;

    auto id = (CFStringRef)TISGetInputSourceProperty(
        src, kTISPropertyInputSourceID);
    auto nm = (CFStringRef)TISGetInputSourceProperty(
        src, kTISPropertyLocalizedName);
    auto asc = (CFBooleanRef)TISGetInputSourceProperty(
        src, kTISPropertyInputSourceIsASCIICapable);

    char buf[256];
    if (id && CFStringGetCString(id, buf, sizeof(buf),
                                  kCFStringEncodingUTF8))
        obj.Set("id", std::string(buf));
    if (nm && CFStringGetCString(nm, buf, sizeof(buf),
                                  kCFStringEncodingUTF8))
        obj.Set("name", std::string(buf));
    if (asc) obj.Set("isASCII", bool(CFBooleanGetValue(asc)));

    CFRelease(src);
    return obj;
}

Napi::Value SelectInputSource(const Napi::CallbackInfo& info) {
    auto env = info.Env();
    std::string targetId = info[0].As<Napi::String>().Utf8Value();
    CFStringRef cfId = CFStringCreateWithCString(
        kCFAllocatorDefault, targetId.c_str(), kCFStringEncodingUTF8);

    CFStringRef keys[] = {kTISPropertyInputSourceID};
    CFTypeRef vals[] = {cfId};
    CFDictionaryRef dict = CFDictionaryCreate(
        kCFAllocatorDefault, (const void**)keys, (const void**)vals, 1,
        &kCFTypeDictionaryKeyCallBacks,
        &kCFTypeDictionaryValueCallBacks);

    CFArrayRef results = TISCreateInputSourceList(dict, false);
    bool ok = false;
    if (results && CFArrayGetCount(results) > 0) {
        auto src = (TISInputSourceRef)
            CFArrayGetValueAtIndex(results, 0);
        if (src) ok = (TISSelectInputSource(src) == noErr);
    }

    if (results) CFRelease(results);
    CFRelease(dict);
    CFRelease(cfId);
    return Napi::Boolean::New(env, ok);
}

// 自检:「点自己界面上的按钮,会不会被记成一次点击」。
//
// 做的是一组**对照**,同一个位置、同一个合成点击,只换**排除矩形**和**前台状态**:
// ① 把排除矩形**关掉** → 这个点击**应该**被记下来
//    (证明事件监听确实收到了合成点击;没收到 = 这次测不了,不是"通过");
// ② 排除矩形 = 传入的窗口范围,**并且我们假装是前台** → 这个点击**不应该**被记下来;
// ③ 排除矩形 = 同一个窗口范围,但**我们不是前台**(点在别的 App 上) → 这个点击
//    **应该**被记下来 —— **这条就是 2026-10-26「点多次只录上两个」的判据**。
//
// 参数:info[0] = [l, t, r, b](窗口范围),info[1] = [x, y](点击位置)。
// 返回: { control, excluded, background, posted, conclusive }
Napi::Value DiagnoseExclusion(const Napi::CallbackInfo& info) {
    auto env = info.Env();
    if (info.Length() < 2 || !info[0].IsArray() || !info[1].IsArray()) {
        return Napi::Boolean::New(env, false);
    }
    auto rectArr = info[0].As<Napi::Array>();
    auto ptArr = info[1].As<Napi::Array>();
    if (rectArr.Length() != 4 || ptArr.Length() != 2) {
        return Napi::Boolean::New(env, false);
    }
    double winRect[4];
    for (uint32_t i = 0; i < 4; i++) {
        winRect[i] = rectArr.Get(i).As<Napi::Number>().DoubleValue();
    }
    CGPoint pt;
    pt.x = ptArr.Get(0u).As<Napi::Number>().DoubleValue();
    pt.y = ptArr.Get(1u).As<Napi::Number>().DoubleValue();

    auto postClick = [&]() {
        CGEventRef down = CGEventCreateMouseEvent(
            nullptr, kCGEventLeftMouseDown, pt, kCGMouseButtonLeft);
        CGEventRef up = CGEventCreateMouseEvent(
            nullptr, kCGEventLeftMouseUp, pt, kCGMouseButtonLeft);
        if (!down || !up) {
            if (down) CFRelease(down);
            if (up) CFRelease(up);
            return false;
        }
        CGEventPost(kCGHIDEventTap, down);
        CGEventPost(kCGHIDEventTap, up);
        CFRelease(down);
        CFRelease(up);
        return true;
    };

    auto countClicks = [&]() {
        std::lock_guard<std::mutex> lock(g_clickMutex);
        return (int)g_clicks.size();
    };
    auto clearClicks = [&]() {
        std::lock_guard<std::mutex> lock(g_clickMutex);
        g_clicks.clear();
    };

    // 自检要摆弄「我们是不是前台」,摆完必须**还原** ——
    // 不还原的话,自检一跑这个 App 就以为自己不是前台、而且从来没在前台过
    // ⇒ 后面录制时点「结束」按钮不会被排除 ⇒ 被记成一次外部点击。
    const bool savedWindowActive = g_windowActive.load();
    const double savedFocusAtMs = g_focusAtMs.load();

    // ① 对照组:不排除
    {
        std::lock_guard<std::mutex> lock(g_excludeMutex);
        g_hasExclude = false;
    }
    recordingStart(nullptr, 0);
    std::this_thread::sleep_for(std::chrono::milliseconds(150));
    bool posted1 = postClick();
    std::this_thread::sleep_for(std::chrono::milliseconds(300));
    int control = countClicks();
    recordingStop();
    clearClicks();
    std::this_thread::sleep_for(std::chrono::milliseconds(200));

    // ② 实验组:排除矩形 = 窗口范围,**并且我们是前台**(点自己界面上的按钮)
    {
        std::lock_guard<std::mutex> lock(g_excludeMutex);
        g_excludeRect = CGRectMake(winRect[0], winRect[1],
                                   winRect[2] - winRect[0], winRect[3] - winRect[1]);
        g_hasExclude = true;
    }
    g_windowActive.store(true);
    g_focusAtMs.store(steadyNowMs());
    recordingStart(winRect, 4);
    std::this_thread::sleep_for(std::chrono::milliseconds(150));
    bool posted2 = postClick();
    std::this_thread::sleep_for(std::chrono::milliseconds(300));
    int excluded = countClicks();
    recordingStop();
    clearClicks();
    std::this_thread::sleep_for(std::chrono::milliseconds(200));

    // ③ 对照组:同一个窗口范围,但**我们不是前台**(点在别的 App 上)
    //    → **应该**被记下来。这一条直接验「点多次只录上两个」是否修好了。
    g_windowActive.store(false);
    g_focusAtMs.store(-1.0);
    recordingStart(winRect, 4);
    std::this_thread::sleep_for(std::chrono::milliseconds(150));
    bool posted3 = postClick();
    std::this_thread::sleep_for(std::chrono::milliseconds(300));
    int background = countClicks();
    recordingStop();
    clearClicks();

    // 自检是「一次性诊断」,别把前台状态留在假的上面 —— **还原成真实值**。
    //
    // 不还原的话:自检一跑,这个 App 就以为自己**不是前台**、而且**从来没在前台过**
    // ⇒ 后面录制时点「结束」按钮**不会**被排除 ⇒ 被记成一次外部点击。
    g_windowActive.store(savedWindowActive);
    g_focusAtMs.store(savedFocusAtMs);

    Napi::Object out = Napi::Object::New(env);
    out.Set("control", Napi::Number::New(env, control));
    out.Set("excluded", Napi::Number::New(env, excluded));
    out.Set("background", Napi::Number::New(env, background));
    out.Set("posted", Napi::Boolean::New(env, posted1 && posted2 && posted3));
    out.Set("conclusive", Napi::Boolean::New(env, control > 0));
    Napi::Array rectOut = Napi::Array::New(env, 4);
    for (uint32_t i = 0; i < 4; i++) rectOut.Set(i, Napi::Number::New(env, winRect[i]));
    Napi::Array ptOut = Napi::Array::New(env, 2);
    ptOut.Set(0u, Napi::Number::New(env, pt.x));
    ptOut.Set(1u, Napi::Number::New(env, pt.y));
    out.Set("rect", rectOut);
    out.Set("point", ptOut);
    return out;
}

// ── Init ────────────────────────────────────────────────────────────────

// ── 快捷键 latch:观察 Control 的按下/松开 ──────────────────────────
//
// 回调参数:一个 JS 函数,收到 `true` = Control 按下、`false` = Control 松开。
//
// 返回 `true` = 只读监听起来了(latch 可用);
// 返回 `false` = **没起来**(比如系统不让建 tap)⇒ 调用方要降级
// (没法做 latch,只能维持"按住 Ctrl 连按会连着触发"的旧行为)。
Napi::Value WatchControlKey(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();
    if (info.Length() < 1 || !info[0].IsFunction()) {
        Napi::TypeError::New(env, "watchControlKey 需要一个回调函数")
            .ThrowAsJavaScriptException();
        return env.Undefined();
    }
    {
        std::lock_guard<std::mutex> lock(g_controlTsfnMutex);
        g_controlTsfn = Napi::ThreadSafeFunction::New(
            env, info[0].As<Napi::Function>(), "control-watch", 0, 1);
        // Unref:别让它挡住 Electron 事件循环退出
        g_controlTsfn.Unref(env);
    }
    if (!g_controlWatchRunning.load()) {
        g_controlTapReady = false;
        g_controlWatchRunning = true;
        std::thread(controlWatchThreadFunc).detach();
    }
    // 等 tap 建好(最多 300ms)—— 建不起来就**如实**告诉调用方,
    // 别让它以为 latch 生效了。
    for (int i = 0; i < 30 && !g_controlTapReady.load(); i++) {
        usleep(10000);
    }
    return Napi::Boolean::New(env, g_controlTapReady.load());
}

/// 当前**物理** Control 键是不是按着。
///
/// 用途:给 latch 的解锁加一路**兜底**。
///
/// 事件边沿会丢(tap 被系统关掉 / 重建窗口内的按键 / 安全输入期间一个事件都没有),
/// 而 latch 的解锁**只有**边沿这一条路 ⇒ 丢一次 ⇒ 快捷键**永久失灵**。
/// 这一路直接问系统「现在按着没有」,**不依赖任何事件** ⇒ 丢不了。
Napi::Value ControlKeyHeld(const Napi::CallbackInfo& info) {
    return Napi::Boolean::New(info.Env(), controlKeyHeldPhysically());
}

/// **模拟**「系统把这个 tap 关掉了」—— 用来验证**重建**路径。
///
/// 真实路径是系统在 tap 超时 / 用户输入时发 `kCGEventTapDisabledByTimeout`。
/// 那个事件没法在测试里稳定制造,所以这里直接走**同一条**重建路径:
/// 置位「这一只 tap 完了」的标志 ⇒ 观察线程下一轮就重建它。
///
/// 只影响 Control 观察器,不影响别的 tap(录制那一套)。
Napi::Value SimulateControlTapDisable(const Napi::CallbackInfo& info) {
    g_controlTapDisabled = true;
    return Napi::Boolean::New(info.Env(), true);
}

/// Control 观察器的**实时**状态(诊断用)。
///
/// ⚠️ 这些必须是**活的**:旧版界面上的 `controlWatcherRunning` 是启动时的常量,
/// 观察器死了它还报「在跑」⇒ 排查时被误导(2026-11-02 事故的直接原因之一)。
Napi::Value ControlWatchStatus(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();
    Napi::Object out = Napi::Object::New(env);
    out.Set("running", Napi::Boolean::New(env, g_controlWatchRunning.load()));
    out.Set("tapReady", Napi::Boolean::New(env, g_controlTapReady.load()));
    out.Set("tapDisabled", Napi::Boolean::New(env, g_controlTapDisabled.load()));
    out.Set("disableCount",
            Napi::Number::New(env, static_cast<double>(g_controlTapDisableCount.load())));
    out.Set("ctrlDown", Napi::Boolean::New(env, g_controlDown.load()));
    out.Set("flagsSeen",
            Napi::Number::New(env, static_cast<double>(g_controlFlagsSeen.load())));
    out.Set("heldPhysically", Napi::Boolean::New(env, controlKeyHeldPhysically()));
    out.Set("lastEdgeAtMs", Napi::Number::New(env, g_controlLastEdgeAtMs.load()));
    return out;
}

// ── 辅助功能权限 ────────────────────────────────────────────────────
//
// `accessibilityTrusted` = 现在有没有「辅助功能」权限(界面拿它显示小问号);
// `requestAccessibility`  = 让系统弹授权框(用户在弹窗里点「允许」)。
Napi::Value AccessibilityTrusted(const Napi::CallbackInfo& info) {
    return Napi::Boolean::New(info.Env(), accessibilityTrusted());
}

Napi::Value RequestAccessibility(const Napi::CallbackInfo& info) {
    return Napi::Boolean::New(info.Env(), requestAccessibility());
}

Napi::Object Init(Napi::Env env, Napi::Object exports) {
    exports.Set("accessibilityTrusted",
        Napi::Function::New(env, AccessibilityTrusted));
    exports.Set("requestAccessibility",
        Napi::Function::New(env, RequestAccessibility));
    exports.Set("mouseClick",
        Napi::Function::New(env, MouseClick));
    exports.Set("mouseGetPosition",
        Napi::Function::New(env, MouseGetPosition));
    exports.Set("startRecording",
        Napi::Function::New(env, StartRecording));
    exports.Set("stopRecording",
        Napi::Function::New(env, StopRecording));
    exports.Set("getRecordingClicks",
        Napi::Function::New(env, GetRecordingClicks));
    exports.Set("clearRecordingClicks",
        Napi::Function::New(env, ClearRecordingClicks));
    exports.Set("setExcludeRect",
        Napi::Function::New(env, SetExcludeRect));
    exports.Set("removeRecordingClick",
        Napi::Function::New(env, RemoveRecordingClick));
    exports.Set("diagnoseExclusion",
        Napi::Function::New(env, DiagnoseExclusion));
    exports.Set("isRecording",
        Napi::Function::New(env, IsRecording));
    exports.Set("tapFailed",
        Napi::Function::New(env, TapFailed));
    exports.Set("setWindowActive",
        Napi::Function::New(env, SetWindowActive));
    exports.Set("excludedClickCount",
        Napi::Function::New(env, ExcludedClickCount));
    exports.Set("shouldExclude",
        Napi::Function::New(env, ShouldExclude));
    exports.Set("shouldDropActivationClick",
        Napi::Function::New(env, ShouldDropActivationClick));
    exports.Set("sendText",
        Napi::Function::New(env, SendText));
    exports.Set("sendKey",
        Napi::Function::New(env, SendKey));
    exports.Set("getCurrentInputSource",
        Napi::Function::New(env, GetCurrentInputSource));
    exports.Set("selectInputSource",
        Napi::Function::New(env, SelectInputSource));
    exports.Set("watchControlKey",
        Napi::Function::New(env, WatchControlKey));
    exports.Set("controlKeyHeld",
        Napi::Function::New(env, ControlKeyHeld));
    exports.Set("controlWatchStatus",
        Napi::Function::New(env, ControlWatchStatus));
    exports.Set("simulateControlTapDisable",
        Napi::Function::New(env, SimulateControlTapDisable));
    return exports;
}

NODE_API_MODULE(mac_coregraphics, Init)
