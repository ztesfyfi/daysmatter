# 刻度 · 倒数日

一个简洁的倒数日 / 纪念日 / 工作日提醒应用。纯前端实现，可当网页用，也可打包成 Android APK。

![首页](docs/screenshots/home.png)

## 功能

- **纪念日**：公历、农历都支持，自动算「第 N 周年」，银婚 / 金婚 / 钻石婚等整周年自动标注
- **周年提醒**：提前 N 天进入提醒窗口，提醒中心汇总，网页版可开浏览器通知
- **工作事务**：季度末（3/31、6/30、9/30、12/31）自动倒数，提前 N 个**工作日**提醒；季末遇周末或法定节假日自动顺延
- **倒数日**：未来显示「还有 N 天」，已过显示「已经 N 天」，蓝 / 橙 / 绿三色数字块区分
- **倒数本**：按类别分组（爱情、生日、工作、其他）
- **工作日口径**：周末 + 按年份自动推导的中国法定节假日（元旦、春节、清明、劳动节、端午、中秋、国庆），调休补班日可自行补录
- 归档 / 恢复、JSON 导出导入、日期计算器、深色状态栏、无网络依赖

| 提醒 | 倒数本 |
| --- | --- |
| ![提醒](docs/screenshots/reminders.png) | ![倒数本](docs/screenshots/books.png) |

| 设置 | 编辑 |
| --- | --- |
| ![设置](docs/screenshots/settings.png) | ![编辑](docs/screenshots/edit.png) |

## 下载安装

[**⬇️ 下载 APK（v1.0.0）**](https://github.com/ztesfyfi/daysmatter/releases/download/v1.0.0/kedu-1.0.0.apk) · 校验值见 [SHA256SUMS.txt](https://github.com/ztesfyfi/daysmatter/releases/download/v1.0.0/SHA256SUMS.txt)

- 所有版本在 [Releases](https://github.com/ztesfyfi/daysmatter/releases) 里，每次打 `v*` tag 自动构建并发布
- 仓库内也保留一份：[`dist/kedu-1.0.0.apk`](dist/kedu-1.0.0.apk)
- 支持 Android 7.0（API 24）及以上；包名 `com.ztesfyfi.daysmatter`，版本 1.0.0，约 63 KB
- 首次安装需在系统里允许「安装未知来源应用」

## 网页版

直接双击 `index.html` 就能用，数据存在本机浏览器 localStorage。

想在网页版启用系统通知，需要给它一个安全上下文（`file://` 下浏览器不允许通知）：

```bash
cd countdown-app
python3 -m http.server 8787
# 打开 http://127.0.0.1:8787/index.html
```

macOS 用户也可以直接双击 `start.command`。

## 自己构建 APK

不依赖 Gradle：直接用 `aapt2` + `javac` + `d8` + `zipalign` + `apksigner`，整个包 64 KB，构建 10 秒以内。

前置：JDK 17+、Android SDK

```bash
sdkmanager "platforms;android-34" "build-tools;35.0.0"
```

构建：

```bash
export ANDROID_SDK_ROOT=/path/to/android-sdk
./android/build.sh            # 输出 dist/kedu-<版本>.apk
```

> 注意：`build-tools;34.0.0` 自带的 d8（R8 8.2.2）在处理本工程的匿名内部类时会内部 NPE，脚本默认用 `35.0.0`，也可用 `BT_VER=...` 覆盖。

CI 用 `.github/workflows/build-apk.yml`：push 到 `main` 或手动触发会构建并上传 artifact，打 `v*` tag 时自动发布 Release。

### 签名

仓库内含 `android/keystore/kedu-release.jks`（别名 `kedu`，密码 `kedu2026`），目的是让任何人都能复现出**签名一致**的 APK，方便升级覆盖安装。

**这是公开的私钥**：只适合个人 / 自用分发。若要上架或对外发布，请自行生成新 keystore 并妥善保管：

```bash
keytool -genkeypair -keystore my-release.jks -alias mykey \
  -keyalg RSA -keysize 2048 -validity 10950
KS_PASS=你的密码 ./android/build.sh
```

## 目录结构

```
├── index.html            Web 入口（同时是 Android 的 assets 源）
├── styles.css
├── app.js                业务逻辑：事件模型、提醒、季度末、计算器
├── lunar.js              农历 / 干支 / 生肖换算
├── lunar-data.js         1980—2050 农历数据（紧凑编码，约 1.3 KB）
├── android/
│   ├── AndroidManifest.xml
│   ├── src/.../MainActivity.java   WebView 容器 + 资源映射 + 原生桥
│   ├── res/                       图标、主题、字符串
│   ├── tools/make_icons.py        纯 Python 生成各密度图标
│   ├── keystore/                  自签名密钥库
│   └── build.sh                   构建脚本
├── dist/                 已签名 APK
├── docs/screenshots/
└── .github/workflows/    GitHub Actions
```

## 实现要点

**农历只存必要数据。** 初一日期只能确定年首，每月 29 还是 30 天、哪年闰哪月属于天文观测结果，没有可推导公式。因此每年保留 13 位月长 + 4 位闰月信息，再 base36 压成每年 6 个字符：1980—2050 共 432 字节，`lunar-data.js` 整文件 1.3 KB。1980—2050 全量 25,933 天做了公历↔农历往返校验，0 异常（含 2033 年闰十一月）。

**节假日按年推导而不是写死。** 元旦 / 劳动节 / 国庆用固定日期，春节、端午、中秋用农历换算，清明用 21 世纪近似公式，所以 2027 年之后照样能算。真正的调休安排每年由国务院发布，无法预测，因此在设置里留了「额外休息日 / 调休补班日」两个文本框，粘贴日期即可覆盖。

**Android 容器用虚拟 https 源。** 不是 `file:///android_asset`，而是把 assets 映射到 `https://appassets.local/`，页面处于安全上下文，localStorage 稳定可用，也避开了 `file://` 的各种限制。物理返回键先关弹窗再退视图，最后才退出应用；导出备份走原生桥写入系统「下载」目录。

## 已知限制

- WebView 容器未接入系统级通知（Android 通知需要原生调度与权限），APK 内以「提醒」页作为提醒入口
- 农历数据覆盖 1980—2050；此范围外可在 `lunar-data.js` 末尾按同样 6 字符格式续写，权威日期对照[香港天文台公历农历对照表](https://www.hko.gov.hk/tc/gts/time/conversion.htm)
- 数据存在本机，换设备请用「导出备份 / 导入备份」

## 参考与许可

- 农历数据：[isee15/Lunar-Solar-Calendar-Converter](https://github.com/isee15/Lunar-Solar-Calendar-Converter)（MIT）
- 农历能力参考：[6tail/lunar-javascript](https://github.com/6tail/lunar-javascript)
- 中国工作日思路参考：[honxinn/workday-cn](https://github.com/honxinn/workday-cn)

本项目代码以 [MIT](LICENSE) 许可发布。
