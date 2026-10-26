# ADR-0013:快捷键改成 ⌃S / ⌃D,并加 latch(触发一次就被消费掉)

- 状态:已定(Electron / macOS 已实现)
- 日期:2026-10-23
- 相关:ADR-0012(平台功能范围)、ADR-0013(Tauri 仓库同名决策:ADR-0024)、**ADR-0028(2026-10-26 键位还原 + 改成登记式)**
- ⚠️ 本仓库的 ADR 编号只排到 0012;Tauri 仓库那边同名决策是 **ADR-0024**
  (以及 ADR-0022「吞键」、ADR-0023「顺序无关」)。**规则两边一字不差。**

## ⚠️ 键位与机制已被 2026-10-26 修订(见 ADR-0028)

**本 ADR 的键位在 2026-10-25 改过一次、2026-10-26 又改回来。**
现行口径 = **⌃S / ⌃D** + **向系统登记**的全局热键 ⇒ 以 **ADR-0028** 为准。
下面这张表是**历史**(2026-10-23 → 2026-10-25),留档用。

## 更正记录(2026-10-25 改键位)

本 ADR 的**键位**在 2026-10-25 被用户改了一次(决策本身不变):

| 项 | 2026-10-23 | 2026-10-25(**当时**) | **2026-10-26(现行,见 ADR-0028)** |
| --- | --- | --- | --- |
| 剪贴板直入 | **⌃D** | **⌃⇧D** | **⌃D**(还原) |
| 默认执行 | ⌃S | ⌃S(**不变**) | ⌃S(**不变**) |
| 修饰键判定 | 只认 Control | 只认 Control;**⌃⇧D 必须带 Shift** | 只认 Control;**⌃D 也不要 Shift** |
| 三键的触发判定 | 顺序严格、时间窗很窄 | **2 秒窗口内按下过即算**,**顺序不限** | (登记式由系统精确匹配) |
| 触发机制 | 登记式 | 登记式 | 登记式(**Electron 本来就是**) |

**为什么改**(用户原话,2026-10-25):

1. 「你不要用ctrl+D了,直接ctrl+shift+D吧」+「MAc上也改成一模一样的」
   ⇒ 两条线、两个框架**统一**成 ⌃⇧D(⌃D 在别的软件里是「退出」那一族,撞车概率高)。
2. 「在一定时间内,三个按键只要同时按了就可以触发就行了,别搞了非常严格的顺序,
   或者说时间间隔特别短,这样太难触发了」
   ⇒ 判定放宽:**修饰键在 2 秒窗口内按下过就算数**,顺序不限、可以已经松开。

> ⚠️ **2026-10-26 更正**:上面第 1 条的**理由是错的** ——
> 别的软件的 ⌃D 是**它自己应用内**的快捷键(写在菜单里),
> **不占系统全局热键表** ⇒ 各走各的,不打架。
> 键位因此还原成 **⌃D**(详见 ADR-0028)。

**实现要点**(两个框架规则一致,机制不同):

- macOS 靠事件 tap 的「回头认」窗口:修饰键**按下过**就算数
  (纯函数 `StickyModifiers`,窗口 2 秒,可单测,不碰系统);
- Windows 侧靠 `RegisterHotKey` 的**系统级注册** —— 它要求修饰键在按键瞬间按住,
  「先按 D 再补 ⌃⇧」在 Windows 上**做不到**(要支持只能上低级键盘钩子,风险另计)。

> 2026-10-26:macOS 线也改成了**系统级注册**(与 Windows 同一条路),
> 上面两条实现要点只剩第二条。粘滞窗口那套判定代码保留在
> `commands/native/hotkey_core.rs` 里作为「命中判定的唯一定义」,
> 当前**没有调用方**(登记式由系统精确匹配)—— 详见 ADR-0028 的「代价」段。

---

## 背景

用户原话(2026-10-23):

> 「不行,这整个机制还是有问题,**不要 shift 了,直接 ctrl 吧**,只要按住 Ctrl
> 再加一个 D,它就可以成功触发,然后默认执行的 Ctrl+shift+a 呢,也就换成我看一下
> **ctrl+S** 吧,**两个框架版本的都要换**,注意是摁住 Ctrl 的条件下点击 D 就触发,
> 然后**触发之后 Ctrl 加 D 整个按键就不再会继续影响它了,除非下一次重新按住 Ctrl,
> 再点击相应的字母**」

两个独立要求:**① 键位改成 ⌃S / ⌃D(去掉 Shift);② latch(触发一次被消费掉)。**

> 原文「⌃⇧A 换成 ⌃S」里去掉的是 **Shift**,不是把 ⌃ 换成 ⌘ ——
> 界面文案一直是 `Control+…`。

