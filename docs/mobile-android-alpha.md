# MostBox Android 开发验收

当前验证对象是全功能开发版，不是已完成适配的 Google Play 或中国大陆商店版。工程入口为 `app/`；三个发行目标见[开发与发行路线](roadmap.md)，已有结果与未覆盖项见[验证状态](validation-status.md)。

## 构建与安装

从仓库根目录进入 `app/` 后运行：

```bash
cd app
npm test
npm run typecheck
npm run bundle:android
npm run build
```

内部 APK 位于 `app/dist/`。正式签名与 AAB 构建入口见[移动端 README](../app/README.md)，内部 APK 的成功构建不能代替正式签名、商店审核或地区适配。版本与构建号以当前项目配置和最终安装包为准。

全功能版默认进入聊天，底栏为“聊天 / 通讯录 / 发现 / 我”；文件与传输入口在发现，节点与账号入口在我。冷启动使用本机 Bare Worklet，远程 daemon、邀请码、签名身份、连接历史和节点切换按实际入口验收。

## 首要闭环：三节点接力

从仓库根目录运行：

```bash
node scripts/android-real-p2p-seed.mjs --handoff-check
```

1. 桌面 A 发布文件；手机 B 打开 `most://`，先显示文件名、CID 和下载确认。
2. 用户确认后传输，完成后重算 CID，再写入 holding 并加入 topic。
3. 退出 A，B 保持前台；全新空数据目录的节点 C 必须从 B 下载并独立校验同一 CID。
4. 重启 B 再测试，确认完整副本可读、topic 恢复；不能仅凭“做种中”文案宣布通过。

## 功能与故障矩阵

| 场景           | 通过标准                                                                                                                                                                                                                                                                                                                                                                                                |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 深链与已有文件 | 冷启动/运行中深链先确认；非法 CID 拒绝；metadata 存在但 blob 缺失时不能报告已有、导出或做种                                                                                                                                                                                                                                                                                                             |
| 大文件与恢复   | 256MiB 和 2GiB 以上发布、下载、校验、保存与接力；记录内存，在受控字节切点停止/切网后恢复且 CID 一致                                                                                                                                                                                                                                                                                                     |
| 文件库与预览   | 移动、重命名（含重名与非法名称）、文件夹改名、收藏、多选删除，重启后保留并同步到同账号设备；图片、PDF、视频、音频、`.docx`、文本可预览，损坏或无法解码的文件给出提示并可交给其他应用                                                                                                                                                                                                                    |
| 系统文件流程   | 保存、打开和分享完整副本；同名不覆盖原文件；取消、磁盘满、权限撤销及输出损坏不误报成功，清理不完整输出                                                                                                                                                                                                                                                                                                  |
| 频道文本       | 创建/加入、分页历史、离线后补历史；文本幂等发送、失败重试不重复，节点切换后不混入旧响应                                                                                                                                                                                                                                                                                                                 |
| 会话状态       | 节点间草稿和会话隔离；未读、删除会话后新消息恢复、频道分享和键盘避让符合实际操作                                                                                                                                                                                                                                                                                                                        |
| 照片和语音消息 | 用户选图/拍照或录音后确认发送，附件按 CID 校验；试听、取消、重试、播放和后台停止录音可用                                                                                                                                                                                                                                                                                                                |
| 连接状态       | 聊天列表、会话页、节点页和“我”页用同一状态模型说明：启动中、未连接、未登录、重连中、无法连接 P2P 网络（HyperDHT 离线）、暂无其他节点、已连接及在线节点数；会话列表用绿点标出有节点在线的频道，会话页显示本频道在线节点数，最新自发消息标注“仅保存在本节点”或“已发给 N 个节点”（只数已确认拿到这条消息的节点；在别的设备上发的消息不标注）；节点离线时发送被拦截并保留草稿。在线数不等于消息已被对方读取 |
| 实时通话       | 频道内加入语音，不响铃。内置节点与远程节点均可发信令；静音、扬声器/听筒/耳机切换；切到后台持续通话并显示可挂断的通知（Android 13 起首次加入时申请通知权限，拒绝不影响通话）；来电时暂停收发；切换网络后自动重连；接不通时提示“无法直连”。墨盒不提供                                                                                                                                                     |
| 远程节点       | 登录、退出、连接与切回本机有等待反馈；重复点击锁定；断网、503 和超时后可重试且保留输入与原有数据                                                                                                                                                                                                                                                                                                        |
| 提醒与权限     | 本地消息提醒由用户开启；仅在使用相应功能时申请相机、麦克风等权限，拒绝后能返回可用状态                                                                                                                                                                                                                                                                                                                  |
| 生命周期       | 前后台、进程停止后任务与 holdings 可恢复；后台保持由用户主动开启，持续通知可停止，切换远程节点后停止本机保持                                                                                                                                                                                                                                                                                            |
| 网络           | Wi-Fi、蜂窝、跨网双机与冷启动分别记录实际提供者、连接时间、传输路径和最终 CID；不能用缓存或后续 Wi-Fi 完成替代蜂窝通过                                                                                                                                                                                                                                                                                  |
| Android 运行库 | Android 10 与较新系统 arm64 真机冷启动、重启、发布与接力；记录系统、ABI 与实际打包的 Bare 运行库                                                                                                                                                                                                                                                                                                        |

现有文件类型策略仍按代码执行；是否调整属于后续产品或商店适配决策。本次文档清理不改变传输范围、权限或功能开关。

后台保持不承诺永久在线、系统清理后独立恢复或所有系统版本都通过。最新运行库、连续息屏、无充电和系统超时均需单独测试。中继配置与实际中继传输也应分别记录。

