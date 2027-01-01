# 刻度 · 倒数日

一个以倒数日、纪念日和重要事件提醒为核心的 Android APP。页面资源随 APK 内置，离线使用，数据保存在本机。

![首页](docs/screenshots/home.png)

## 功能

- **纪念日**：公历、农历都支持，自动算「第 N 周年」，银婚 / 金婚 / 钻石婚等整周年自动标注
- **周年提醒**：提前 N 天进入提醒窗口，由 Android 系统通知提醒
- **工作事务**：季度末（3/31、6/30、9/30、12/31）自动倒数，提前 N 个**工作日**提醒；季末遇周末或法定节假日自动顺延
- **倒数日**：未来显示「还有 N 天」，已过显示「已经 N 天」，蓝 / 橙 / 绿三色数字块区分
- **桌面小组件**：提供 2×2 紧凑版、2×4 中版、2×5 大版三种固定尺寸；分别显示 1、2、3 个即将到来的重要日子，支持系统深浅色主题，点击直接打开应用；数据随事件变更自动刷新，并在日期/时区变化时由 Android 后台刷新。工作日倒数会使用应用同步的官方节假日、官方调休补班及个人覆盖日期重新计算；个人补班优先于个人休息日，个人设置优先于官方日期，不依赖重新打开 App。
- **倒数本**：按类别分组（爱情、生日、工作、其他）
- **工作日口径**：支持仅周末双休、中国官方节假日（2023—2027 年含调休补班）、自定义日期三种模式；个人休息日和补班日可覆盖默认规则
- **日期回归测试**：CI 对 1901—2100 年全部 73,049 个公历日期执行农历↔公历往返校验，并检查 2023—2027 年官方节假日与调休补班表
- 归档 / 恢复、带完整性校验的 JSON 备份、合并 / 覆盖导入、离线同步码（可压缩 Base64）、日期计算器、深色状态栏、无网络依赖

| 提醒 | 倒数本 |
| --- | --- |
| ![提醒](docs/screenshots/reminders.png) | ![倒数本](docs/screenshots/books.png) |

| 设置 | 编辑 |
| --- | --- |
| ![设置](docs/screenshots/settings.png) | ![编辑](docs/screenshots/edit.png) |

## 下载安装