---

## 一、键位 = ⌃S / ⌃D

| 快捷键 | 动作 | 平台 |
| --- | --- | --- |
| **⌃S** | 「默认执行」= 回放选中的录制文件 | macOS / Windows |
| **⌃D** | 读剪贴板(或输入框里固定的那段文本)并逐字键入 | macOS / Windows |

Electron 侧注册:

```js
globalShortcut.register('Ctrl+S', ...)   // 默认执行
globalShortcut.register('Ctrl+D', ...)   // 剪贴板直入(macOS 这边多一步「切 ASCII 输入源」)
```

> 2026-10-24 更正:⌃D 原来标着「**只有 macOS**」,那是 Windows 线对齐**之前**的状态。
> 现在两个平台都注册 ⌃D —— Windows 侧靠 `sendText` 直接送 Unicode 字符,
> 不用切输入源(Windows 没有「输入源」这个概念)。
> 详见 `ADR-0013-Windows线与macOS线行为对齐.md`。

**只认 Control**:⌘S 是「保存」、⌘D 是「书签」,不能抢。

---

## 二、latch:触发一次就被"消费掉"

### 规则(Tauri 侧一字不差)

```
触发                ⇒ armed = false 且 blocked = true
Control 松开        ⇒ blocked = false、armed = true      (彻底解锁)
Control 按下        ⇒ 只有 blocked == false 时才 armed = true
```

### 为什么"Control 按下"不能无条件解锁

系统热键的回调与只读监听的回调**谁先到不确定**;主键的 keydown 也可能
**先于**修饰键的 `FlagsChanged` 到达(见 Tauri 仓库 ADR-0023 描述的乱序场景)。

若那一下"Control 按下"能无条件解锁 ⇒ latch 白设 ⇒
**按住 Ctrl 连按 D 会连着触发** ⇒ 而「默认执行」是**回放** ⇒
往用户屏幕上乱点一串合成点击。

⇒ **`blocked` 只能由「Control 松开」来清。**

### 为什么需要 latch

`globalShortcut` 只在按下时回调,**不告诉你 Control 什么时候松开**;
按住 Ctrl 时键盘自动重复还会**连着回调** ⇒ 一次误触可能连放好几遍。

---

## 三、Electron 侧怎么做到"知道 Control 松开了"

### `globalShortcut` + 一个 **ListenOnly 会话级 tap**

`globalShortcut` **不告诉你 Control 松开** ⇒ 另开一个只读监听
(`CGEventTapCreate` + `kCGEventTapOptionListenOnly` + 只听 `kCGEventFlagsChanged`)
观察 Control 的**按下/松开边沿**,喂给 latch 状态机。

- **ListenOnly 不需要「辅助功能」权限**(会话级只读监听是例外)——
  而 `globalShortcut` 同样不需要 ⇒ 这条路不依赖任何授权;
- 本机实测 `watchControlKey` 返回 `true`(tap 建起来了);
- **只用它"看",不用它"吞"** —— 吞键交给系统热键做。

### 为什么不改成自建主动 tap

主动 tap(能吞键)**需要「辅助功能」权限**;`globalShortcut` 由系统替你吞键
⇒ 既不漏按键、也不需要权限。

> 2026-10-24 更正:原文写「Electron 是 ad-hoc 签名 ⇒ 拿不到那个权限」。
> 签名与能不能拿到权限**没有因果关系**(ad-hoc 的 App 一样能被授权)——
> 那条说法已随「为保留授权而做的那套机制」一起作废。

> ADR-0013(Tauri 仓库)约束的是**界面层**逐字照搬;机制不同有先例
> (ADR-0020 的 Carbon TIS 那条线两边机制就不同)。

### 拿不到只读监听 ⇒ **如实降级**

`watchControlKey` 返回 false ⇒ `canLatch = false` ⇒ 打一条 warn,
维持旧行为(按住 Ctrl 连按会连着触发)。**不假装 latch 生效。**

---

## 四、诚实的边界

### ① Windows 线**曾经**没有 latch(2026-10-24 已补上)

**原状**:`win-input` 模块里没有这个只读监听 ⇒ Windows 上 `canLatch` 恒为 false。

**现已补上**:`win-input` 新增 `watchControlKey` —— 用 `GetAsyncKeyState(VK_CONTROL)`
**轮询 + 边沿检测**(25ms)观察 Control 的按下/松开,喂给**同一份** latch 状态机
(`shortcut-latch.cjs`,与 mac 分支**字节相同**)。
- 选轮询而不是低级键盘钩子:`GetAsyncKeyState` 读**物理键盘状态**,
  **不受 `RegisterHotKey`/globalShortcut 注册影响** ⇒ 即使组合键被系统热键吞了,
  也拿得到 Control 的真实按下/松开;也没有 `WH_KEYBOARD_LL` 的 LowLevelHooksTimeout 风险。
