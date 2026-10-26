# Windows 11 · Chrome / Edge 安装指南

适用：Windows 11 上的 Google Chrome 与 Microsoft Edge（两者都是 Chromium 内核，装法一致）。

> **注(2026-10-26)**:本文是 **Windows 线**的安装指南。
> mac 分支已移除 Chromium 扩展路线(见 [ADR-0020](../06-决策/ADR-0020-mac线只支持Safari-移除Chromium扩展路线.md)),
> **mac 桌面交付包不再附带 `browser-extension/` 文件夹**;
> Windows 交付包由 win 分支产出 —— 扩展随安装包进入程序目录,由桌面程序自动注册。

---

## 0. 先看这里:**产品用户不用编译**

> 这一节给**产品用户**(已经拿到安装包 / 桌面交付包的人);
> 下面第 1 节起是给**开发者**的(要改扩展源码、自己构建扩展的人)。

Windows 上的「把密文还原成明文」由一个 **Chrome / Edge 扩展**提供
(桌面程序接管不了浏览器)。扩展**不需要你编译**:

| 你拿到的东西 | 扩展在哪 |
| --- | --- |
| 桌面交付包 `模拟输入-Windows-全部.zip` | 解压后目录里的 **`browser-extension/`** 文件夹 |
| 只下了 `.exe`(GitHub release) | release 页面上的 **`browser-extension-chromium.zip`** |

**装法(Chrome)**

1. 地址栏输入 `chrome://extensions/`
2. 右上角打开「**开发者模式**」
3. 点「**加载已解压的扩展程序**」
4. 选 **`browser-extension` 文件夹本身**(不要进到里面选文件)

**Edge** 同理:地址栏 `edge://extensions/` → 左下角打开「**开发人员模式**」
→ 「加载解压缩的扩展」→ 选同一个文件夹。

⚠️ Chrome 是**按路径**引用这个文件夹的 ⇒ 建议先把它**复制到一个固定位置**
(比如 `C:\模拟输入扩展\`),再从那个位置加载;
否则解压目录一删/一移,扩展就失效了。

装完之后:网页上复制出来的就是**明文**(不再是密文)。

---


## 0. 先看这里:**产品用户不用编译**

> 这一节给**产品用户**(已经拿到安装包 / 桌面交付包的人);
> 下面第 1 节起是给**开发者**的(要改扩展源码、自己构建扩展的人)。

Windows 上的「把密文还原成明文」由一个 **Chrome / Edge 扩展**提供
(桌面程序接管不了浏览器)。扩展**不需要你编译**:

| 你拿到的东西 | 扩展在哪 |
| --- | --- |
| 桌面交付包 `模拟输入-Windows-全部.zip` | 解压后目录里的 **`browser-extension/`** 文件夹 |
| 只下了 `.exe`(GitHub release) | release 页面上的 **`browser-extension-chromium.zip`** |

**装法(Chrome)**

1. 地址栏输入 `chrome://extensions/`
2. 右上角打开「**开发者模式**」
3. 点「**加载已解压的扩展程序**」
4. 选 **`browser-extension` 文件夹本身**(不要进到里面选文件)

**Edge** 同理:地址栏 `edge://extensions/` → 左下角打开「**开发人员模式**」
→ 「加载解压缩的扩展」→ 选同一个文件夹。

⚠️ Chrome 是**按路径**引用这个文件夹的 ⇒ 建议先把它**复制到一个固定位置**
(比如 `C:\模拟输入扩展\`),再从那个位置加载;
否则解压目录一删/一移,扩展就失效了。

装完之后:网页上复制出来的就是**明文**(不再是密文)。

---


## 1. 准备构建产物

在仓库根目录执行：

```bash
npm install
node tools/build.mjs chromium
```

产物目录：`dist-core/chromium/`

```
dist-core/chromium/
├── manifest.json
├── background.js
├── content-isolated.js
├── content-main.js
└── assets/glyph-db.crdb.gz     # 参考字形库（随扩展打包，不联网）
```

> Windows 上如果 npm 安装 puppeteer 失败，可跳过：`npm install --omit=optional`
> 或设置 `PUPPETEER_SKIP_DOWNLOAD=1`，扩展构建本身不需要 puppeteer。

## 2. 加载扩展

### Chrome

1. 地址栏输入 `chrome://extensions/`
2. 右上角打开「开发者模式」
3. 点「加载已解压的扩展程序」
4. 选择 `dist-core/chromium` 目录（**选目录本身**，不要进到里面选文件）

### Edge

1. 地址栏输入 `edge://extensions/`
2. 左下角打开「开发人员模式」
3. 点「加载解压缩的扩展」
4. 选择 `dist-core/chromium` 目录

## 3. 确认已生效

1. 打开任意网页，扩展图标出现在工具栏（可点开详情确认「网站访问」为「在所有网站上」）。
2. 扩展在**浏览器启动后自动生效**，无需手动开启。
3. 权限说明：
   - 只申请了 `storage`（用于缓存映射）与内容脚本的 `<all_urls>` 注入
   - **没有**申请任何主机权限（host permissions），不会读取网页内容或联网
   - 所有分析在本地完成，不上传复制内容、字体或浏览记录

## 4. 自测

仓库自带测试页，起一个本地服务后访问：

```bash
node -e "import('./tests/e2e/server.mjs').then(async m=>{const s=await m.startServer(process.cwd());console.log(s.origin)})"
```

然后打开 `http://127.0.0.1:<端口>/tests/fixtures/c-font-obfuscation.html`，
选中那段文字按 `Ctrl+C`，粘贴出来的应是 **人工智能正在改变世界科技**（页面上显示的那句），
而不是底层乱码。

| 测试页 | 预期 |
| --- | --- |
| `a-normal.html` | 与原生复制完全一致 |
| `b-tamper.html` | 复制出原文，不含 `TAMPERED-GARBAGE` |
| `c-font-obfuscation.html` | 复制出可见文字 |
| `d-dynamic-font.html` | 换字体后自动失效并重新还原 |
| `e-mixed-font.html` | 逐段还原，正常文字不动 |
| `f-complex-dom.html` | 嵌套/跨节点/动态插入都正确，隐藏内容不出现 |

## 5. 卸载

- Chrome / Edge：扩展管理页 →「移除」
- 本地构建目录可直接删除 `dist-core/chromium`