## 验收环境注意事项

以下是实际验收中踩过的坑，下次开测前先看一遍。

**依赖与构建**

- 根目录不要在依赖不完整时运行 `npm install`：`package-lock.json` 含 `registry.npmmirror.com` 的 remote tarball，受限环境会拒绝拉取，且失败会清空 `node_modules`。恢复办法：临时把 lock 里的 npmmirror 地址换成 `registry.npmjs.org`，运行 `npm ci --ignore-scripts`，`git checkout package-lock.json` 还原，再运行 `node scripts/patch-unixfs-runtime.mjs`。
- `app/package.json` 的 `overrides` 把 `bare-assert` 固定在 1.2.0、`bare-type` 固定在 1.1.1：`bare-type` 1.5.0 起要求 `bare >= 1.37.0`，`bare-assert` 1.3.0 依赖 `bare-type ^1.3.0`（要求 `bare >= 1.32.0`），装上新版后 Android 上 Bare Worklet 启动即崩溃（388ee51 修复）。升级 `react-native-bare-kit` 后，先去掉这两条 override，在真机冷启动验证 Worklet 正常再提交；`sodium-native` 也经这条 override 使用 `bare-assert`。
- `--ignore-scripts` 不会下载 Electron 二进制，桌面端验收前需补装（国内可设 `ELECTRON_MIRROR`）后运行 `node node_modules/electron/install.js`。
- 开屏图由 `scripts/sync-native-android.mjs` 调用 `expo-splash-screen` 插件构建产物里的内部函数生成（非公开 API）。升级 `expo-splash-screen` 后先跑 `node --test scripts/sync-native-android.test.mjs`，再重新构建 APK，确认冷启动开屏正常。
- 模拟器启动报 `No initial system image` 时，系统镜像目录缺 `system.img`：删除 `system-images/android-36/google_apis/x86_64` 后用 `sdkmanager --install` 重装。

**数据隔离**

- 隔离 daemon：`USERPROFILE`、`HOME` 指向独立目录；端口固定 1976，测试前先 `netstat` 确认没有别的 daemon 占用。
- 隔离 Electron 必须在同一条命令里同时设置 `USERPROFILE`、`HOME`、`APPDATA`、`LOCALAPPDATA`（并预先创建 `AppData\\Roaming`、`AppData\\Local`），否则会加载真实的 `~/most-data`。
- 远程节点测试：在隔离 HOME 的 `.most-box/config.json` 写入 `{"node":{"host":"0.0.0.0","remoteInvites":["<邀请码>"]}}`。

**真机与 adb**

- 不要对真机发 `KEYCODE_SLEEP`：设备若设有锁屏图案，息屏后测试端无法解锁。需要息屏测试时先确认能人工解锁。
- 中文输入法会改写字母。频道名用纯数字，或用 `adb shell input keyevent` 逐键输入；含 `.`、`:` 的地址用 `input text`。
- 部分 MIUI 上 `uiautomator dump` 会打印无害的堆栈，但输出可用；按 `text` / `content-desc` 取坐标点击比固定坐标稳。
- Git Bash 会改写 adb 的设备路径：`adb push`、`adb shell` 带绝对路径时加 `MSYS_NO_PATHCONV=1`，本机路径用 `C:/...` 形式。
- 设备没有 SIM 时无法验证蜂窝，记录里要写明未测。

**接力脚本与 Web 自动化**

- `scripts/android-real-p2p-seed.mjs --handoff-check` 会在 stdin 等回车：后台运行时用 `(sleep N; echo) | node ...`，期间用深链驱动手机下载。
- 只想让全新节点拉取某链接，可写一个调用 `MostBoxEngine.pullByCid` 的临时脚本（放在 `.tmp/`，不提交）。
- Expo Web 在 Pixel 7 模拟下，`bsk click` 点 RN-web 按钮常无反应：先 `bsk focus @ref`，再 `bsk press Enter --ref @ref`；输入框里的 Enter 只会换行。
- `bsk` 会话默认 5 分钟空闲后停止，长时间等待后需重新 `session start`。

## 已知问题：蜂窝网络冷启动后打开链接慢

2026-12-28 在 Redmi M2007J3SC / 电信 5G 上，应用未运行时点开链接，到连上种子的用时：`3742d534` 修复前 4 次为 18–31 秒，修复后 6 次为 11–39 秒。样本小、波动大，看不出改善。作为参照，iPhone 16 在 Wi-Fi 下（与种子同一局域网）6 次为 2.4–3.6 秒。

时间主要花在打洞：hyperdht 6.37.0 的 `randomPunchInterval` 默认让两次随机打洞至少间隔 20 秒。2026-12-31 手机端改为间隔 1 秒、最多同时 3 次，切到 5G 后的重连明显变快；对本节的冷启动场景尚未复测。

2026-12-28 负责人决定不急着修，未另开 issue。以后处理时：改动前后在同一蜂窝网络下交替测试，每种至少 30 次，并确认 Wi-Fi 下没有变慢。[验证状态](validation-status.md)中 2026-12-07 前后的蜂窝记录列有试过并撤回的做法，先看再动手。

## 单轮记录

记录日期、Git 提交、包名、版本与构建号、APK 文件名及 SHA-256、签名证书指纹、设备型号/系统/ABI、网络/充电/息屏状态、测试 CID、原发布者退出确认、verifier 结果、重启/导出结果以及证据路径。只更新[验证状态](validation-status.md)中有证据的结论，商店发行前另测最终候选包。