- 拿不到观察源时仍然**如实降级**(`latch=false` + warn),**不假装 latch 生效**。

⚠️ **机制不同、规则一字不差**:mac 靠事件 tap 的边沿,Windows 靠轮询。
规则(触发⇒锁;只有 Control 松开才解锁;Control 按下不能无条件解锁)两边同源同码。

### ② `win` 分支已于 2026-10-24 对齐(见 `ADR-0013-Windows线与macOS线行为对齐.md`)

Windows 包在 `win` 分支上(与 `mac` 分支独立,CI 按分支出包)⇒ 本 ADR 的口径
(⌃S / ⌃D、latch 规则)现在**两边都是真的**,不再是"待同步"。

**但机制层面的差异仍在**(已写进 Windows 线那份 ADR 的风险清单):
- Windows 用系统全局热键(`RegisterHotKey`)**精确匹配** ⇒ `Ctrl+Shift+S` 在 Windows 上
  **不会**触发,而 mac 侧(自己监听)**会**触发 —— 这是"只认 Control、带 Shift 也触发"
  这条规则在 Windows 上的**实现差异**,不是规则差异。
- mac 是**主动 tap**,能**吞掉**按键;Windows 由系统热键吞 ⇒ 效果相近但不完全等价。

### ③ latch 挡的是**触发**,不是"没发生"

锁着的时候,系统热键照样吞掉按键(不往前台漏),只是**不执行动作**。

### ④ 快捷键的诊断字段:两个平台同名同义(2026-10-24 补齐)

`native:getStatus` 现在在两个平台都返回这五栏:

| 字段 | 含义 |
| --- | --- |
| `shortcutCtrlS` / `shortcutCtrlShiftD` | 热键**注册**成功没有(被别的 App 抢走就是 `false`) |
| `latchAvailable` / `controlWatcherRunning` | Control 只读观察器在不在跑(不在跑 ⇒ latch 根本解不开) |
| `latchArmed` | 当前是不是武装的(锁着就触发不了) |

**为什么必须有**:热键被别的程序抢走是**常见故障**,而 `globalShortcut.register`
失败**只返回 `false`、不抛错** —— 不报出来就是「按了没反应」而且无从判断原因。

Windows 线本来就有这五栏,mac 线原先**一个都没有** ⇒ 已补齐,
两个平台的排查顺序从此一致(先看注册、再看观察器、最后看 armed)。

---

## 五、回归

- `node --test tools/verify/verify-shortcut-latch.cjs`:**4/4**(本轮新增)
  —— latch 状态机抽成 `shortcut-latch.cjs`(纯函数,与 `playback-guard.cjs` 同一个套路),
  **已挂进 CI 的硬门禁**(跑不过就不发包)。
- `node --test tools/verify/verify-playback-guard.cjs`:**4/4**(未受影响)。
- 原生模块(`mac-coregraphics`)编译通过;`watchControlKey` 冒烟返回 `true`。
- 变异自检(base 先绿 → 变体被抓住 → 还原复绿):

  | 变体 | 被哪条抓住 |
  | --- | --- |
  | M1:Control 按下时**不看 blocked**就武装 | `迟到的「Control 按下」不能解除 latch` |
  | M2:触发后**不记 blocked** | 同上 |

  ⚠️ 自检**不发任何系统级键盘/鼠标事件** —— 全是进程内的纯函数单测。

---

## 六、教训

**latch 这类"手感",必须两边同一份规则。** 第一版实现里 Tauri 侧是
「Control **按下**才武装」、Electron 侧是「Control **松开**才武装」——
同一个功能、两套语义,用户会拿到两种手感。
⇒ 先定规则,再各写各的适配;规则写进 ADR,两边照抄。

**"事件回调谁先到"是不确定的。** 任何"靠事件解除的锁",都必须扛得住
**迟到的那一个**。

---

## 七、待办(需要单独一轮方案,不在本轮)

- Electron / Tauri 的 `executed` 计数口径不一致。

> 2026-10-24 更正:原列表里的「`win` 分支要不要同步本轮改动」与
> 「Windows 线要不要补 latch」**两条都已经做完了** ——
> Windows 线当天完成对齐,latch 用 `GetAsyncKeyState` 轮询观察 Control 的边沿,
> 规则与本 ADR **一字不差**。
> 详见 `ADR-0013-Windows线与macOS线行为对齐.md`。
