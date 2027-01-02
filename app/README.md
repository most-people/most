# MostBox Mobile

MostBox 的 iOS / Android 全功能开发版和共享 Bare Worklet P2P 核心，产品定位为 DChat：去中心化频道聊天与文件传输。移动工程与桌面/Web UI 分离，但保持相同的 `most://`、CID、Hyperdrive 和做种协议。

## 当前状态

- iOS / Android 使用原生 React Native 界面，MostBox 底栏为“聊天 / 通讯录 / 发现 / 我”；频道管理在通讯录，文件和传输入口在发现，节点与账号入口在我。墨盒保持文件入口。
- 用户可选择文件发布，得到 `most://<cid>?filename=...` 链接并在前台做种。
- 文件库与桌面端一致：文件夹（即文件名里的 `/` 路径，没有空文件夹）、移动、重命名、收藏、多选删除，随账号同步。文件夹可以整个分享：链接打开后是文件清单，里面的文件必须都在本机；内容变了要重新分享，旧链接由新链接取代。
- 应用内预览图片、PDF、视频、音频、`.docx` 和文本（最多显示前 256 KB）；其他类型交给系统应用。PDF 使用 `app/modules/most-pdf-preview`（Android `PdfRenderer`、iOS PDFKit），视频和音频使用 `expo-video`，都需要重新构建安装包。`.docx` 上限与桌面端相同，只读取文件内嵌的图片，不访问外部链接。
- 外部 `most://` 深链只打开下载确认页，不会自动开始下载。
- 手工下载输入与桌面端一致，支持 `most://`、尾部为 CID 的网页入口和裸 CID。
- 下载完成后重算 UnixFS CID v1，校验通过才写入 holding 并加入 CID topic。
- holding 支持复制链接、系统分享、保存副本和删除；删除 holding 后停止本机做种。
- iOS / Android 原生构建启动内置 Bare Worklet 节点，并支持连接远程 MostBox daemon、远程节点切换、远程身份和登录。原生与 Web 共享远程 API、WebSocket 和签名协议。
- 聊天支持频道创建/加入、分页历史、草稿、未读提示、文本和 `most://` 附件；相册、拍摄和按住录音复用 CID 发布与做种流程。录音松手后可试听、取消或发送，本机已有的语音附件可在聊天中播放。相机和麦克风仅在用户使用对应功能时申请权限，切到后台取消正在录制的语音。
- 频道信息可复制名称并分享给朋友；带 `#` 的名称可直接加入或搜索。删除会话列表条目保留频道与历史，新收到的他人消息使会话重新出现。
- 文本和语音在当前页面内失败重试复用发送标识；本机和远程节点按频道、作者与标识去重。语音发送失败保留试听，已发布的录音重试时复用附件。应用重启后仍恢复草稿，但当前不持久化界面的未确认发送标识。
- “我”中可开启新消息静音提醒，点击通知进入对应频道。提醒由本机收到的消息触发，不注册云端推送 token；应用关闭或被系统暂停时不能保证及时提醒。通知不展示消息正文或附件内容。
- “关于 MostBox”可查看版本、当前能力边界，以及隐私政策、使用条款和问题反馈入口。
- 群内可以语音通话，本机节点和远程节点都能用。通话不响铃，成员打开群后加入；声音在设备之间直连，没有中继，接不通时提示“无法直连”。Android 切到后台时由麦克风前台服务保持通话。构建变量 `EXPO_PUBLIC_STUN_URLS` 可换 STUN 服务器，逗号分隔。墨盒关闭此功能。
- Expo Web 使用平台专用入口连接用户已有的 MostBox daemon；浏览器不运行 Bare Worklet，本机 P2P 传输由远程 daemon 完成。
- 原生移动端提供聊天、语音消息、账号身份、远程节点、文件、传输和 P2P 诊断等完整 MostBox 能力；广告、付费和公开内容目录不属于当前产品功能。
- 应用安装包、脚本和可执行文件照常发布与下载。商店版（Play AAB、`build:store`、iOS）接收这类文件时与微信一致在文件名后加 `.1`（如 `setup.apk.1`），系统不会直接安装或执行；CID、校验和做种不受影响。直装包（`build`、`build:release`、`build:emulator`）由构建脚本设置 `EXPO_PUBLIC_MOST_DISTRIBUTION=direct`，不加后缀；未设置时按商店版处理。

## 命令

所有移动端命令都从本目录执行：

```bash
cd app
npm install
npm start
npm run web
npm test
npm run typecheck
npm run bundle:android
npm run bundle:ios
npm run preflight:ios
npm run build
npm run build:web
```

`npm start` 启动 Expo Web，默认访问 `http://localhost:2021`；`npm run mohe` 启动墨盒网页版，访问 `http://localhost:2022`，两者可以同时运行。Android Dev Client 请使用对应的原生 bundle 和设备启动脚本。