[**⬇️ 下载最新 APK**](https://github.com/ztesfyfi/daysmatter/releases/latest) · [查看所有 Releases](https://github.com/ztesfyfi/daysmatter/releases)

- 正式 APK 会随 `v*` 版本标签构建，并自动附加到 GitHub Releases；仅运行手动构建时，APK 只作为 Actions Artifact，不会出现在 Releases 页面
- 当前源码版本：**1.0.4**（唯一来源为 `android/AndroidManifest.xml` 的 `android:versionName`，构建脚本与发版工作流会据此推导 APK 文件名并校验标签一致）；新图标、显示样式切换与紧凑卡片布局从此版本开始使用
- 支持 Android 7.0（API 24）及以上；包名 `com.ztesfyfi.daysmatter`
- 由于 1.0.3 使用新的签名证书，旧版安装用户需要先在旧 App 内导出 JSON 备份，再卸载旧版、安装新版本并导入备份；后续版本可直接覆盖升级
- 首次安装需在系统里允许「安装未知来源应用」

## 应用图标

新图标与 myime 采用同一套 3D 立体插画语言：蓝色渐变圆角底、倾斜的白色螺旋装订日历与巨大的深蓝「1」，配橙色弧线、云朵与星点，表达「从今天起倒数第 1 天」；提供 mdpi 至 xxxhdpi 五档密度位图。

## 自己构建 APK

不依赖 Gradle：使用 Android SDK 的 `aapt2`、`javac`、`d8`、`zipalign` 和 `apksigner` 构建。

前置：JDK 17+、Android SDK

```bash
sdkmanager "platforms;android-34" "build-tools;35.0.0"
```

构建需要注入发布签名材料（不要写进仓库或脚本）：

```bash
export ANDROID_SDK_ROOT=/path/to/android-sdk
export KEDU_KEYSTORE_BASE64="$(base64 -w0 /path/to/release.jks)"
export KEDU_KEYSTORE_PASSWORD="你的密钥库密码"
export KEDU_KEY_ALIAS="你的密钥别名"
./android/build.sh            # 输出 dist/kedu-1.0.4.apk
```

脚本会先从 `android/tools/ic_launcher_assets.json` 还原各密度启动器图标，再复制 `index.html` 引用的全部 Web 资源、编译 Java、dex、对齐并用上面的密钥签名；最后执行 `apksigner verify` 与内置资源完整性检查。

> 注意：`build-tools;34.0.0` 自带的 d8（R8 8.2.2）在处理本工程的匿名内部类时会内部 NPE，脚本默认用 `35.0.0`，也可用 `BT_VER=...` 覆盖。

### 手动触发 GitHub Actions 构建

在 GitHub 仓库页面进入 **Actions → build-apk → Run workflow**，选择 `main` 分支后手动运行。工作流会先执行源码与测试校验，再构建、校验签名与 zipalign，并把 `kedu-1.0.4.apk` 和 `SHA256SUMS.txt` 打包为 Actions Artifact（`kedu-apk`）供下载。推送 `v*` 标签时也会触发构建，并额外核对标签版本与 `versionName`，将 APK 发布到对应 GitHub Release。推送普通 `main` 提交不会自动构建 APK。

### 签名安全与旧版迁移

旧版签名密钥及口令曾出现在公开仓库中，必须视为永久泄露，不再用于新版本发布。当前版本树已移除旧密钥文件，APK 构建改为从 GitHub Actions Secrets 临时取出新密钥；密钥不会写入仓库或构建产物。

首次启用新签名前，仓库管理员需要在 **Settings → Secrets and variables → Actions** 添加以下 3 项 Repository secrets：

- `KEDU_KEYSTORE_BASE64`：新 JKS 文件的 Base64 全文
- `KEDU_KEYSTORE_PASSWORD`：新密钥库密码（本工程密钥条目的密码也使用同一密码）
- `KEDU_KEY_ALIAS`：新密钥别名

未配置这些 Secrets 时，APK 工作流会明确失败，不会回退到已泄露的旧密钥。

**旧版迁移影响：** Android 不允许不同签名证书的同包名 APK 原位覆盖安装。旧版用户必须先在旧 App 内导出 JSON 备份，再卸载旧版，安装新签名版本，最后导入备份。卸载会清除本机数据；未备份的数据无法由新版本自动迁移。新签名版本发布后，后续版本可正常原位升级。

> 仅从当前分支删除密钥文件不会抹除 Git 历史、Fork、克隆或已下载副本。公开历史仍可能保留旧密钥副本；仓库历史清理只能降低继续暴露范围，无法让已泄露密钥重新可信。

## 目录结构

```
├── index.html            Android APP 内置界面入口（不提供独立网页版）
├── boot-error.js         启动/运行时错误提示（外置以满足 CSP）
├── styles.css
├── app.js                APP 业务逻辑：事件模型、提醒、季度末、计算器
├── data-transfer.js      本地备份校验与离线同步码编解码
├── lunar.js              农历 / 干支 / 生肖换算
├── lunar-data.js         1901—2100 农历月数据（仅初一与月长）
├── android/
│   ├── AndroidManifest.xml
│   ├── src/.../MainActivity.java   WebView 容器 + 资源映射 + 原生桥
│   ├── src/.../CountdownWidgetProvider.java  桌面小组件共用逻辑
│   ├── src/.../CountdownWidget2x2Provider.java  2×2 小组件
│   ├── src/.../CountdownWidget2x4Provider.java  2×4 小组件
│   ├── src/.../CountdownWidget2x5Provider.java  2×5 小组件
│   ├── res/                       图标、主题、字符串
│   ├── build.sh                   构建脚本
│   └── tools/                     启动器图标资源与还原脚本
├── dist/                 构建输出目录（不提交签名 APK）
├── docs/screenshots/
└── .github/workflows/    GitHub Actions
```

## 实现要点

**农历只存必要数据。** 使用 ChineseZodiac.com 1901—2100 开放数据（CC BY 4.0），仅保留每月初一的公历日期、月份号、闰月标记和月长；初二至三十由初一日期加偏移计算，不存逐日农历表。1900 年末保留两个月份作为 1901 年初衔接，2100 农历年完整延伸至 2101-01-28。闰月作为独立月份顺序记录，不能与同号平月合并。CI 对 1901—2100 全部 73,049 个公历日期执行双向往返测试。数据来源：Chinese calendar data by chinesezodiac.com, CC BY 4.0。

**工作日规则分层处理。** 官方模式的精确官方数据仅覆盖 2023—2027 年（国务院办公厅已公布的放假与补班安排）；2028 年及以后没有内置官方年度表，使用节日推算作参考，绝非官方调休结果，可能与实际安排不同。用户可切换「仅周末双休 / 中国官方节假日 / 自定义日期」，并通过额外休息日、补班日覆盖默认规则。补班日优先级最高。

**Android 容器用虚拟 https 源。** 不是 `file:///android_asset`，而是把 assets 映射到 `https://appassets.local/`，页面处于安全上下文，避开了 `file://` 的各种限制。Android 正式应用的业务数据以 App 私有 SharedPreferences 为准；升级时从旧版 WebView localStorage 迁移一次。物理返回键先关弹窗再退视图，最后才退出应用；导出备份走原生桥写入系统「下载」目录。

## 已知限制

- 农历数据覆盖 1901—2100；使用 ChineseZodiac.com 发布的月初一与月长数据，香港天文台 1901—2100 公历农历对照表作为独立校验来源，CI 固化 2027 年春节和 2033 年闰十一月等官方表格抽查点。
- 数据只存在本机；应用已禁用 Android 系统备份与设备迁移（`allowBackup="false"` + `dataExtractionRules`），WebView 响应启用严格 CSP，禁止外部脚本与网络连接。换设备可使用 JSON 备份，或生成离线同步码手动复制迁移。合并导入保留本机设置，覆盖导入会替换本机数据；每次写入都会自动保留上一份本机快照，可在「设置 → 数据与备份 → 恢复上次自动备份」撤回覆盖导入或清空操作。同步码不经过服务器，也不提供云同步或 WebDAV

## 参考与许可

- 农历基础数据：[ChineseZodiac.com Open Chinese Calendar Data 1901–2100](https://chinesezodiac.com/data/chinese-calendar)（CC BY 4.0，按要求保留署名）
- 独立校验：[香港天文台公历农历对照表（1901–2100）](https://www.hko.gov.hk/tc/gts/time/conversion.htm)
- 农历能力参考：[6tail/lunar-javascript](https://github.com/6tail/lunar-javascript)
- 中国工作日思路参考：[honxinn/workday-cn](https://github.com/honxinn/workday-cn)
- 2027 年官方节假日安排：[国务院办公厅关于 2027 年部分节假日安排的通知（人社部转载）](https://chinajob.mohrss.gov.cn/h5/c/2026-11-09/635850.shtml)

本项目代码以 [MIT](LICENSE) 许可发布。


## Android 原生提醒

Android APP 使用系统 AlarmManager 调度本地提醒，不依赖页面常驻。默认提醒时间为当天上午 9:00，可在设置中关闭提醒或自定义时刻：

- 倒数日：按事件设置的提前天数或目标日安排一次提醒。
- 公历/农历纪念日：预先安排未来 5 年的提醒日期；农历日期由内置农历数据计算。
- 季度末事务：预先安排未来 8 个季度的工作日提醒。
- 自定义截止事务：按截止前设置的工作日数提醒。
- 手机重启或应用升级后，系统接收广播并恢复尚未触发的提醒。
- 编辑、删除、归档、导入或清空事件时，会重新同步提醒队列。

首次使用请在系统弹窗中允许通知。Android 12 及以上设备可在设置中额外授予“闹钟和提醒/精确闹钟”权限；未授予时会退回系统非精确闹钟，实际送达时间可能延迟。部分厂商的后台限制和省电策略也可能影响通知及时性。

测试通知可在「设置 → 提醒通知 → 测试通知」触发。用户可在设置中关闭系统提醒，并将每日提醒时刻调整为任意本地时间。关闭后会清空已注册的系统闹钟；重新开启或修改时间后会重新计算并注册提醒。


### 事件置顶与排序
- 每条事件可单独置顶；置顶只影响首页头条选择，不改变清单顺序。
- 编辑事件时可通过「上移 / 下移」调整顺序，顺序保存在本机数据中。
- 旧数据和旧备份会自动补齐排序字段，不影响原有事件内容。