`npm run preflight:ios` 会同步 iOS 原生版本、生成 iOS Bare bundle，并检查 App Store 分发档位、Bundle ID、iPhone 设备范围、最低系统版本、隐私清单和 1024 × 1024 无透明通道图标。它不执行 Apple 签名、Archive 上传或 TestFlight 验收。

## Web

Expo Web 生产入口部署在 `https://app.most.box`。浏览器不运行 Bare Worklet，也不直接参与 Hyperswarm；它连接已有 MostBox daemon，由 daemon 完成发布、下载、CID 校验、做种以及聊天和语音信令。原生 Android/iOS 同样可在节点页连接远程 daemon，并在本机与远程节点之间切换。

本地导出：

```bash
npm run build:web
```

Web 导出固定写入 `web-dist/`，不会覆盖 `dist/` 下的 Android、iOS 构建产物。生产环境由 Cloudflare Pages 直接连接 `most-people/most` 仓库，production branch 为 `main`，Root directory 应为 `app`（后台若仍为旧值 `mobile`，需手工修改，仓库变更不会自动同步），Build command 为 `npm run build:web`，Build output directory 为 `web-dist`。推送到 `main` 后 Pages 自动发布到 `app.most.box`，不需要 Cloudflare API Token。

墨盒网页版用同一份代码、按 `inkbox` 配置构建：`npm run build:web:mohe`，输出到 `web-dist-mohe`，由另一个 Cloudflare Pages 项目从 `main` 发布到 `https://mohe.most.box`（Root directory 同为 `app`）。它仍须连接 MostBox 节点，节点要在 `MOSTBOX_ALLOWED_ORIGINS` 追加 `https://mohe.most.box`；墨盒的 APP 备案号只用于 APP，网页不显示。

## 内部 APK

当前配置最低支持 Android 10（API 29）。`build-apk.mjs` 会调用 `build-bare-android.mjs`，按 API 29 重编译 Bare Kit 运行库；不能直接沿用上游预编译库推断兼容性。已有 arm64 Android 10 真机记录见[验证状态](../docs/validation-status.md)，升级 Bare Kit 或更换构建方式后需复测最低系统。

`npm run build` 生成用于真机内测的 arm64 APK 和 SHA256：

- `dist/mostbox-android-<version>-release.apk`
- `dist/mostbox-android-<version>-release.apk.sha256.txt`

该 APK 使用本地 Alpha 签名配置，不能上传 Google Play。

## GitHub Release APK

GitHub Release APK 必须使用跨版本不变的永久 App Signing Key。发布构建缺少任一签名变量时会在构建前失败，不会回退到 debug key：

```powershell
$env:MOSTBOX_ANDROID_KEYSTORE='C:\secure\mostbox-app-signing.p12'
$env:MOSTBOX_ANDROID_KEYSTORE_PASSWORD='<keystore password>'
$env:MOSTBOX_ANDROID_KEY_ALIAS='mostbox-app-signing'
$env:MOSTBOX_ANDROID_KEY_PASSWORD='<key password>'
npm run build:release
```

产物：

- `dist/mostbox-android-<version>-release.apk`
- `dist/mostbox-android-<version>-release.apk.sha256.txt`

构建脚本会使用 Android SDK Build Tools 的 `apksigner` 验证最终 APK，并要求唯一 signer 的证书 SHA-256 为 `476989ca590dc9b87f80d0ed19effb649376d6aa5180bb45f3ac79e5f2306233`。永久 Key 必须长期保管且每个版本复用，否则 Android 无法覆盖升级。

GitHub Release workflow 使用同一组签名值，并从 `MOSTBOX_ANDROID_KEYSTORE_BASE64` Secret 还原 keystore。

## 模拟器 APK

x86_64 Android 模拟器使用独立构建，避免通过 ARM 转译层运行 Bare Worklet 原生扩展：

```bash
npm run build:emulator
```

产物：

- `dist/mostbox-android-<version>-emulator-x86_64.apk`
- `dist/mostbox-android-<version>-emulator-x86_64.apk.sha256.txt`

该 APK 仅用于本地 x86_64 模拟器验证；真机内测和应用商店构建仍使用 arm64。

## APK 构建入口（商店适配阶段使用）

Google Play 以外、接受 APK 的应用商店使用永久 App Signing Key 构建：

```powershell
$env:MOSTBOX_ANDROID_KEYSTORE='C:\secure\mostbox-app-signing.p12'
$env:MOSTBOX_ANDROID_KEYSTORE_PASSWORD='<keystore password>'
$env:MOSTBOX_ANDROID_KEY_ALIAS='mostbox-app-signing'
$env:MOSTBOX_ANDROID_KEY_PASSWORD='<key password>'
npm run build:store
```

产物：

- `dist/mostbox-android-<version>-store-release.apk`
- `dist/mostbox-android-<version>-store-release.apk.sha256.txt`

永久 App Signing Key 必须跨版本、跨应用商店保持不变；不得改用 debug key 或 Play Upload Key。

## AAB 构建入口（商店适配阶段使用）

本地 AAB 构建必须提供独立 upload key；缺少任一变量时脚本会在构建前失败，不会回退到 debug key：

```powershell
$env:MOSTBOX_ANDROID_KEYSTORE='C:\secure\mostbox-upload.jks'
$env:MOSTBOX_ANDROID_KEYSTORE_PASSWORD='<keystore password>'
$env:MOSTBOX_ANDROID_KEY_ALIAS='mostbox-upload'
$env:MOSTBOX_ANDROID_KEY_PASSWORD='<key password>'
npm run build:play
```

产物：

- `dist/mostbox-android-<version>-release.aab`
- `dist/mostbox-android-<version>-release.aab.sha256.txt`

也可以使用 EAS `android-production` profile 构建 App Bundle，由 EAS credentials 管理 upload key：

```bash
npx eas-cli@latest build --platform android --profile android-production
```

现有 APK/AAB/EAS production 命令只定义构建与签名格式，不定义发行版本或审核状态。全功能版稳定后再适配海外和中国大陆商店版，范围及现有 profile 差异见[开发与发行路线](../docs/roadmap.md)。中国大陆 Android 包名为 `most.people`（`inkbox` 配置）；2026-11-26 已用永久分发密钥生成 `0.8.4 / 804` 候选 APK，完成静态校验、Android 12 安装与小文件前台接力，见[验证状态](../docs/validation-status.md)。该证据不代表备案受理、完整合规或商店审核通过。

在配置上述签名变量后，墨盒构建需同时设置原生与 JavaScript 产品选择：

```powershell
$env:MOST_PRODUCT='inkbox'
$env:EXPO_PUBLIC_MOST_PRODUCT='inkbox'
npm run build:store
```

构建脚本的默认文件名仍为 `mostbox-android-<version>-store-release.apk`，应先核对实际包名、显示名和签名，再按发行目标另行归档，避免用文件名判断产品配置。

不带通知模块的发行版（墨盒）在 APK 构建结束时会检查最终 manifest：只要存在接收开机、重启或覆盖安装广播（`BOOT_COMPLETED`、`REBOOT`、`MY_PACKAGE_REPLACED` 等）的组件，或者存在 `expo.modules.notifications`、Firebase 推送组件，构建就会失败。应用商店的隐私检测会把这类组件判为「频繁自启动和关联启动」。关闭语音（`features.voice: false`）或后台做种（`features.backgroundSeeding: false`）的发行版，构建时还会排除 `expo-audio`、`react-native-webrtc` 和本地模块 `most-voice-call`，或本地模块 `most-background`，最终 APK 若仍声明它们的权限（`MODIFY_AUDIO_SETTINGS`、`RECORD_AUDIO`、`FOREGROUND_SERVICE`、`FOREGROUND_SERVICE_DATA_SYNC`、`FOREGROUND_SERVICE_MICROPHONE`）同样构建失败；所有 APK 都不得包含 `react-native-webrtc` 自带的录屏服务；语音代码在运行时解析 `expo-audio` 与 `react-native-webrtc`，模块缺席时不显示播放器、录音直接报错。商店包必须通过上述 `npm run build:*` 入口构建，不要手动 `expo prebuild` 后直接跑 Gradle；手动构建的包可以用 `node scripts/verify-apk-manifest.mjs <apk>` 单独检查。

## 验收

Android 真机验收清单见[Android 验收](../docs/mobile-android-alpha.md)。最高优先级回归仍是原发布者退出后，由 Android 前台种子继续向新节点传播。从仓库根目录执行：

```bash
node scripts/android-real-p2p-seed.mjs --handoff-check
```

## 边界

- 本机节点在后台受系统调度限制，返回前台后恢复节点和 topic；Android 已有用户主动开启的后台保持服务，当前覆盖和系统边界见[验证状态](../docs/validation-status.md)。远程节点可按 daemon 能力继续后台传输。
- 保存或分享产生的是用户可见副本；MostBox 内部 holding 副本用于 CID 校验和做种。
- Android、iOS 和 Expo Web 均验收远程节点断线与重连、身份登录和节点切换；Web 仅额外受浏览器无法运行 Bare Worklet 的限制。
- CID 即权限，链接泄露后无法从 P2P 网络统一撤回。
- 历史 iOS 模拟器 Release 和无签名 `iphoneos` arm64 Release 曾构建通过，不能代表当前候选包；当前签名真机流程见[iOS 验收](../docs/mobile-ios-feasibility.md)。

## 协议不变量

- 原生链接固定为 `most://<cid>?filename=...`。
- CID 是唯一内容身份。
- Hyperdrive 文件路径固定为 `/<cid>`。
- 下载内容必须重算 UnixFS CID v1，校验通过后才保存和做种。
