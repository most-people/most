# MostBox 验证状态

本文件记录既有开发、构建和真机验证；各节结论以列明的提交、包和验证范围为准。2026-11-23 的本地测试归档已移出仓库，不据此新增真机或可靠性验收结论。内部验证包不能直接作为商店候选包。

## 2026-12-24：0.9.2 五子棋举报、屏蔽与用语过滤（真机）

代码为 `pre` `3c7b151d`（0.9.2 / 902），在干净的 worktree 里 `npm ci` 后构建。

- 自动测试：根目录 `npm test` 877 项（新增用语过滤单元测试 6 项、`GomokuMatch` 屏蔽与过滤 2 项、两台引擎的 HTTP 集成测试中加入过滤与屏蔽；OpenAPI 操作数改为 53）；`app` `npm test` 172 + 158（移动核心两节点测试加入过滤与屏蔽）；前端 120；`typecheck`、`app` 类型检查、改动文件的 lint 无错误。
- Play AAB：`npm run build:play`，SHA-256 `01a2511cc3787dc7a0806e8f3898633a2ed4136e151afb511f47128621c92e98`，`most.box` 902 / 0.9.2，targetSdk 36，仅 arm64-v8a，由 upload key 签名；声明的权限与 804 相同。
- 安卓真机（同一提交、调试签名、商店版行为 `EXPO_PUBLIC_MOST_DISTRIBUTION=store`，在已装旧版上覆盖安装，数据保留；Redmi K30S Ultra / Android 12 与 Xiaomi MIX 2S / Android 10，同一 Wi-Fi，公网 DHT）：两台“发现 → 游戏 → 开始匹配”后约 20 秒内互相匹配；开始按钮下的提示为新文案；对局中显示“举报”“屏蔽”按钮；MIX 2S 发 `fuck you idiot`，两端都显示 `＊＊＊＊ you idiot`；Redmi 长按对方消息弹出“举报 / 屏蔽 / 取消”；“举报”弹出系统邮件应用选择，intent 为 `mailto:dev@most.box`，主题 `MostBox report: Gomoku`，正文含模式、时间与过滤后的对方消息（未打开草稿、未发送）；“屏蔽”确认后 Redmi 显示“你已屏蔽对方，对局已结束”、对方消息清空、“屏蔽”按钮隐藏、提示“已屏蔽”，MIX 2S 显示“对方已离开”；之后“换个对手”重新进入匹配。每项各 1 次。
- 未覆盖：iOS；网页页面只做了类型检查与单元测试；中文词表在真机上未输入（`adb` 只能输入 ASCII），由单元测试与移动核心测试覆盖；Play 上传与预发布报告。

## 2026-12-20：快传改为同账号设备传输（本地）

负责人决定不再修配对（第二轮审查发现配对码可被读取与在线猜测、配对状态每节点一份、joinPeer 互相取消、写入失败误报成功等问题，根源都在“配对码 + 每节点一份状态”），改为参考“文件传输助手”和输入法“隔空传送”的同账号设备传输：快传条目是账号同步日志的 `send` 条目（[聊天](protocol/v2/chat.md) §8.4，向量在 `docs/protocol/vectors/account-sync.json`），身份与权限随账号，没有码也没有单独连接。两个版本都可发文字（墨盒由产品开关 `features.quickSendText` 控制，默认开）；50 MB 以内、24 小时内的文件在线设备自动接收；设备配对（`most-pair/1`、`/api/pair*`、`paired-devices.json`）整体删除，从未进入发布版本。下节记录的是被取代的配对实现。

- 实现：共享模块 `server/src/core/quickSend.js`；桌面 HTTP `GET`/`POST /api/send`、`DELETE /api/send/{id}`（需登录，OpenAPI 51 个操作）；网页 `/send/` 时间线（3 秒轮询）；移动“发现 → 快传”（远程节点模式下不可用）。
- 通过：`npm test` 804/804（新增快传单元测试 6 项、两台桌面引擎集成测试 3 项：文字到达与删除同步、小文件自动下载并记入 holding、不同账号互不可见与未登记同步报错）；自动接收的变异检查（跳过下载）使集成测试失败；`npm run test:cross-core` 15/15（新增 `scripts/quick-send-cross-core.test.js`：桌面与移动核心双向发文字和小文件、自动接收、删除同步）；`npm run test:protocol` 13/13；`app` `npm test` 167 + 132；`npm run lint`、`typecheck`、`typecheck:strict-router`、`app` 类型检查无错误。
- 网页（browser-skill 驱动 Chrome，两个隔离的真 daemon：A 在 127.0.0.1、B 在局域网 IP，同一新账号登录，公网 DHT）：A 用 Enter 发文字，B 约 3 秒内显示且来源为“网页”；B 发 300000 字节文件，A 自动下载，holding 的 CID 与原文件重算的 CID 一致（`bafybeih7gz5…n2y6eq`），条目显示“保存”；A、B 各删一条，对方页面下次轮询即消失，文件 holding 保留；A 发 51 MB 文件，B 不自动下载、显示“接收”，点击后下载完成变为“保存”。验证中发现并修复两处网页问题（同样修在手机页面）：后台标签页首次加载被跳过而显示“还没有内容”；刷新合并保留了比最新一页更早的旧条目，导致已删条目不消失。“保存”走浏览器原生保存对话框，未自动化。
- 模拟器（`MostBox_API36_x86_64`）：墨盒包（`inkbox`、商店版，SHA-256 `8ffa35beb2d63ee7a009f8db6802f0e750a9dff38360025cfb2411a83e751fee`）“发现”页不显示快传；经 `most://` 链接“确认下载”后提示“文件已通过 CID 校验并开始前台做种”；经系统文件选择器发布文件后显示“做种中”，本机新启动的桌面引擎凭链接约 5.5 秒下载完成，字节与 CID 一致（公网 DHT）。全功能包（SHA-256 `5b041d0023f019928436d4b65ede0927791f6cb84818698fd4f8bf56c437af37`）未登录时快传页显示“登录”按钮，点击进入节点页的登录面板（与聊天页一致）。
- 负责人 2026-12-20 决定：墨盒先上架、后加功能。墨盒没有登录入口（登录面板随远程节点一起隐藏），快传用不了，因此用产品开关 `features.quickSend` 对墨盒隐藏入口；以后加“只登录本机账号”的入口后再打开。
- 模拟器登录后收发（全功能包，SHA-256 `d1c1d7b55bcf47a9084e32b9733718071d8b3ad35f80c940bb1e2ec49404d187`；同一测试账号，另一端为本机真 daemon + 网页，公网 DHT）：手机发文字，网页约 3 秒内显示且来源为“Android 手机”；网页发文字与 195 KB 文件，手机收到文字，文件自动下载并显示“打开”；手机经系统文件选择器发文件，桌面自动下载并显示“保存”；手机删除一条、网页删除一条，另一端都随之消失。验证中发现并修复：手机快传页弹出键盘时输入框和发送按钮被键盘挡住（页面在应用标题栏下方，键盘避让的偏移量只算了状态栏）；改为测量页面在屏幕上的实际位置作为偏移量后，输入框位于键盘上方。
- 安卓真机（全功能 arm64 本地构建，SHA-256 `16329f8a75ace875a9b5cd6de1922f3ba1859d4e31fd48af41bd58f700b181ca`，含键盘修复；Redmi K30S Ultra / Android 12 / 电信 5G 蜂窝，Xiaomi MIX 2S / Android 10 / Wi-Fi，两台登录同一账号，跨网络）：微信输入法弹出时输入框与发送按钮在键盘上方；Redmi 发文字，MIX 2S 约 4 秒收到（来源“Android 手机”）；MIX 2S 发 1 MiB 文件，Redmi 约 6 秒自动下载完成显示“打开”；Redmi 发 512 KiB 文件，MIX 2S 约 5 秒自动下载完成；Redmi 删除一条，MIX 2S 约 3 秒消失。每项各 1 次，不是成功率统计；连接路径（直连/打洞/中继）未记录。
- 未覆盖：英文/繁体界面只做了类型检查；iOS（键盘避让在 iOS 上未验证）；成功率与时延分布；墨盒发文字是否需要变更备案由负责人确认。

## 2026-12-14：配对快传（本地与模拟器，已于 2026-12-20 被取代）

负责人决定墨盒先做“配对快传”、群以后再说（固定配对、一次性码、不传文字、桌面一起做、双向、不限数量）。规范见[连接](protocol/v2/connection.md) §4（`most-pair/1`），向量 `docs/protocol/vectors/v2/pairing.json` 由不导入实现的独立脚本（只用 `node:crypto`）算出。代码为 `pre` `63eed73` 加本节改动（随本节一起提交），Windows 11，Node 26，只用本机 hyperdht testnet 与本机自建引导。

- 实现：桌面引擎与移动核心共用 `server/src/core/devicePairing.js`；桌面 HTTP `/api/pair*`（配对状态每节点一份：发起/取消配对与解除配对只允许本机 loopback；读取状态、ping、发送与忽略文件对任何能访问该节点的客户端开放；OpenAPI 59 个操作）与网页 `/send/`（快传）；移动“发现 → 配对快传”，收到的文件走常规收文件确认（商店版 `.1` 规则与 CID 校验照旧）。
- 通过：`npm test` 810/810（含新增单元测试 9 项、两台桌面引擎的集成测试、配对 API 测试 2 项）；`npm run test:cross-core` 14/14（新增 `scripts/pairing-cross-core.test.js`：桌面出码、移动入码配对，双向 ping，双向发邀约并按链接下载校验，移动重启后自动重连，移动解除配对后桌面同步删除）；`npm run test:protocol` 13/13；`app` `npm test` 164 + 137；`npm run lint`、`typecheck`、`typecheck:strict-router`、`app` `typecheck` 无错误；`app` `npm run bundle:android` 打包成功。
- 真 daemon（`server/cli.js`，本机自建引导）经 HTTP 与一个无界面桌面引擎配对：约 1 秒配对成功，ping 往返 1 ms，收到对方的文件邀约，`paired-devices.json` 已写入。
- 安全边界（规范 §4.1）：6 位码可由 DHT 上的 topic 离线穷举，10 分钟内抢先者可完成配对；未用 PAKE。
- 网页面板（browser-skill 驱动 Chrome，真 daemon + 本机自建引导 + 无界面桌面引擎）：网页出码、对方入码约 1 秒配对成功并显示在线，“测试”往返 1 ms；对方发来的邀约显示在“收到的文件”，点“接收”后下载完成并记入 holding；网页“发送文件”选文件后对方收到并下载校验一致；“解除配对”确认后两端列表都清空。
- 模拟器（`MostBox_API36_x86_64`，`npm run build:emulator` 全功能 x86_64 包，SHA-256 `a514efffc00ac024cb3093d216f12c58d51306b48a1a05012957436fa10014aa`）与本机真 daemon 经公网 DHT 互通（连接路径 direct）：手机“发现 → 配对快传”出码、网页入码约 8 秒配对成功；手机“测试”往返 2 ms；网页发文件，手机点“接收”弹出常规“确认接收”，确认后显示“文件已通过 CID 校验并开始前台做种”；手机经系统文件选择器发文件，网页接收后记入 holding；强制停止手机应用后桌面约 9 秒显示离线，重新打开约 4 秒自动重连（未重新输码）；手机“解除配对”确认后桌面列表约 1 秒内清空。
- 2026-12-15 跟进：P2P Ping 与配对快传重复，已整体移除（桌面、移动、远程节点客户端、HTTP API、规范 connection §4 与向量；`p2p-ping/*` 标签登记为已停用），配对规范改为 connection §4；功能改名“快传”（英文 Quick send），网页放在 `/ping/` 的“快传”页签（`/ping/#pair` 直接打开；同日已拆为独立页面 `/send/`，`/ping/` 只保留网络连通性），首页改为四张同等大小、各自配色的卡片（快传、聊天、文件、Web3）；配对接口不再按管理接口处理。重跑：`npm test` 796/796（减少的是 P2P Ping 测试），`test:protocol` 13/13，`test:cross-core` 14/14，`app` `npm test` 164 + 133，lint、三项类型检查、`bundle:android`、网页构建均通过。
- 未覆盖：墨盒（`inkbox`）配置的包与商店版包（本次模拟器包是全功能版，配对界面与入口相同）；真机与跨网络（蜂窝、跨 NAT）；iOS；墨盒备案材料是否需要变更由合规私有仓库跟进。

## 2026-12-12：网页上的账号同步（本机两节点，手动驱动浏览器）

代码为 `pre` `09c916e` 加本节的修复（随本节一起提交），Windows 11，Node 26，Chrome 159 经 browser-skill 操作。只用本机自建引导（`scripts/dht-bootstrap.js`，127.0.0.1:49800）。设备 A 是 `127.0.0.1:1976` 上的节点，页面从 `localhost:1976` 打开；设备 B 是监听局域网地址 `192.168.x.x:1976` 的真 daemon（`server/cli.js`，用临时主目录放配置），页面从该地址经 HTTP 打开。测试身份和随机群用后即弃。

- 发现并修复 6 个缺陷；第 1–4 项附回归测试（去掉修复后失败、加上后通过），第 5、6 项靠浏览器与重启实测验证：
  1. **网页无法登录**：`7abfb1e` 把同步 topic 改为规范值后，`deriveAccountSyncTopic` 依赖 `node:crypto`，而网页打包里它是空壳，登录时抛错，只提示“登录失败”。改用 ethers 的 `sha256` 按同一标签计算；协议向量测试核对与规范值相同。
  2. **刚登录时不显示设备数和单设备警告**：资料页读状态的请求比自动登记先返回，读到“未登记”后不再刷新。改为读到“未登记”就先登记（幂等）再读。浏览器中确认登录和整页刷新后都显示“目前只有这一台设备……”，两台设备时显示“已同步 2 台设备”。
  3. **启动时收到的同步条目被丢掉**：引擎在 `start()` 中就扫描账号日志、连接对端，应用条目却要求引擎已初始化，失败后这些条目在本次运行内不会再交付。实测：B 停机期间 A 新建的群，B 重启 1.5 分钟后仍没有。改为先等初始化完成再应用（桌面引擎与移动核心）；`server/tests/integration/accountSync.test.js`、`scripts/account-sync-cross-core.test.js` 各新增一项。
  4. **启动时 daemon 崩溃**：同账号设备在线时，文件 swarm 在初始化完成前就有连接，`server/index.js` 的连接事件调用 `getNetworkStatus()` 抛错，异常未捕获，进程退出（实测 1 次）。改为初始化完成前不广播网络状态；`server/tests/unit/daemonEvents.test.js` 新增一项。
  5. **启动时对端的频道握手被丢掉**：初始化完成前收到的频道帧处理失败（`getNodeId()` 抛错）后不会重发，B 在之后加入的群里一直拿不到 A 的 writer core（实测 5 分钟）。改为频道帧先等初始化完成再按序处理。只有桌面引擎有此问题（移动核心用不检查状态的私有方法）。
  6. **HTTP 局域网地址打开的页面一进群就出错**：节点页面经 HTTP 局域网地址打开时不是安全上下文，没有 `crypto.randomUUID`，一进群就进入错误页。改用 `crypto.getRandomValues` 生成同格式 UUID。
- 修复后的流程：A 登录 → 建群、经输入框发 3 条消息 → B 页面登录同一账号 → 两边资料页都显示“已同步 2 台设备”；B 自动加入该群，3 条消息都在；B 页面开着时 A 新建第三个群并发消息，B 页面约 4 秒后自动出现该群（不刷新）；B 停机，A 新建第四个群并发消息，B 重启后几秒内加入该群并取得消息；再停 B，A 在第一个群发消息，B 重启后取得。修复后的 3 次重启日志里没有“未初始化”类错误。无消息的群按设计自动折叠。
- 测试：`npm test` 798/798，`npm run test:cross-core` 13/13，`npm run test:protocol` 13/13，`npm run test:frontend` 112/112，`npm run test:exit-drill` 1/1，`app` `npm test` 161 + 137；`npm run lint`、`typecheck`、`typecheck:strict-router`、`app` `typecheck` 无错误。
- 测试脚本的局限：`scripts/drill-node.js` 不调用 `bindEngineEvents`，页面收不到实时事件，所以实时更新须用真 daemon 验证。从 `localhost` 或 `127.0.0.1` 打开的页面固定连 `localhost:1976`，同一台机器上的第二个节点要换地址访问。
- 未覆盖：桌面 Electron 界面、手机真机、跨机器真实网络、“保存我的全部文件”的界面操作（只确认开关显示）。

## 2026-12-11：账号同步取代账号备份（本地测试）

负责人决定移除账号备份，改为“备份就是设备”（[数据自管设计](data-custody-design.md)）。代码为 `dev` `f9c7b9c` 加当时未提交的工作区（随后提交为 `7abfb1e`），Windows 11，Node 24，只用本机 hyperdht testnet。

- 改动：账号同步移到桌面与移动共用的 `server/src/core/accountSyncLog.js`；topic 改为规范值 `H("topic/account-sync", syncKey)` / `H("topic/account-sync-chat", syncKey)`（此前桌面实现用 HMAC 派生，与规范不一致，按早期不兼容策略直接改正，旧版桌面节点之间的同步不再互通）；移动内置节点实现同步（群、文件列表）；所有客户端登录即同步，界面显示设备数并在只有 1 台时警告；新增每台设备的“保存我的全部文件”。备份导出、导入、文件夹备份、移动快照及 `/api/user/export`、`/api/user/import*` 已删除（OpenAPI 52 个操作）。
- 新向量：`docs/protocol/vectors/account-sync.json` 增加两个 topic；桌面测试以纯 SHA-256 重算作为预言机，移动向量测试用 `app/node_modules` 的依赖重算。
- 通过：`npm test` 796/796；`npm run test:frontend` 112/112；`npm run test:cross-core` 12/12（含新增 `scripts/account-sync-cross-core.test.js`：桌面引擎与移动核心同账号，群与文件记录双向同步、退群同步、两端开启“保存全部文件”后按 CID 取得对方文件）；`npm run test:exit-drill` 1/1；`npm run test:protocol` 13/13；`app` `npm test` 161 + 137 全部通过；`npm run lint`、`npm run typecheck`、`typecheck:strict-router`、`app` `tsc --noEmit` 无错误。
- 未覆盖：手机真机（内置节点同步、“保存全部文件”、界面）；网页与桌面界面手动操作；跨机器真实网络下的移动核心参与；第三方照[节点退出演练清单](node-exit-replay.md)重放。设备数只计入本机与 30 天内打过招呼的设备，丢失的设备 30 天后才从计数中去掉，这期间界面仍会多算它。

## 2026-12-02 至 12-11：账号备份（功能已移除）

2026-12-11 负责人决定移除账号备份，改为“备份就是设备”（见上节与[数据自管设计](data-custody-design.md)）。此前为备份做过的验证随代码一起失效，不再作为现行结论，原文见 git 历史（本文件 `7abfb1e` 之前的版本）：

- 2026-12-02：备份 v2 本地测试与本地最小版节点退出演练（凭备份文件恢复）。
- 2026-12-03：备份含文件字节的目录格式（本地测试）。
- 2026-12-10：跨机器真实网络节点退出演练，从备份恢复 10/10；同时修复备份中 writer core 块证明缺 Merkle 路径节点的缺陷。原始日志 `docs/evidence/2026-12-10-exit-drill-real.jsonl.gz` 保留。
- 2026-12-11：网页界面上的单文件与文件夹备份、恢复（本机，手动驱动浏览器）。

## 2026-12-10：节点退出演练（跨机器真实网络，从已有设备恢复）

[数据自管设计](data-custody-design.md)阶段 3 的另一条路径，按当时的用户说明「备份、恢复与换节点」（2026-12-11 随账号备份移除，见 git 历史） §3.1：用户没有备份文件，只有用户名、密码和另一台登录着同一账号的设备。代码为 `dev` `0a27356` 加未提交工作区（演练脚本 `--source device`，修复后的一组另含下面的账号同步修复）；日志 `config.commit` 只记录了 `0a27356`。

- 拓扑：A 是家庭 NAS（远程模式，监听局域网、带邀请码），B 是公网云服务器，用户已有设备 D 与新成员 C 都在本机（Windows，家庭宽带，各自独立的数据目录与节点）。只用自建引导节点。每轮都用新身份、新随机私有群和空数据目录。
- 每轮流程：alice 在 A 上开启账号同步（客户端默认行为），与 bob 发 30 条签名消息、发布 0 B 与 256 KiB+1 B 两个文件 → alice 在 D 上用同一用户名和密码登录（D 也开同步），等 D 经账号同步自动加入该群并取得全部历史，再在 D 上打开两个文件（按 CID 下载）→ A 被 `kill -9` 并删除数据目录 → 干净客户端在空节点 B 上**只登录、开同步，不导出也不导入任何备份**，B 应从 D 得到群、历史与文件列表，并按 CID 从 D 下载两个文件 → D 下线（HTTP 不可达）→ 从没见过 A 与 D 的 carol 在 C 凭加入值入群，此后 C 只能从 B 取得内容。
- **修复前 9/10**（日志 `docs/evidence/2026-12-10-exit-drill-device-before-fix.jsonl.gz`）：第 5 轮 D 在 180 s 内没有得到该群（文件列表在 D 上是它自己下载时写入的），B 随之也没有，C 无从入群。本机复现（三个节点都在本机）3 轮失败 1 轮，同步状态显示 A、D 各自只有本机 1 个同步日志 core。节点日志：D 在文件 swarm 上早已连到 A，但聊天 swarm 一直没有连接。原因是同账号设备只经聊天 topic 上的 `account-hello` 互相得知同步日志 core，账号同步加入 topic 后不做重查，第一次查找错过对方公告就要等 Hyperswarm 十分钟后的默认重查。修复：`server/src/node/accountSync.js` 登记后按频道相同的节奏（5、15、30、60 秒）对账号聊天 topic 重新查找，收到同账号其他设备的 hello 即停止；只改本地查找策略，线上字节不变，[发现 §4](protocol/v2/discovery.md#4-重新查找) 已同步。`server/tests/unit/accountSyncNode.test.js` 新增两项（无应答时按节奏重查、收到 hello 后停止），去掉修复后失败。修复后本机 15/15。
- **修复后跨机器 10/10**（日志 `docs/evidence/2026-12-10-exit-drill-device.jsonl.gz`，公网服务器地址与引导 IP 已替换为占位；`node scripts/node-exit-drill-real.js --summarize <文件>` 重算）：地址不变、加入值保留；A、D 各见 2 个同步日志 core，B 见 3 个；D 发现该群 P50 7.2 s、最大 8.3 s；B 发现该群 P50 6.6 s、最大 16.2 s，取得全部 30 条历史约 1.2 s，文件列表约 0.1 s，从 D 下载两个文件约 1.1 s，字节与 CID 一致；D 下线后 C 取得完整历史 P50 6.2 s、最大 18.5 s，C↔B 新消息双向约 1 s，C 从 B 下载 256 KiB 文件约 1 s，CID 一致。等待按 1 s 轮询。B 侧连接路径 7 轮 2 条 holepunch、2 轮 holepunch + direct、1 轮 open + holepunch，C 侧每轮 2 条 open，未经中继。
- 边界：只证明 D 已有的内容可经账号同步与按 CID 下载转到 B；D 上没打开过的附件、D 没收到的消息不在其中。账号同步只在桌面与节点 HTTP（含 Web、App 远程模式）实现，手机内置节点不能作为 D。未覆盖：界面操作、移动核心参与、蜂窝与跨运营商网络、更大的群与文件、第三方照文档手动重放与作者介入次数。

## 2026-12-10：real-wifi 复测（60 s 找种子时限之后）

- 设备 Redmi M2007J3SC / Android 12，与本机桌面同一家庭 Wi-Fi（192.168.31.0/24），上游公共 DHT。APK 为 `dev` `3128028`（app 代码同 `fc403cb`）本地构建的 debug 签名包，SHA-256 `3400ff516efece893cc6562a60f88b2c256493825fd2011196c938e14a709711`；手机上已装的包与从该提交重新构建的包字节相同。
- 命令 `node scripts/real-device-relay.js --where local --runs 30 --condition real-wifi`，第 0 轮前强制停止 App（冷启动）。**手机下载 30/30；新节点从手机下载 30/30**，发现 P50 5.3 s、P95 6.4 s，完成 P50 5.4 s、P95 6.5 s，按脚本口径达标。手机侧从点“确认下载”到发布者送完整个文件 P50 10.3 s、P95 13.9 s（含界面读取粒度约 3.5 s），冷启动的第 0 轮 13.9 s。
- 2026-11-16 首轮“有 peer 但 0 字节”本轮未再出现，与“移动端 30 s 找种子时限”的推断一致，但不能证明就是该原因：本轮第 0 轮是强制停止后的冷启动，不是重装后的第一轮。日志 `docs/evidence/2026-12-10-real-wifi-retest.jsonl.gz`，`node scripts/relay-churn.js --summarize <文件>` 重算。运行时未传 `--commit`，日志 `meta.commit` 为空，提交以本节为准。

## 2026-12-10：网络切换 4 分钟中断复查

针对 2026-12-07 第 1 次切到 Wi-Fi 时文件 swarm 4 分钟未重建（见 2026-12-07 节），重读当时对端日志并在本地与真机上排查。日志与复现脚本 `docs/evidence/2026-12-10-android-switch-phone-trace.tar.gz`。

- **NAS 回拨被拒：机制已确认。** Hyperswarm 4.17 把尚未完成的出站拨号计入 `_allConnections`；收到同一公钥的入站连接时，若已有连接没有收发过字节、且按公钥比较本端应是发起方，就销毁新的入站连接（`Duplicate connection`）。手机文件公钥（`9bf27c5d…`）大于 NAS（`598ba922…`），NAS 日志中回拨“打开后 9 ms 即 `ECONNRESET`”与此一致。本地 testnet 复现（`pending-dial-repro.mjs`：B 留下失效公告，A 对它的拨号挂起时 B 回拨 A）：A 公钥较大时 B 的两次回拨都在打开后 1 ms 被重置，A 的拨号失败（约 4 s）后 B 下一次回拨成功；A 公钥较小时 B 的回拨立即替换挂起的拨号。挡住回拨的时长等于本端拨号挂起的时长，真实网络中单次可达约 20 s（`PEER_CONNECTION_FAILED`）。
- **服务器回拨失败：原因未查明。** 服务器侧每次是“发起后约 11.7 s 收到 `ECONNRESET`、从未打开”，不是上面的形态（服务器公钥较大，按规则应替换挂起的拨号）。检查过并排除的假设：手机 DHT 误判自己公网可达、切网后仍以过期地址让对方直连（dht-rpc 6.27 的 `firewalled` 只会由 true 变 false，网络变化时不重置）。临时诊断包在手机上读取两个 swarm 的 DHT 状态：蜂窝冷启动、切到 Wi-Fi、Wi-Fi 冷启动及 Wi-Fi 下连续 26 分钟，`firewalled` 始终为 true、`remoteAddress()` 始终为空。另见：切网后 dht-rpc 的 NAT 采样地址仍停在旧网络（打洞时会重新采样，`firewalled=true` 时不进入握手地址）。
- **当前代码复测：** 同一诊断包（`dev` `3128028` 加手机端逐连接日志，不提交）、频道 1207300、两个对端 `pre-0e31818`、上游公共 DHT，30 次切换（各 15 次）**全部恢复**：切到 Wi-Fi P50 5.2 s、P95 9.7 s，切到蜂窝 P50 4.2 s、P95 7.4 s。手机端两个 swarm 共 67 次出站拨号、57 次打开，没有一次打开后即被重置（仅有的 3 次 `ECONNRESET` 是测试结束对端退出时关闭的长连接）；NAS 侧 34 次 `Duplicate connection` 都是新连接替换断线旧连接。12-08 起的切网后断开重传超时连接、按公钥重拨与失连重查让手机自己主动重连，此后各次真机测试（100 次以上切换）未再出现长时间中断。
- 未做：切网时主动取消挂起的出站拨号。复测中未出现需要它的情形，不作推测性修改；若再次出现长中断，用同样的逐连接日志定位。

## 2026-12-08：真机聊天顺畅（网络切换、发消息延迟）

同一台 M2007J3SC、频道 1207300（数百条消息）、两个桌面对端（公网服务器、家庭 NAT 后 NAS），上游公共 DHT。日志 `docs/evidence/2026-12-08-android-switch-and-send.tar.gz`（含对端连接埋点），`node scripts/android-device-chat.js --summarize <文件>` 重算。

- **频道失去最后一个连接时重查**（`3c625f3`）：回归测试复现了“对方发起的连接断开后无人重连”（无此改动 20 s 内不恢复）。真机 30 次切换（Wi-Fi/蜂窝各 15）与改前几乎相同（切到 Wi-Fi P50 14.4 s 对 16.9 s），它保证的是不再出现 12-07 那次 4 分钟中断，而不是加快常见情形。
- **网络切换后断开发不出去的连接**：常见慢情形是切到 Wi-Fi 后旧连接约 13 s 才超时、对端随后才重拨（约 17 s 看到新消息）。各 30 次切换，同一频道依次对照：

  | 版本                                 | 切到 Wi-Fi P50 / P95                | 切到蜂窝 P50 / P95 | 平均      | 最慢       |
  | ------------------------------------ | ----------------------------------- | ------------------ | --------- | ---------- |
  | 固定公钥（改前）                     | 16.9 / 18.5 s                       | 4.1 / 22.2 s       | 8.5 s     | 22.2 s     |
  | 加上失连重查                         | 14.4 / 18.3 s                       | 4.3 / 21.2 s       | 8.4 s     | 21.2 s     |
  | 变化时全部断开                       | 6.9 / 14.7 s                        | 10.4 / 17.7 s      | 9.7 s     | 17.7 s     |
  | 6 s 内没收到字节就断开               | 前 9 次 8 次约 17 s，未改善（停止） | 3.5–4.7 s          | —         | —          |
  | **3 s 内出现重传超时就断开（采用）** | **10.0 / 14.4 s**                   | **5.5 / 7.0 s**    | **7.8 s** | **14.4 s** |

  之后再把等待缩短到 2 s，并对断开的对端按公钥立即重拨（Hyperswarm `joinPeer`，连上或 30 s 后 `leavePeer`），与重查并行。对端已部署同一天代码，两包交替各 28 次切换：切到 Wi-Fi P50 8.0 → **6.4 s**、P95 12.9 → **10.2 s**，平均 6.8 → 5.9 s，超过 10 s 的 7 → 2 次；切到蜂窝不变（P50 约 4 s）。日志 `docs/evidence/2026-12-08-android-switch-redial.tar.gz`。
  只看收到字节无效：刚连上 Wi-Fi 时对端的包仍经蜂窝到达，本机发出的包却到不了对端。采用的规则只在移动内置节点生效；回归 `scripts/cross-core.test.js`“reconnects after a network change”（用测试替身让文件 swarm 的连接重传超时，改前失败）。

- **发消息越来越慢**：移动核心每发一条都从头读频道全部成员的 core、逐条验签求最大时间戳，并倒序扫描本机 core 查重；同一频道里手机到对端的耗时从新频道的 0.6 s 涨到数百条后的 2.3 s。改为按频道增量索引（只读上次之后追加的条目，时间戳按升序保存、按当时的未来上限二分查找，查重仍只看本机 core），启动后在后台预建。App 保持打开时交替各 20 条：**手机到对端 P50 2.8 s → 0.95 s**（0.5–1.0 s）；冷启动后的第一条由 4.5 s 降到 0.49–0.54 s（预建后各 4 次）。新增测试 `mobile-core.test.mjs`“stamps messages after the largest valid ts”固定原有时间戳规则（改前改后都通过）；桌面早已有同样的增量索引。
- **回归：跨机器聊天混沌**（本机桌面 + 公网服务器 + NAS + 本机移动核心，自建引导，与 12-07 修复后那轮相同的随机种子 20261207 和故障序列，新频道 `chaos-net-0808`，远端为 `pre-0e31818`）：120 轮、357 条消息，**C1–C4 零违例**，分区泄漏 0，收敛 P50 911 ms、P95 4672 ms（12-07 为 832 / 5665 ms）；C5 重连后看到离线期间消息：桌面 310 ms、移动 1984 ms（单次样本，12-07 为 520 / 1366 ms）。日志 `docs/evidence/2026-12-08-chat-chaos-cross-host.jsonl.gz`。
- 试过并撤回：冷启动后在 DHT 引导完成时按公钥直拨上次会话的对端（本地保存最近 8 个）。本地测试有效，真机交替各 18 轮（每块首轮因测试对端换了公钥不计）首个文件连接 P50 6.8 s → 7.5 s、P95 9.9 s → 15.2 s，NAS 连上 18/18 → 16/18，未采用。日志 `docs/evidence/2026-12-08-android-recent-peers-rejected.tar.gz`。
- 测量精度：这台手机上一次 `uiautomator dump` 实测 3.3–3.7 s（8 次），屏幕在读取开始时截取，所以“在手机上看到”的时间都带有最多约一次读取的粒度。App 打开时对端消息测得 4–5 s，扣除读取后约 1–1.5 s 以内，与手机到对端相当，不另作延迟处理；对端收到手机消息由对端 250 ms 轮询判定，精度高得多。

## 2026-12-07：安卓真机聊天与文件接力（蜂窝网络，公共 DHT）

设备 Redmi M2007J3SC / Android 12 / arm64，只开电信 5G 蜂窝（Wi-Fi 关闭）。手机装 `pre` `8b78fd2` 本地构建的 debug 签名 APK（第一轮 SHA-256 `795e22ab…`，对照轮 `0fd50955…`，app 代码相同）；对端为两个桌面节点：公网服务器、家庭 NAT 后的 NAS，均用上游公共 DHT，节点代码 `2b4d8c2`。新增 `scripts/android-device-chat.js`（ADB 驱动界面，共用 `scripts/android-ui.js`）：每轮强制停止 App，两个对端各发一条消息，等待 5–20 s 后冷启动 App，测打开频道后多久看到这两条消息（C5 重连），再由手机发一条，测两个对端多久收到。时间含界面读取的粒度（一次读取实测约 3.5 s，见 2026-12-08 节），`--summarize` 从日志重算。

- 手机加入 3 个频道时 30 轮（`docs/evidence/2026-12-07-android-cellular-chat-3ch.jsonl`）：30/30 看到、0 错误。冷启动到频道界面 P50 11.0 s；之后看到对端消息 P50 10.4 s、P95 15.5 s；手机发出到两个对端收到 P50 0.70 / 0.64 s、P95 0.76 / 0.78 s。首次加入（对端已有消息）在加入完成后 5.1 s 看到。
- 只加入 1 个频道、清空数据后 30 轮（下面对照的基线组）：30/30，打开后看到消息 P50 2.85 s、P95 22.9 s，21/30 在 5 s 内；手机发出 P50 0.72 / 0.66 s。两次频道数和时段都不同，不据此断定频道数的影响。
- 连接埋点（`chat-chaos-worker.mjs` 的 `MOST_CHAOS_TRACE`，对端记录每个连接及接受它的本地 swarm）：消息在手机与任一对端的**文件 swarm** 连接建立后才出现；慢的轮次是这条连接在启动后 17–25 s 才建立，与加入后 15 s 的计划重查吻合，说明那几轮前面的查询没找到对端。手机的聊天 swarm 连接更晚：29/30 轮在 90 s 内出现，P50 15.5 s、P95 56.8 s（影响在线状态显示，不影响消息）。NAS 一侧 28/30 轮与手机建立了文件连接，NAS 记录的路径为 `direct`（对方数据先到，NAS 无法判断手机是否打洞），不能据此认定跨运营商打洞。
- **手机每次冷启动都换 swarm 公钥**（文件与聊天 swarm 都随机，见 `docs/protocol/v2/connection.md` §2），对端因此无法回拨，每次重启还在频道 topic 上留下两条死公告。固定公钥会让手机在不同网络间可被关联；负责人决定当前优先速度、改为固定公钥（以后可作为开关），桌面聊天 swarm 同样改为固定：两者都由节点 secret 派生（`server/src/core/swarmKeys.js`，向量 `docs/protocol/vectors/node.json`），回归 `scripts/cross-core.test.js`“keep their swarm keys across restarts”（改前失败）。真机复测（清空数据、只加入 1 个频道，随机公钥包 `b0cf4ef5…` 与固定公钥包 `b44c37f0…` 交替各 20 轮）：打开频道后看到消息 P50 3.26 s 对 3.23 s、P95 3.66 s 对 7.30 s，5 s 内 19/20 对 17/20，速度在误差内相同；服务器在每 10 轮里看到的手机公钥由 22–24 个降到 4 个，死公告不再累积。日志 `docs/evidence/2026-12-07-android-fixed-swarm-keys.tar.gz`。另见：手机做种约 90 个文件时（前面接力测试留下），同样的重连 P50 12.8 s、打开 App 到频道界面 16 s（空数据时 14 s），推测是冷启动要重新加入 90 个文件 topic、与频道发现争用，未做交替对照。2026-12-08 处理：移动核心冷启动后等频道都有复制对端（最多 20 s）再恢复做种（`#restoreHoldingsAfterChannels`，回归 `scripts/cross-core.test.js`“resumes seeding after its channel connects”，改前失败）。真机持有 40 个文件（服务器接力产生）、同一频道、两包交替各 20 轮（APK `b44c37f0…` 对 `d4399713…`）：打开频道后看到消息 P50 3.30 s 对 3.35 s，**P95 12.7 s 对 5.1 s**，超过 6 s 的轮次 2/20 对 0/20；这 40 个文件的失效种子在公网服务器上（连接失败约 3–4 s），未复现 90 个文件时 12.8 s 的中位数，NAT 后失效种子较多时的效果未测。按对端连接埋点（同一组数据，从 App 冷启动算起）：文件 swarm 首个连接 P50 14.0 s → 6.8 s、**P95 55.2 s → 8.9 s**，聊天 swarm 首个连接 P95 19.9 s → 9.7 s；界面读取的粒度（约 3.5 s）掩盖了大部分差别。12-07 测得的聊天连接 P95 57 s 在固定公钥与延后恢复做种后不再出现。日志 `docs/evidence/2026-12-08-android-deferred-seeding.tar.gz`。桌面引擎启动时已分批恢复做种，本次未改。
- 试过并撤回：加入频道时另起一次查找、不等本机 `listen()`。家庭宽带上冷启动找到第一个对端由 5.2 s 降到 2.2 s（各 10 次，加入 20 个 topic 时 8.0 s 降到 1.4 s），但真机蜂窝上交替对照（同一频道，各 30 轮）看到消息的时间没有改善（P50 2.83 vs 2.85 s，5 s 内 18/30 vs 21/30），**且 NAS 与手机的文件连接从 28/30 降到 12/30**：提前拨号时手机的 DHT 尚未完成引导，对 NAT 后对端的连接失败后被 Hyperswarm 退避，之后不再重试。日志 `docs/evidence/2026-12-07-android-cellular-ab.tar.gz`（`ab-base.jsonl` / `ab-fix.jsonl`，`<块>-<组>.peer-0.log` 为服务器、`peer-1` 为 NAS，不含地址）。
- **文件接力（手机作唯一种子，`scripts/real-device-relay.js`，每轮 256 KiB 新文件）**：
  - 发布者与新节点在公网服务器（`real-cellular-server`）：30/30，新节点从手机下载并校验 CID，发现 P50 17.4 s、P95 39.6 s；手机自己的下载 P50 12.2 s、P95 19.8 s。
  - 发布者与新节点在家庭 NAT 后的 NAS（`real-cellular-nas`）：新节点从手机下载 20/20 成功（发现 P50 21.9 s、P95 48.5 s），但**手机从 NAS 发布者下载只有 20/30**。失败时发布者有一条来自手机文件 swarm 的连接却送出 0 字节，手机提示“暂未发现在线种子”。临时诊断包把下载状态写进传输页：失败那轮手机一直是“Finding peers”（还没有任何连接），约 30 s 后放弃——**移动核心找种子的时限是 30 s**（`DOWNLOAD_DISCOVERY_TIMEOUT`，来源于 10-13 的整批提交，无说明），而桌面是 60 s，`AGENTS.md` 规定界面“暂未发现在线种子”的时限也是 60 s。手机放弃后 CID topic 仍在查找，稍后连上发布者却已没有 want，于是出现“有连接、0 字节”。2026-11-16 real-wifi 首轮“有 peer 但 0 字节”的未解失败很可能同因。
  - 修复：移动核心时限改为 60 s；回归 `scripts/cross-core.test.js`“keeps looking for a seed for 60 s by default”（前 32 s 查不到种子，30 s 时报“No online seed”，60 s 时通过）。真机复测（APK SHA-256 `b0cf4ef5…`）：手机从 NAS 下载 **28/30**，其中 5 次超过 30 s（旧时限下会失败），手机下载 P50 19.3 s、P95 46.1 s；新节点从手机 28/28，发现 P50 21.1 s、P95 32.4 s。剩余 2 次失败之一是重装后的第一轮，原因未查。按脚本口径合格次数 28 不足 30，判未达标；端到端 28/30 = 93%。
  - 日志 `docs/evidence/2026-12-07-android-cellular-relay.tar.gz`（主机名已替换为 server / nas），`node scripts/relay-churn.js --summarize <解压后的 jsonl>` 重算；`relay-churn.js` 新增 `real-cellular` 门槛（≥30 次、≥90%，与 `AGENTS.md` 真机门槛一致），带后缀的条件名沿用基础门槛。
- **网络切换（`--switch 1`，App 停在频道里，每轮开或关 Wi-Fi，手机在家庭 Wi-Fi 与蜂窝之间切换；Wi-Fi 与 NAS 同一局域网）**，APK `b0cf4ef5…`：
  - 长时间运行的 App 连续 20 次切换：19 次恢复，切换后对端新消息在手机上出现 P50 4.4 s（切到 Wi-Fi 10 次中 1 次 18.6 s）；手机发出到两个对端 P50 1.1 s。
  - **1 次中断超过 4 分钟**（第 1 次切到 Wi-Fi）：对端消息 120 s 内未到、手机消息也未送达，直到切回蜂窝约 64 s 后才恢复。埋点：手机的聊天 swarm 连接约 35 s 后重建，**文件 swarm（承载消息）没有重建**：服务器回拨每次刚建立就 `ECONNRESET`，NAS 回拨失败，约 80 s 后两端按 Hyperswarm 重试上限停止回拨，手机自己也没有重新连上。原因未查明，需要手机端的连接日志。2026-12-10 复查见文首：NAS 回拨的失败与“手机自己的拨号挂起时拒绝对方回拨”一致，服务器回拨的失败（未打开即重置）原因仍不明，当前代码下未复现。
  - 每次冷启动 App 后各切 3 次、共 3 组：9/9 恢复，切到 Wi-Fi P50 10.5 s、P95 17.3 s，切回蜂窝 P50 23.8 s、P95 31.1 s，第 1 次切换都在 6–10.5 s 内恢复，未复现中断。合计 29 次切换 28 次恢复。
  - 埋点同时显示对端不断回拨手机此前几次运行留下的死公钥（`PEER_NOT_FOUND`），即上文“每次冷启动换公钥”的实际代价。
  - 日志 `docs/evidence/2026-12-07-android-network-switch.tar.gz`（含两个对端的连接埋点）。
- 未覆盖：两台手机互通、iOS、大文件、网络切换期间的文件传输。手机输入经 `adb shell input text`，微信输入法下只有数字可靠，频道名和手机消息均为数字。

## 2026-12-02：聊天网络混沌（kill -9、移动核心参与、分区）

`scripts/chat-chaos-net.js`（`npm run stats:chat-chaos-net`）：4 个节点各为独立进程（3 个桌面引擎 + 1 个移动核心），经本地 HyperDHT testnet 用真实 Hyperswarm 连接。故障：随机 `kill -9` 一个节点（约半数发生在发给它的消息仍在写入时，该消息不算已确认）、`kill -9` 两个节点、正常停止后重启或无故障；每轮 1–6 条签名消息，约 10% 为同 id 重发、30% 为重复文本。结论由 `node scripts/chat-chaos.js --summarize <log>` 从原始日志计算。Windows 11 x64，Node v26.13.0，随机种子 20261202。

| 运行 | 提交      | 轮次 | 消息 | kill -9           | C1–C4 违例 | 收敛 P50 / P95  | 结论               |
| ---- | --------- | ---- | ---- | ----------------- | ---------- | --------------- | ------------------ |
| 1    | `4486546` | 120  | 382  | 76（41 次写入中） | C4 9 轮    | 554 ms / 14.5 s | 测量条件有误，见下 |
| 2    | `dc88734` | 120  | 382  | 76（41 次写入中） | 0          | 547 ms / 12.3 s | 达标               |

第 1 次的 9 轮 C4 差异全部是崩溃前已写入、尚未确认的消息：观测时只在部分节点，后续轮次全部到达所有节点，最后一轮各节点集合一致。原因是当时的收敛等待只要求“已确认消息到齐”，而 C4 要求集合相同；第 2 次改为等待集合相同后重跑。两次原始日志均保留：`docs/evidence/2026-12-02-chat-chaos-net-20261202-run1.jsonl.gz`、`-run2.jsonl.gz`。

**第 3 次：加入网络分区（`0246539`，随机种子 20261203）。** 故障增加 `partition`（4 个进程随机分成两组，每个进程在 HyperDHT 连接层拒绝并断开另一组的 swarm 公钥，DHT 仍可达）与 `partition+kill`（分区期间杀掉一个节点并在分区内重启）。分区恢复前先做隔离检查：本轮在一组确认的消息不得出现在另一组节点上，出现即判不达标。反向对照：同一随机种子下不执行拦截，第 2 轮出现 12 次泄漏；执行拦截时为 0。

| 运行 | 提交      | 轮次 | 消息 | 分区轮次（隔离检查 / 泄漏） | kill -9（写入中） | C1–C4 违例 | 收敛 P50 / P95 | 结论 |
| ---- | --------- | ---- | ---- | --------------------------- | ----------------- | ---------- | -------------- | ---- |
| 3    | `0246539` | 120  | 352  | 32（32 / 0）                | 43（22）          | 0          | 816 ms / 8.9 s | 达标 |

按故障类型的收敛时间（P50 / P95）：partition 2.2 s / 8.1 s（24 轮），partition+kill 2.9 s / 5.9 s（8 轮），kill 0.7 s / 11.6 s（41 轮），kill2 0.6 s / 9.0 s（10 轮），restart 0.6 s / 4.3 s（14 轮），none 0.5 s / 1.4 s（23 轮）。最长一轮 12.9 s。原始日志：`docs/evidence/2026-12-02-chat-chaos-net-partition-20261203.jsonl.gz`；运行耗时约 7.9 分钟。

口径说明：脚本在本轮第 `faultAt`（0–3）条消息前注入崩溃，而每轮消息数为 1–6 条，消息数不足时该轮不会真正杀进程（第 1–3 次都是如此）。所以 `kill -9` 次数按日志中的 `kill` 事件计，不按故障轮次计；分区在发消息前注入，不受影响。

**第 4 次：加入 C5（`ee4f7e1`，随机种子 20261204）。** 故障轮次同第 3 次；结束后分别以桌面节点 0 和移动核心（节点 3）为独留节点各跑一次 C5：`kill -9` 全部节点，辅助节点单独启动、发 1 条消息后再被 `kill -9`，然后只启动独留节点读取，再启动辅助节点并计时该消息到达。之后全部重启并按 C4 等待收敛，这两次收敛只做 C1–C4 检查、不计入轮次。

| 运行 | 提交      | 轮次 | 消息 | 分区轮次（隔离检查 / 泄漏） | kill -9 | C1–C4 违例 | 收敛 P50 / P95 | 结论 |
| ---- | --------- | ---- | ---- | --------------------------- | ------- | ---------- | -------------- | ---- |
| 4    | `ee4f7e1` | 120  | 385  | 29（29 / 0）                | 51      | 0          | 550 ms / 8.8 s | 达标 |

| C5 独留节点 | 隔离前可读 | 独自可读 | 隔离前的全部可读 | 离线期间新消息独自可见 | 辅助节点回来后到达 | 之后全体收敛 |
| ----------- | ---------- | -------- | ---------------- | ---------------------- | ------------------ | ------------ |
| 桌面 0      | 404        | 404      | 是               | 否                     | 567 ms             | 4.4 s        |
| 移动核心 3  | 405        | 405      | 是               | 否                     | 3.2 s              | 7.7 s        |

C5 边界（本地 testnet、`kill -9` 后重启）：其他成员全部离线时，节点能读到自己此前已同步的全部历史；其他成员离线期间产生的消息在对方重新上线前不可见，上线后数秒内到达。原始日志：`docs/evidence/2026-12-03-chat-chaos-net-c5-20261204.jsonl.gz`，`node scripts/chat-chaos.js --summarize <解压后的日志>` 重算得到同样结果（`c5Runs`）；运行约 7.7 分钟。

未覆盖：跨机器真实网络（分区是在本机进程内拦截连接，不是真实链路故障，也未覆盖 NAT 与丢包）、移动端被系统清理（C5 中移动核心是被 `kill -9` 的 Node 进程，不是被系统回收的真机 App）。

## 2026-12-02：F2 坏对端补充（本地，内存复制）

`server/tests/integration/engine.test.js` 新增两项，桌面引擎经内存复制（非真实网络）：

- 截断：对端 `/<cid>` 只有真实文件的前 1/3 字节，下载以 `IntegrityError` 拒收，不记 holding，不残留 `.download-tmp-*`。
- 谎报大小：对端声明 2 MiB，下载者 `maxFileSizeBytes` 为 64 KiB，在传输任何内容前以 `FileSizeError` 拒绝（下载进度始终为 0），不记 holding，不残留临时目录。单个坏对端单次尝试的代价因此受 `maxFileSizeBytes` 约束。

未覆盖：极慢对端（内存复制无法限速）、真实网络下的代价测量。一致性工具的 `file-bad-peer` 在真实本地 DHT 上覆盖了“同长度错误字节 + 诚实种子仍可下载”。

## 2026-12-02：净室规范探测与一致性工具（本地）

**净室探测**（[独立实现设计](independent-implementation-design.md) §4）：一个只读 `docs/`、不读 `server/`、`app/`、`src/`、`scripts/`、`electron/` 源码与测试的代理，用 Node.js 和公开上游库按规范写出最小节点，与以黑盒方式运行的参考节点（0.8.4，本地 DHT 引导）互通。观测到：v2 向量 170 项全部一致；双向签名文本（含角色互换）；参考节点拒收篡改正文、错频道签名和 `v: 3` 条目；未通过持有证明的连接收不到 hello；双向文件下载并重算 CID；发布者退出后经参考节点接力；坏字节不进入 holdings。没有阻断互通的缺口，记录 17 处拖慢实现或误导的缺口，已在规范中补写（见设计稿 §7）。

限制：探测代理不是外部第三方，也复用了本仓库 `node_modules` 中打过补丁的上游库，**不算**第三方独立实现验收；原版 npm 依赖下的互通未测（≥ 2 GiB 文件的 CID 已知会不同，见 [连接](protocol/v2/connection.md) §1.1）。未覆盖在线状态、语音、账号同步、断网重启和量化门槛。

**一致性工具**（[使用说明](conformance.md)）：`npm run test:conformance` 以桌面引擎、移动核心分别作为被测节点，4 个用例全部通过；故意不发消息、不做种、给错 CID 的被测节点，对应用例全部判为失败。命令行入口 `npm run conformance -- --local-bootstrap --subject desktop` 实际运行生成报告。

**净室节点跑工具**：同一个净室代理只凭 [使用说明](conformance.md)，用脚本驱动工具测它自己的节点（工具提交 `45b7193`，当时只有 4 个用例），`report.json` 中 `chat-receive`（操作者确认）、`chat-send`、`file-download-relay`、`file-seed` 全部为 pass，工具退出码 0；它的节点日志显示中继下载确由新参考节点从它取得。它提出的说明与报告改进（做种时长、超时、提示换行、参考版本、可复核证据）已在随后的版本中补上。随后以全部 7 个用例重跑（工具提交 `adc22e6`）：`chat-auth`、`chat-send`、`file-download-relay`、`file-seed` 自动判定 pass，`chat-reject`、`chat-receive`、`file-bad-peer` 操作者确认 pass；`chat-auth` 事件 `connections 1, challenged 1, hellos 0`，`file-bad-peer` 坏来源收到 8 次有效 want 并应答。为通过，净室节点按规范补了两处：writer core 中非 message/profile 条目一律忽略（[签名](protocol/v2/signatures.md) §4.4），下载截止时间到期以完整性错误或无来源结束（[文件传输](protocol/v2/file-transfer.md) §6）。它指出的 `file-bad-peer` 判定说明与证据缺口已在其后修正。

**工具发现的缺陷**：手机核心先运行、桌面节点刚建群时手机加入，双方 90 秒内没有连接（Hyperswarm 默认十分钟才重新查找）。已修复为加入后 5/15/30/60 秒在无连接时重新查找，约 5 秒连上；回归 `scripts/cross-core.test.js` 在修复前稳定失败、修复后通过。两个桌面节点同时加入的场景在修复前也能连上，不能作为该缺陷的回归。

## 2026-12-07：netns F5 全套重跑（带连接路径记录）

`pre` `3f68a78`，NAS（Debian 12，4 核）上 `RUNS=300 scripts/netns-campaign.sh <out> 20261207 3f68a78`，拓扑与 2026-11-16 相同（`scripts/netns-topology.sh`，10 节点 DHT），本次起每轮记录下载完成时下载者各连接的实际路径。

| 条件                                     | 成功                           | 发现 P50 / P95  | 完成时连接路径                  | 达标               |
| ---------------------------------------- | ------------------------------ | --------------- | ------------------------------- | ------------------ |
| lan（同网桥）                            | 300/300                        | 83 / 96 ms      | holepunch 523、open 9、direct 1 | 是                 |
| cone（双方锥形 NAT）                     | 300/300                        | 85 / 98 ms      | holepunch 535、direct 3         | 是                 |
| cone + 丢包 2%、延迟 40±20ms             | 300/300                        | 923 / 1990 ms   | holepunch 495、direct 23        | 是                 |
| mixed（下载者对称 NAT），无中继          | 286/300（95.3%）               | 4168 / 19257 ms | holepunch 284、direct 1         | **否**（门槛 99%） |
| mixed + 中继                             | 300/300                        | 136 / 159 ms    | relay 522、holepunch 13         | 是                 |
| symmetric（双方对称 NAT），无中继，30 次 | 0/30（全部在种子下载阶段失败） | —               | —                               | 对照：无中继不可用 |
| symmetric + 中继                         | 300/300                        | 98 / 108 ms     | relay 535                       | 是（中继门槛）     |

- 与 2026-11-16 一致：mixed 无中继 287/300 → 本次 286/300，失败都是“未连接到任何对端”；配置中继后各条件达标。
- 更正：此前“lan 直连”是按拓扑推断的。实测 lan 拓扑里的连接绝大多数记为 `holepunch`：节点在同一网桥上但不在同一个 NAT 后，hyperdht 的 `lan` 路径只用于双方公网地址相同的情形。
- 日志：`docs/evidence/2026-12-07-netns-{lan,cone,cone-netem,mixed,mixed-relay,symmetric,symmetric-relay}.jsonl.gz`，`node scripts/relay-churn.js --summarize <解压后的文件>` 重算。
- 未覆盖：蜂窝与网络切换、真机、iOS。

## 2026-12-07：真实网络下频道发现的三个缺陷（已修复）

由跨机器 C5 发现（新消息在节点重连后 30–60 s 才出现，甚至 60 s 内不出现），用 Hyperswarm 埋点（发现、连接尝试、打开、错误、每次 topic 查询的起止）逐层定位。三者在本机 `hyperdht/testnet` 上都不出现：那里查询只要几十毫秒，连死端口立即失败。

1. **只有聊天连接时收不到历史。** 消息块只经复制 topic 上的连接（`store.replicate`）传输，聊天连接只带问候与实时帧；频道加入后的计划重查却在出现聊天连接后对两个 topic 一起停止。复制 topic 的首次查询漏掉对方时，历史要等 Hyperswarm 十分钟一次的重查。修复：两个 topic 分别判断停止条件；经问候打开远端 core 且还没有复制对端时立即重查复制 topic。回归：`server/tests/integration/channelDataDiscovery.test.js`（桌面）、`scripts/cross-core.test.js`（移动核心）让复制 topic 的首次查询落空，修复前 25 s 内收不到消息，修复后约 5.5 s。
2. **第一次计划重查被吞。** Hyperswarm 在查询进行中调用 `refresh()` 只返回那次查询；公共 DHT 上一次公告查询 5.4–6.8 s，长于第一次重查的 5 s，于是第一次真正的重查落在 15 s。修复：`server/src/core/topicRefresh.js` 的 `freshLookup` 先等进行中的查询再发起新查询（单元测试 `topicRefresh.test.js`）。
3. **下线成员的公告占满连接名额。** Hyperswarm 默认只有 3 个并行连接尝试，连一个家庭 NAT 后已下线的对端约 17 s 才报 `PEER_CONNECTION_FAILED`。修复：桌面与移动的数据、聊天 swarm `maxParallel` 设为 16。

真实网络对照（本机两个桌面引擎经家庭局域网，上游公共 DHT，每次新的公开频道，先启动 A，约 0.6 s 后启动 B，测 B 首次出现聊天连接的时间，新旧代码交替）：旧代码 6.6 / 16.3 / 7.1 / 17.3 / 16.8 s（P50 16.3 s），修复后 7.6 / 7.6 / 6.6 / 7.6 / 10.1 s（P50 7.6 s）；同一 kill -9 后立即重启的重连两者都约 5–6 s。`maxParallel` 单独对照（同一被大量死节点公告污染的频道，各 4 次）：默认 3 时 22.9 / 75.2 / 24.0 / 78.9 s，16 时 23.4 / 23.3 / 24.3 / 23.9 s，消除了 75 s 以上的长尾。跨机器 C5（旧代码 vs 只含修复 1 的代码，交替各 4 次，期间频道已被当晚大量 kill 污染）：60 s 内未见消息 7/8 对 3/8。

- 回归：根 `npm test` 805 项中 804 通过，1 项 `accountSync.test.js` 等待超时；该文件新旧代码各单独重复 5 次全部通过，判为负载下的偶发。`npm --prefix app test` 173 + 132、`test:cross-core` 7、`test:protocol` 13、`test:conformance` 4 项通过。
- 修复后跨机器 120 轮（`2b4d8c2`，同一随机种子 20261207、同样的故障序列，新频道 `chaos-net-0712`，`--channel` 为本次新增选项）：C1–C4 零违例，收敛 P50 832 ms、**P95 5665 ms**（修复前 1759 / 17060 ms）；C5 重连后看到离线期间消息：桌面 520 ms、移动 1366 ms（修复前 32.5 s、55.9 s）；总时长 418 s（修复前 1043 s）。修复前那轮用固定频道，当时只受冒烟测试轻微污染，两轮频道不同，严格对照以上面的交替实验为准。日志 `docs/evidence/2026-12-07-chat-chaos-cross-host-after-fix.jsonl.gz`。
- 未覆盖：同一频道积累上百条死节点公告时，16 个名额仍不够（埋点中 40 s 内 158 次尝试未连上活对端），这种密度是测试反复 kill 造成的，现实群体的上限未测；移动真机。
- 工具：`scripts/chat-chaos-net.js` 新增 `--log-dir`（本机节点引擎日志带时间戳）与 `c5-helper-start` 事件。

## 2026-12-07：跨机器聊天混沌（C1–C5，真实网络、自建引导）

`scripts/chat-chaos-net.js` 新增 `--placement`、`--bootstrap`：4 个聊天节点分布在三台机器上，本机桌面节点、公网服务器桌面节点、家庭局域网 NAS 桌面节点、本机移动核心（远端未装 `app/node_modules`，移动核心留在本机），只用自建引导（`scripts/dht-bootstrap.js`）。远端节点的 kill -9 由节点进程自己发 `SIGKILL`（杀掉本地 ssh 客户端不会杀死远端进程），重启前等旧进程退出。工具代码 `7b80658` 之上的未提交改动，节点代码为 `pre` `3f68a78`；同一时段 NAS 在跑 netns 测试，负载较高。

- 120 轮（随机种子 20261207）：kill 43、kill2 13、partition 21、partition+kill 12、restart 12、none 19；服务器节点被 kill 8 次，NAS 节点 13 次。357 条消息，**C1–C4 零违例**，收敛无超时，P50 1759 ms、**P95 17060 ms**（门槛 30 s）。
- C5：单独重启的节点能读到隔离前的全部消息（桌面 364/364、移动 365/365），读不到离线期间别人新发的消息；对端回来后，桌面 32.5 s、移动 55.9 s 才看到那条消息（本机 testnet 上为 0.3 s）。真实 DHT 上重新发现对端明显更慢，移动端接近界面的 60 s 提示时限，原因未单独排查。
- 日志：`docs/evidence/2026-12-07-chat-chaos-cross-host.jsonl.gz`（只记 local / remote，不含主机名），`node scripts/chat-chaos.js --summarize <解压后的文件>` 重算。
- 未覆盖：移动核心在远端或真机、两个 NAT 后节点跨运营商打洞、蜂窝、经中继。

## 2026-12-07：真实网络 F5 接力与自建引导节点

`pre` `3f68a78`。三台机器：本机 Windows 11（家庭宽带 NAT 后）、家庭局域网 NAS（Debian 12，与本机同一局域网）、公有云轻量服务器（Ubuntu 24.04，公网 IPv4）。每轮发布者发布新的 256 KiB 随机文件，接力种子下载并重算 CID 后做种，发布者退出，再由全新空目录节点下载并比对 SHA-256；每个节点每轮都是空数据目录。工具 `scripts/real-network-relay.js`（新增，经 SSH 驱动 `relay-worker.js`），汇总 `node scripts/relay-churn.js --summarize <log>`。

| 组  | 发布者 → 接力种子 → 新节点 | 引导 | 成功  | 发现 P50 / P95 | 完成 P50 / P95 | 新节点完成时的连接路径 |
| --- | -------------------------- | ---- | ----- | -------------- | -------------- | ---------------------- |
| A   | 本机 → 服务器 → NAS        | 自建 | 30/30 | 633 / 708 ms   | 1074 / 1174 ms | open 28、holepunch 2   |
| B   | 服务器 → NAS → 本机        | 自建 | 30/30 | 485 / 741 ms   | 1054 / 2013 ms | lan 30                 |
| C   | 本机 → 服务器 → NAS        | 上游 | 30/30 | 5325 / 6626 ms | 5761 / 7030 ms | open 30                |

- 自建引导：服务器运行 `scripts/dht-bootstrap.js`（引导节点 UDP 49800，另 8 个常驻 DHT 节点 49790–49797），所有节点 `bootstrap` 只填它，不连上游。**只运行一个 `DHT.bootstrapper` 时 2/2 失败**（接力种子 60 秒内“未连接到任何对端”，客户端路由表 0 个节点）；加入 8 个公网 DHT 节点后成功。README 的引导节点说明已按此修正。
- 云主机的防火墙（安全组）默认不放行入站 UDP：放行前服务器抓包收不到任何发往引导端口的包，在控制台放行 UDP 49737–49800 后可用。自建引导与中继都需要放行。
- 日志：`docs/evidence/2026-12-07-real-network-{A,B,C}.jsonl`（主机名与 IP 已替换为角色名）。
- 未覆盖：两端都在不同运营商 NAT 后的跨网打洞（本机与 NAS 同一局域网，另一端是公网主机）、蜂窝、经中继、聊天同步、由第三方而非维护者运行引导、阻断上游引导与官方服务的隔离演练。

## 2026-12-07：共享 protocolV2 原语（5.2 第一个模块，本地）

`app/backend/protocol-v2.mjs` 删除，移动核心改用 `server/src/core/protocolV2.js`。两份原本只差 `Buffer`（桌面）与 `b4a`（移动）；共享版改用 `TextEncoder`，不导入任何包，也不依赖 `Buffer` 全局变量。`label()` 返回 `Uint8Array`（原为 Buffer），只有桌面测试用到 Buffer 方法，已改；协议字节不变。

- 两端向量：桌面 `server/tests/unit/protocolV2.test.js` 14 项、移动 `app/backend/protocol-v2.test.mjs` 等 31 项通过。另用 Node 模块解析钩子把共享文件的 `node:crypto` 换成手机打包使用的 `app/backend/node-crypto-shim.mjs`（与 `bare-pack-imports.cjs` 映射相同），移动端 v2 向量 15 项仍通过。
- 回归：`npm --prefix app test` 173 + 132 项、`test:cross-core` 6 项、`test:protocol` 13 项通过；`bundle:android`、`bundle:ios` 成功。根 `npm test` 共运行 4 次：3 次 802/802 通过，1 次 801/802，失败那次的输出未保存，未能确定是哪一项；本轮新增的两个依赖时序的停滞与容量测试单独重复 10 次全部通过。
- 未覆盖：Bare 运行时与真机上执行（打包成功，未在设备上运行）。

## 2026-12-07：安卓构建只装 app 依赖时的共享代码（本地模拟）

CI 的“Android Tests”与发版的 `build-android` 只执行 `npm ci --prefix app`，不装根依赖。2026-12-02 起移动核心经 `server/src/core/connectionPath.js` 导入了 `b4a`，它从仓库根目录解析，不会找 `app/node_modules`；`app/src/backup/backupCrypto.test.ts` 直接导入网页端 `mostWallet.js`（依赖 `ethers`）。两者都只在本机有根依赖时能过。

- 模拟：临时 worktree 中只提供 `app/node_modules`、根目录无 `node_modules`。修复前 `npm test --prefix app` 有 3 个测试文件失败（2 个因 `b4a`，1 个因 `ethers`），`bundle:android` 以 `Cannot find module 'b4a'` 失败，即下次打 tag 时安卓构建会失败；修复后 173 + 132 项通过，打包成功。
- 修复：`connectionPath.js` 不再导入任何包（十六进制前缀用内置代码，输出不变）；`backupCrypto.test.ts` 改为固定向量（网页端生成的密文），反方向向量放到 `server/tests/unit/mostWallet.test.js`，两端互读仍有覆盖。
- 新增 `app/scripts/shared-imports.test.mjs`：从 `app/backend` 出发追踪相对导入，`app/` 之外被用到的文件只能导入 `node:` 内置模块与相对路径；修复前失败、修复后通过。
- 本机 `npm ci --prefix app` 因 npm 配置禁止锁文件中的远程 tarball 地址（`EALLOWREMOTE`）未能全新安装，模拟改用链接现有的 `app/node_modules`；GitHub Actions 上的实际运行未验证。

## 2026-12-07：F2 极慢与中途沉默的种子（本地）

[去中心化计划](decentralization-plan.md) 4.3。修复前，下载循环只在来源送出错误字节（CID 不符）时换来源；来源停滞（10 秒无新数据）时整个下载直接失败，即使已连上正常种子。桌面引擎另有一处既有缺陷：换来源时覆盖了上一来源的容量预留而未释放，每跳过一个坏种子，节点可用容量就少一个文件大小，直到重启。

- 修复：桌面与移动核心都把停滞的来源与 CID 不符的来源同样跳过，在原有发现期限内改用其他种子；移动端保留已收字节作续传缓存，最终仍重算 CID（不一致时从 0 重下）。桌面换来源前先释放上一来源的预留。测试用的离线 swarm 桩补上 `refresh`。
- `server/tests/integration/engine.test.js` 新增 2 项（内存复制）：种子在握手与元数据后限速到 512 B/s、`streamReadTimeout` 1.5 秒，下载者已从它读取后再接入正常种子，修复前以“Download stalled”失败，修复后完成并校验；下载者容量设为 1.5 倍文件大小，先遇到错误字节的种子，修复前第二个来源因容量不足（`StorageCapacityError`）失败，修复后完成。
- `scripts/cross-core.test.js` 新增 1 项（本地 DHT testnet）：桌面种子在移动核心开始接收 64 MiB 文件后退出，另一个桌面种子随后上线；修复前移动核心以“Download stalled”失败，修复后续传完成、CID 校验通过并做种。
- 回归：根 `npm test` 801 项、`test:protocol` 13 项、`test:cross-core` 6 项、`npm --prefix app test` 173 + 131 项通过。
- 未覆盖：真实网络下的代价（单个慢种子最多耗掉剩余的发现期限与停滞超时）；仍以 10 秒无数据为准，持续以略快于此的速度发送的种子不会被跳过（不设最低速率，属于多源与限速策略，未定）。

## 2026-12-07：移动核心崩溃一致性（F3，本地 DHT testnet）

[去中心化计划](decentralization-plan.md) 4.3：`npm run test:crash:mobile`（`scripts/mobile-crash-consistency.test.js`）对齐桌面 `test:crash`。子进程中的移动核心（`app/backend/mobile-core.mjs`，Node 宿主）执行发布或下载，在第 k 个持久化点 `SIGKILL`；持久化点为数据目录内的 rename、Hyperdrive 条目写入前后，以及 `transfers.json` 中传输状态变化（同一状态的进度写入取决于时序，合并为一个点）。父进程在同一目录重启核心，由全新桌面引擎经本地 DHT 下载每个声称可用的 CID 并重算校验；再重复该操作，要求恢复做种且可被下载。每轮内容不同，避免被杀进程留下的失效公告干扰发现。Windows 11 x64，Node v26.13.0。

- 发布 6 点、下载 11 点。不变量：声称做种或本机可用的 CID 都能被新节点下载并校验；重启后没有仍为“进行中”的传输；下载目录中除未持有 CID 的 `<cid>.part` 续传缓存外，不留无记录的文件。
- 修复前：17 点均满足前两条；下载在保存为正式文件后、写入持有记录前崩溃（3 点）时，`downloads/` 留下无任何记录指向的完整文件，重试同一链接会另存为新文件名，每次泄漏一个文件大小。
- 修复：内置节点启动时删除 `downloads/` 中无持有记录指向的文件，以及已持有 CID 的 `.part`（`holding-records.mjs` `getStrayDownloadPaths`）。修复后 17/17 通过，崩溃后只剩未持有 CID 的续传缓存。原始输出：`docs/evidence/2026-12-07-mobile-crash-before-fix.tap`（修复前，残留见各点诊断）、`docs/evidence/2026-12-07-mobile-crash-after-fix.tap`。
- `npm --prefix app test` 173 + 131 项通过（新增 `holding-records.test.mjs` 2 项）。
- 未覆盖：Bare 运行时与真机（系统回收 App 不等于 `SIGKILL`，未落盘的写入也未模拟）；从本机文件路径发布（只测了内存内容发布）；导出（`exportHolding`）的崩溃点；从未重试的下载留下的 `.part` 会一直保留，属于续传设计，未设上限。

## 2026-12-07：移动端内置节点的中继配置（本地）

[去中心化计划](decentralization-plan.md) 3.4：App「节点 → 诊断」新增“盲中继（高级）”，填写 64 位十六进制公钥（规则同桌面 `normalizeRelayPublicKey`），保存到本机状态文件，内置节点下次启动时作为 `relayThrough` 传给数据、聊天与 Ping 的 swarm；默认空，不内置任何中继。新增产品功能开关 `relay`：MostBox 开、墨盒关（大陆商店版待 3.7 合规评估，墨盒候选包行为不变）。

- `npm --prefix app test` 173 + 129 项通过（新增 `relay.test.ts` 2 项、`productProfile` 断言、`store-platform-boundary` 1 项）；`npm --prefix app run typecheck`、相关文件 lint、`bundle:android` 通过。移动核心把 `relayThrough` 传给全部 swarm 已由既有测试覆盖。
- 未覆盖：真机上的设置界面、Bare 后端把公钥转为 `relayThrough`（`backend.mjs` 依赖 BareKit，未在设备上运行）、移动端经中继的实际连接。

## 2026-12-06：移动端 importer 统一到 17.1.1（本地）

[去中心化计划](decentralization-plan.md) 5.3：移动端 `ipfs-unixfs-importer` 停在 17.0.1，是因为 2026-10-10 的依赖升级（`a74dd78`）只改了根包，没有技术原因。现 `app/` 固定 `ipfs-unixfs-importer@17.1.1`、`ipfs-unixfs@13.1.2`，与根包一致；uint64 补丁在 `app` 安装后仍生效（`protons-runtime` 8.0.2）。

- 13 个 F4 样本（0 B 至 10 GiB，含块、层与 2/4 GiB 边界）：桌面引擎与升级后的移动核心（Node 宿主，解析到 `app/node_modules` 的 17.1.1）给出的 CID 与 2026-11-16 记录的 kubo 0.43.1 结果逐一相同。本机没有 kubo，未重新运行 kubo；对照值取自上文 F4 表格。日志：`docs/evidence/2026-12-06-cid-importer-17.1.1.jsonl`（样本生成与 `scripts/cid-oracle.js` 相同，比对脚本未入库）；有 kubo 时用 `KUBO_BIN=<ipfs> npm run test:cid-oracle` 三方重放。
- `npm --prefix app test` 171 + 128 项、`npm run test:cross-core` 5 项、`npm run test:protocol` 13 项通过；`npm --prefix app run bundle:android` 成功。
- 未覆盖：Bare 运行时与真机上的 CID 计算（打包成功，但未在设备上运行）；iOS 打包。

## 2026-12-06：语音打洞失败提示（本地检查）

[去中心化计划](decentralization-plan.md) 3.5：WebRTC `connectionState` 为 `failed` 的成员卡片此前仍显示“连接中”，现显示“无法直连”，面板顶部提示双方网络都不支持打洞时语音无法接通、语音没有中继兜底，可换网络后重新加入。STUN 已可经 `VITE_STUN_URLS` 配置（此前完成）。

- `npm run typecheck`、`npm run typecheck:strict-router`、相关文件 lint、`npm run test:frontend`（112 项）通过。
- 未覆盖：浏览器中实际制造 ICE 失败并查看界面（需要两个参与者处于不能打洞的网络）；`failed` 也可能由打洞以外的 ICE 失败引起，提示按打洞失败描述。

## 2026-12-06：盲中继会话与流量上限（本地测试）

[去中心化计划](decentralization-plan.md) 3.2：`scripts/blind-relay.js` 增加并发会话（默认 256）、单个对端公钥会话（默认 16）和每会话转发字节（默认 10 GiB，与默认 `maxFileSizeBytes` 相同）上限，超出的新会话在到达时断开，超出流量的会话由中继关闭；统计行新增 `rejectedTotal`、`rejectedPerPeer`、`closedBytes`。

- 最小实验：本机 `hyperdht/testnet` 上强制经中继（关闭打洞与局域网直连，连接路径记录为 `relay`）互发 4 MiB，中继两侧原始流的 `bytesReceived` 各约 4.2 MiB，`bytesTransmitted` 为 0（原生转发只在接收侧计数），因此每会话流量按其各配对两条流的接收字节之和计算。
- `npm run test:relay` 3 项通过：经中继回显 64 KiB 时未超 256 KiB 上限不关闭，再发 512 KiB 后中继关闭两侧会话；单对端第 3 个会话、总数第 4 个会话被拒，释放 1 个后新会话可接入。
- 未覆盖：netns 对称 NAT 下带上限重跑 F5 中继条件、真实网络、长时间运行的内存与 CPU。中继关闭会话后，对端要等经中继的流超时才断开并重连（本机约 20 秒）。对端公钥可随意生成，单对端上限只约束异常客户端，不防攻击。

## 2026-12-02：引导节点配置（本地测试，未提交）

范围：工作区改动，未提交、未构建候选包、未真机。只证明以下本地测试通过。同日的备份 v2 测试随功能移除，见上文“账号备份（功能已移除）”。

- 引导节点（[依赖清单](founder-dependencies.md) R1、R2）：`node.bootstrap` 配置与移动核心 `bootstrap` 参数；`server/tests/integration/swarmBootstrap.test.js` 在修复前失败、修复后通过。
- 引导节点进程级检查（Windows 本机，临时数据目录）：用 `POST /api/node/config` 把节点的 `bootstrap` 设为本机单独运行的 `hyperdht` 引导节点 `127.0.0.1:49800`（无效条目被丢弃），重启节点进程；另一个只配置同一引导节点的引擎发布 50 B 文件，节点进程经签名的 `POST /api/download` 在 0 秒内发现种子，下载后记为 holding（`source: downloaded`、`joined: true`、`seedStatus: active`）。未抓包，不能证明进程没有访问上游引导节点；49737 是 HyperDHT 默认端口，与节点自身端口冲突，自建引导须换端口。
- 未覆盖：Web 管理台的浏览器操作（本次 browser-skill 扩展未连接）、跨机器与真实网络、第三方独立部署引导节点。

## 2026-12-04：墨盒 Android 送审候选包（移除通知依赖、展示备案号）

- 选择 `MOST_PRODUCT=inkbox`、`EXPO_PUBLIC_MOST_PRODUCT=inkbox`、`MOST_ANDROID_VERSION_CODE=805`，Windows、Node.js 22、JDK 17 执行 app 的 `npm run build:release`，复用既有永久 App Signing Key。同日为修品牌文案与 `{name}` 参数共构建三次，只有第三次产物作为送审候选。
- 产物 `app/dist/inkbox-android-0.8.4-805-release.apk`，67,984,142 bytes，SHA-256 `1602d61e007161c62bd009c081d7dfdbb919e6f43d2e1f74afcb54855ce8af6a`；包名 `most.people`，显示名「墨盒」，版本 `0.8.4 / 805`，仅 arm64-v8a。apksigner 验证通过，签名证书 SHA-256 与 804 候选、Google Play 永久密钥一致（`476989ca…306233`）。前两次构建仅作内部迭代，未对外分发。
- `inkbox` 构建通过 `app/scripts/autolinking-exclude.mjs` 在构建期间向 `package.json` 写入 `expo.autolinking.exclude: ["expo-notifications"]`，构建结束还原原文件；原生模块与 Firebase 传递依赖不再进入 Gradle 依赖图。JS 侧通知调用改为 `src/notifications/expoNotifications.ts` 运行时解析，模块缺席时退化为空实现。
- `aapt dump badging` 权限由 21 项降为 4 项：`INTERNET`、`ACCESS_NETWORK_STATE`、`WAKE_LOCK`、`most.people.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`；厂商角标权限、安装来源权限与 `POST_NOTIFICATIONS` 均不再声明。清单不再含 Firebase、DataTransport 与 `expo.modules.notifications` 组件。
- `apkanalyzer dex packages --defined-only`：805 共 266,937 行，`com.google.firebase` 0 行、`com.google.android.datatransport` 0 行、`expo.modules.notifications` 0 行；804 对照为 299,909 行、4,354 / 2,283 行。`installreferrer` 库仍有 94 行 Java 类，但权限已移除且应用无调用。
- 关于页新增 APP 备案号展示，来自 `product-profiles.json` 的 `inkbox.appFilingNumber`，`most` 不显示；点击跳转 `https://beian.miit.gov.cn/`。同时把写死的 “MostBox” 文案改为按产品档案取显示名：「我」页为「墨盒 用户」「关于 墨盒」，无远程节点时显示「本地身份 · 点击查看详情」。类型检查通过，移动端测试 171 + 128 项通过。
- 最终候选包（第三次构建，SHA-256 `1602d61e…ce8af6a`，67,984,142 bytes）已覆盖安装到 M2007J3SC / Android 12（API 31），`firstInstallTime` 仍为 `2026-11-26 14:02:10`（数据保留），冷启动 `most.people/.MainActivity` 正常。文件库保留 804 时期做种文件 `mostbox-android-p2p-036d8179.txt`（144 B），详情页 CID `bafkreihyrvykisjxmtjnx2cyue33mstohpxxwoanesdy76k2uoztoz4cqq`、Topic `9409b0ad…780b0bf`，显示「Topic 已加入 / 0 个节点」。
- 界面核对：「我」页为「墨盒 用户」「本地身份 · 点击查看详情」「关于 墨盒」；关于页显示「墨盒 / 版本 0.8.4 / 点对点文件分享 / APP 备案号 粤ICP备2020105439号-5A」，占位符 `{name}` 不再出现。按 1080×1920 采集 4 张商店截图（文件列表、文件详情、我、关于），存于私有仓库 `store-assets/xiaomi/assets-805/`。
- 未在真机重跑 `most://` 深链下载与跨节点接力：本轮只验证安装、冷启动、既有做种数据、界面文案与截图。商店验收、大陆合规均未通过，也未提交审核。

## 2026-11-26：墨盒 Android 永久签名候选包与前台接力

- 代码提交 `c3ea090e79cb36fd73a30fb39f48fdbfe7115bd1`，构建时生产代码工作区干净；Windows、Node.js 26.10.0、JDK 17，选择 `MOST_PRODUCT=inkbox` 与 `EXPO_PUBLIC_MOST_PRODUCT=inkbox`，执行 app 的 `npm run build:store`。复用既有永久 App Signing Key，不使用调试或 Play Upload Key，不改变协议或业务代码。
- 产物 `app/dist/inkbox-android-0.8.4-804-release.apk`，71,444,814 bytes，SHA-256 `d704d6e24185572bd386d3e93224b2c21640e17f55acdb4dda6e9518e302d2c0`；由构建默认输出复制归档，字节相同。包名 `most.people`，显示名「墨盒」，版本 `0.8.4 / 804`，仅 arm64-v8a，最低 API 29、目标 API 36。apksigner 验证通过，唯一签名证书 SHA-256 为 `476989ca590dc9b87f80d0ed19effb649376d6aa5180bb45f3ac79e5f2306233`；不可调试，备份关闭。
- 最终 APK 清单不含相机、录音、通知、前台服务、旧存储与悬浮窗权限；仍有 AndroidX 动态接收器、安装来源及厂商角标依赖权限，共 21 个 uses-permission，不宣称只含网络三项权限。产品配置、平台边界、原生同步与签名相关 28 项检查通过。
- M2007J3SC / Android 12（API 31）安装及冷启动通过；隐私确认后进入文件界面，底栏为文件、发现、我。`most://` 深链先显示确认页，确认后下载 144 B 样本，CID `bafkreihyrvykisjxmtjnx2cyue33mstohpxxwoanesdy76k2uoztoz4cqq`，界面显示前台做种。原桌面发布者退出后，空数据目录验证节点完成下载并独立于手机重新计算 UnixFS CID，一致，耗时 7.2s（从 pull 开始计时）；手机强制停止并重新启动后，另一空目录节点再次下载并校验一致，耗时 7,792ms。另从两个验证节点重新读出已存内容，与原样本逐字节比较，并只用标准库 SHA-256、手工 CID v1 raw-leaf 头与 base32 编码重算，CID 均一致；该独立预言机仅覆盖本次 144 B 单 raw-leaf 样本。
- 本轮是同一小文件的两次前台功能烟测。手机使用 Wi-Fi，NAT 类型、具体直连/打洞路径未独立采集；未验证跨网、蜂窝、系统清理、空间不足、大文件、最低系统或 16 KB 页设备，不代表 MVP 量化可靠性门槛通过。未完成最终联网清单与数据流实测复核，也不代表大陆合规、备案或商店审核通过。
- Bare Kit `2.3.0` 按 API 29 重编译。首次构建临时隔离 npm 用户脚本策略、备份两项失效 Gradle transform 缓存，并使用经授权的本地代理；BoringSSL 源码使用同一固定提交 `617634bc015344093f5ea0b0a5b653c924cfa20d` 的本机精简缓存，跳过不参与构建的测试数据，未修改源码。工具链缓存与代理配置不提交仓库。
- 生产包、SHA-256 文件及接力运行目录位于本机忽略目录 `app/dist/`、`.tmp/inkbox-filing-20261126/`。构建日志、签名/公钥/权限提取、手机截图和接力原始日志保存在关联私有仓库，入口为 `../most.people/docs/app-filing.md`；公开仓库不保存公司或办理材料。根目录 `node scripts/android-real-p2p-seed.mjs --handoff-check` 可重跑前台接力，手机操作仍需单独执行，不宣称全流程已一条命令自动重放。

## 2026-11-24：iPhone 本机聊天与小文件接力（开发签名 Release 包）

- 候选代码 `904447f4388097f1d10aaf3b8110968f6ac2056c`，版本 `0.8.4 / 804`、Bundle ID `most.box`。在 Intel Mac / macOS 26.4.1、Xcode 26.5（17F42）、Node.js 24.14.1 本地构建 Release，以 Apple Development 签名安装到 iPhone 16；CoreDevice 报告系统为 `27.2.1 (24B156)`。开发描述文件有效至 2026-11-30，非 App Store / TestFlight 分发包。归档 `MostBox-0.8.4-804-development.app.zip` 为 24,654,703 bytes，SHA-256 `8b6b2d5ec6c10e4c871cdcbc32be26dc73521353f55fb0e80ae2dbe5648ce5f0`；该值标识整个 `.app` 的 ZIP，不是 IPA。
- 移动端测试 159 + 127 项、类型检查、iOS Bare bundle、iOS 配置预检、原生 Release 构建和深度签名校验通过。真机完成隐私确认、本地网络授权、本地测试身份登录和频道加入；Mac 上运行移动生产核心的独立进程与 iPhone 双向交换签名文字消息，Mac 实际读到手机发出的消息。
- 文件样本 `ios-qa.txt` 为 262,144 bytes，CID `bafkreicukpfcyicrrhmav3mvmdvdtsrhhpjcgavwgjincsj4u67aaj3vzm`，SHA-256 `5453ca2c205189d80aed9560ea39ca273bd22302b63250d1493ca7be002775cb`。手机从聊天中的 `most://` 链接进入确认页，确认后下载，提示 CID 校验通过并前台做种。独立读取手机保存文件，完整字节与原样本一致；Python 使用标准库 SHA-256 与 CID v1 raw-leaf 编码独立重算，CID 一致。重启后点击附件可打开系统分享页，进入“保存到文件”选择器后取消并关闭分享页，正常返回聊天；未实际保存系统副本或验证外部阅读器。
- 退出 Mac 原发布进程后，两个不同空目录的新节点先后从手机完成下载；第二轮在手机 App 终止并重新启动之后。两轮从新节点启动至完成分别为 6.640s、6.843s，记录的远端地址均为手机局域网地址；字节数、SHA-256 和独立重算 CID 全部一致。重启后手机 holding 保留，频道与已经同步的文字、附件引用在其他测试节点全部退出时仍可读取。仅为同一 Wi-Fi 下 256 KiB 样本的两轮功能证据，不代表跨 NAT、中继、流失或真实网络量化门槛通过。
- 环境排障：原挂载调试镜像 `17F42` 下 XCTest 在启用自动化模式时超时；补齐设备符号后仍失败。挂载经 Apple TSS 验证的 `27B52` DDI 后，独立 CoreDevice HID、系统粘贴、辅助功能读取和截图可用，以上 UI 操作由该路径执行；没有把 XCTest 初始化失败记为产品测试失败或宣称 XCTest 已通过。期间曾捕获黑屏，用户确认手机界面正常，后续截图恢复，不据此认定 App 黑屏故障。
- 原始证据保存在本地忽略目录 `.codex-logs/ios-2026-11-23/`：包与 `evidence.json`、UI 截图及 `ui-automation/control-events.jsonl`、`chat-iphone-to-mac.json`、`iphone-holdings-after-restart.json`、`iphone-file-oracle.json`、`peer-events.jsonl`、`verifier-events.jsonl` 和两份 `verifier-result-*.json`。`python3 .codex-logs/ios-2026-11-23/replay-results.py` 可由保存的原始文件与事件重算上述两轮结果及包哈希；`verify.mjs` 使用空目录创建接收节点，可在原发布者退出、手机前台做种时重放传输。包含手机操作的全流程尚未实现一条命令重放。证据含本机设备信息和系统分享界面，不纳入公开仓库。
- 尚未覆盖：签名 Debug 包、TestFlight 同包、跨网与蜂窝、音频/照片附件、远程节点切换、锁屏/后台/系统清理、权限拒绝、空间不足与大文件，以及完整量化可靠性门槛。此次不修改产品代码或协议，不认定完整 iOS 验收或商店审核通过。

## 2026-11-23：移除已完成使命的旧版兼容路径（预览候选）

- 代码提交 `141bba0`（基线 `c379124` 加清理）；移除旧账号迁移 API 及两端调用、0.5.x 共享 drive 搬运和旧钱包种子解密备份的回退。当前身份登录、备份与节点自有 CID drive 保留；旧聊天归档、原成员访问限制和重启读取保留。不删除用户文件或历史数据，不改变现行 P2P 报文字节。
- Windows / Node.js 26.10.0：根类型检查、严格路由检查、lint、构建和静态输出检查通过；前端 112 项、移动端 159 + 127 项、协议 13 项、跨核心互通 3 项、发布与下载崩溃恢复 26 项通过。独立 Python 文件向量与仓库向量一致。
- 根 `npm test` 首轮 778 项中通过 774 项：3 项 OpenAPI 数量断言随接口删除由 55 修正为 54；1 项账号同步等待超时。相关 OpenAPI、HTTP API 和账号同步三个测试文件重跑 161 项全部通过，未据此宣称全量首轮零失败。旧历史原成员可读、新成员不可读及重启回归在首轮通过，入口为 `server/tests/integration/localChannelArchive.test.js`。
- 使用提供的邀请在线抽查：生产网页可进入频道，旧消息显示未签名标识，文件库可打开且一张既有图片可预览。清理后的本地网页在 `127.0.0.1:2020` 和 `127.0.0.1:3000` 连接同一节点时被远端 CORS 策略拒绝；改用 `localhost:3000` 后 HTTP capabilities 返回 200，但 WebSocket 连接失败，页面判定未连接且频道列表为空。握手失败原因尚未确认，未完成线上候选对照；未核对客户节点的全量文件、旧 drive 或服务器磁盘。该抽查不替代量化可靠性验收。

- `141bba0` 已推送到 `pre`；Cloudflare Pages 的 `most-box` 与 `app-most-box` 两个检查均成功。`most-box` 的部署预览为 `https://cc848e3e.most-ax7.pages.dev`，分支预览为 `https://pre.most-ax7.pages.dev`。`https://pre.most.box/hi/` 实测显示 Page not found，确认已移除该页。
- 使用提供的预览站邀请验收时，客户节点的 OPTIONS 预检返回 403；随后在同一浏览器直接打开该节点的 capabilities 地址，Cloudflare 显示 Sorry, you have been blocked。请求尚未到达节点 API；本轮线上登录、旧历史和文件访问验收受客户域名的上游安全规则阻挡，未通过。不在公开记录中保存邀请内容或客户账号资料。

## 2026-11-22：0.8.4 账号删除申请入口（候选包）

- 基线 `d565efa` 加工作区中的版本、链接、文案和法律页修改，版本为 0.8.4 / 804；协议与删除执行逻辑未改。账号页和节点页新增“删除账号与数据”外链，目标为支持页 `#delete-account`，仅适用于启用远程节点功能的产品配置。
- AAB：`app/dist/mostbox-android-0.8.4-release.aab`，79,183,011 bytes，SHA-256 `7a9bf359cacca753490f311370437a3410eae7753935c78d56c7952ade04a80d`。永久签名 APK：`app/dist/mostbox-android-0.8.4-store-release.apk`，74,670,161 bytes，SHA-256 `a643f8db330f5692637759d57436c511626c0c148be0ce3e6fef6cf8ffa7a820`；上传与应用签名证书分别核对匹配，构建成功。
- 已通过格式化、根 lint、移动端类型检查、i18n / 产品配置相关 5 项测试、`check:versions -- --tag v0.8.4`。本轮未修改协议，未重复协议或全量可靠性测试。
- Redmi K30S Ultra / Android 12 / arm64 / 4096-byte pages：以永久签名 APK 从 803 侧载升级到 804，原隔离测试身份、频道及一个文件保留，冷启动及两个入口可见性通过。随后以保留应用数据方式移除侧载安装，再从 Google Play 安装 804，来源 `com.android.vending`，base 与 3 个 split APK 签名均匹配永久证书；冷启动后原专用测试身份、频道、消息及文件保留，Profile 删除入口可见。此前 803 证据仍单独保留。
- 本地支持页预览及邮件草稿链接已核验，两个入口截图已留存于关联私有仓库。804 AAB 已被 Play 接受，预览无阻塞错误，已发布内部测试，轨道显示最新 `0.8.4 (804) internal` 且有效；其 Play 来源实际安装与分包签名已验证。法律页 PR #13 已合并为 `a90e4ea`，全部 CI 通过，生产隐私与支持页已核验，删除申请邮件收发渠道通过。专用测试安装经物理连接核对身份后清除应用数据，首次启动隐私同意重置，旧测试身份、频道及文件未出现、做种为 0，连接表无历史；force-stop 后再次启动结果一致，未恢复旧凭据。仅本机及支持申请闭环的限定范围验收通过，未验证独立远程节点的完整账号关联数据删除。入口仅发起申请，不代表账号或远端副本已自动删除；现有管理员清理接口不能证明完整删除。办理记录见 `../most.people/docs/release-readiness.md`。

## 2026-11-22：Android 16 KB 构建修复（候选包）

- 基线提交 `280991d1b1e7f623b6ace70cd2fbb0fa62cfd03b` 加工作区中的 Bare 工具链及版本同步修改：在 CMake `project()` 前启用 NDK r27 的 flexible page sizes。版本同步为 0.8.3，Android versionCode / iOS buildNumber 为 803；未改变协议与产品功能。
- `app/dist/mostbox-android-0.8.3-release.aab`，79,182,899 bytes，SHA-256 `6fdd9707d2348702b7cdd5b965f30df4f135cae6903c57ffc017b19413df8f1f`。本地检查包内 39 个 arm64-v8a ELF 库的全部 PT_LOAD 段：对齐均至少 16384 bytes，文件偏移与虚拟地址按 16384 同余；修复前 `libbare-kit.so` 有一个段仅为 4096。
- 已通过 `check:versions -- --tag v0.8.3`、app `typecheck`、app 测试 283 项、格式化和 diff 检查；AAB 构建成功，JAR 验证通过。JAR 仍提示自签名证书、无时间戳与 JarInputStream 清单顺序问题，平台静态检查也已显示支持 16 KB；办理证据保存在关联私有仓库。
- Play 签名通用 APK SHA-256 `c7561de11cb107be2b7f8b987e9b20cc2878d7221dbea4c79ddaf188196e87fc`，已在 M2007J3SC / Android 12 / arm64 通过 ADB 安装及冷启动。144 B 样本 CID `bafkreiatmbvxlr6ou7nsiu7j5wk22i6w4xox5zfojp3jgrdebnacf2qoum`：原发布者退出后新节点从手机取到并重算 CID 一致；手机强制停止/冷启动后再次接力通过（18,273 ms）；手动开启后台保持并退到后台后接力通过（25,027 ms），通知停止后服务确已退出。后两轮时间包含新节点启动，样本 SHA-256 为 `13606b75c7cea7db2453e9ed95ad23d6e5dd7ee4ae4bf69344640b4022ea0ea3`。
- 同日后续已从 Google Play 内部测试真实安装 0.8.3 / 803，安装来源 `com.android.vending`；提取 base 与 3 个 split APK，签名校验均通过。首次启动、双向文本、附件点击前未自动下载、确认后下载并通过 CID 校验均通过；屏蔽后对方消息隐藏、解除后恢复，举报入口可见但未发送举报。4 张英文截图取自该安装版。
- 停止桌面原发布者后，独立空目录节点从该 Play 安装版手机取到上述 144 B 样本，原始字节、SHA-256 与重算 CID 全部匹配，耗时 18,427 ms（含新节点启动）。
- 本轮为单个小样本烟测：手机 Wi-Fi / VPN 开启，NAT 未标定、直连与打洞未区分，未配置应用中继。该机实际内存页为 4096 bytes；未测真实 16 KB 页设备、蜂窝、长时后台及量化可靠性门槛。原始事件、verifier 日志、截图与办理状态见 `../most.people/docs/release-readiness.md` 及其私有证据目录，静态对齐不替代运行验收。

## 2026-11-21–22：产品决定与待验收范围

产品规则集中见[群聊模型](chat-model.md)，协议目标与版本策略见[长期方案](decentralization-plan.md)。本节只记录状态；以下文档决定不代表功能已经完成。

| 范围                         | 当前状态与缺口                                                                                                                                                                 |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| P1 独立实现                  | 规范与向量已有初版；第三方最小节点、规范歧义反馈、双向互通与文件接力的整套证据尚缺                                                                                             |
| P2 基础设施接替              | 官方服务阻断、第三方引导与中继、老群通信及空目录新节点加入的整体验收尚缺                                                                                                       |
| P3 维护交接、P4 群体自主运行 | 第三方完成构建分发、维护与群体运维的演练证据尚缺                                                                                                                               |
| 群模型与自建节点             | 平权、唯一加入值、历史权限和常在线成员补齐的组合验收尚缺；现行 v2 的内部 ID 与产品加入值映射不变，已有 v1 迁移例外仍按规范披露                                                 |
| 用户数据自管                 | 原节点永久退出、备份导出、新设备恢复与换节点的完整流程待设计和验收；现有账号备份不能证明消息和文件可完整恢复                                                                   |
| 全量文字同步与分页           | 2026-11-22 确认全部同步、界面每页 100 条；HTTP 已有游标，移动远程已有翻页入口，内置模式仍为 offset，Web 主聊天仍读取消息列表；各端一致性、迟到历史与超过 1000 条的完整性未验收 |
| 附件按需与空间清理           | 按需下载有局部证据，完整范围仍待验收；本次补充清理以附件为主、保留文字和引用、不自动重新下载的设计，未实现或执行清理与容量回收测试                                             |
| 收到回执                     | 低优先级，暂不开发，不作为当前 MVP 门槛                                                                                                                                        |
| 本地屏蔽                     | 保留已有实现，新增或完善优先级很低；尚无全平台完整验收结论，不以本次文档更新补充功能证据                                                                                       |
| 对节点运营者隐藏正文         | 提案已撤回，不列当前目标；数据自管不构成运营者无法读正文的承诺                                                                                                                 |

本次仅精简文档并补充分页、清理设计，未改动运行代码、线上字节或协议版本，未执行功能测试。现行协议仍为 v2；历史版本兼容承诺、C1–C5 定义、F1–F5 和量化门槛均未变更。具体执行要求见[群模型验收](acceptance.md#群模型与消息状态验收)与[公共协议独立性验收](acceptance.md#公共协议独立性验收)，下方保留已有原始证据引用与历史结果。

## 已有证据

| 范围             | 已验证结果                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | 适用边界                                                                                                                                                                                                                                                                         |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 生产启动与 CID   | 10 月 8 日完成生产页面启动、UnixFS 大整数编码、移动端缺失 blob 误报已有的修复与回归                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | 依赖升级后仍需跑黄金 CID 与生产页面冒烟                                                                                                                                                                                                                                          |
| 文件系统保存     | Android 原生流式导出、同名副本与取消；10 月 9 日 ARM64 真机通过 256MiB / 2112MiB 发布和系统保存                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | 空间不足、权限撤销及异常文档提供者仍需补验                                                                                                                                                                                                                                       |
| 大文件网络与恢复 | 10 月 9 日通过 256MiB / 2112MiB 网络下载、force-stop 后恢复、CID 校验与发布者退出后的手机种子接力                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | 观察到约 41% 字节切点缓存恢复，不代替精确 10% / 50% / 90% 切网验收；内存采样不保证所有机型峰值                                                                                                                                                                                   |
| 频道与附件       | 10 月 14–15 日双 Android 本机节点跨蜂窝/Wi-Fi 收发文本、重启补历史、附件及独立空节点接力通过                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | 语音消息不等同于实时通话；公网、不同系统版本仍需矩阵验收                                                                                                                                                                                                                         |
| Android 10       | MIX 2S 的 statx / seccomp 崩溃经 API 29 Bare Kit 运行库重编译后修复，连续冷启动、发布、重启做种通过                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | 仅 arm64 真机；其他 ABI、全新环境构建和 EAS 未覆盖                                                                                                                                                                                                                               |
| 交互恢复         | 慢连接 loading、重复点击锁定、503 后恢复与重试、频道弹窗键盘避让已真机验证                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | 未退出用户账号重输密码；实际重新登录与 Expo Web 交互仍需复测                                                                                                                                                                                                                     |
| 蜂窝传播         | 独立空节点取得 128KiB、4MiB 及双机交接文件并校验通过                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | 仍有约 50 秒发现和历史超时，不能认定稳定性已解决或确定 NAT 根因                                                                                                                                                                                                                  |
| Android 后台保持 | 用户主动开启持续通知，真实前台服务、停止动作和唤醒锁释放已验证；Redmi / Android 12 / MIUI 14、Wi-Fi 充电条件下连续息屏 35 分钟后传播通过                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | 不保证永久在线或进程死亡后独立恢复                                                                                                                                                                                                                                               |
| 蜂窝后台         | 同一 Redmi 的旧内部包一小时后台运行，2 / 30 / 60 分钟空节点下载通过                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | 第 5 分钟起设备 Awake，不是连续一小时息屏；也不是最新重编译运行库的一小时验证                                                                                                                                                                                                    |
| 中继             | 2026-11-17 起代码不再内置默认中继，需在 `relayPublicKey` 配置。2026-11-16（配置 x.most.red 上的盲中继）：netns 对称 NAT ↔ 对称 NAT 300/300、对称 ↔ 锥形 300/300，见下文 F5                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | 2026-12-02 起逐连接记录路径（[连接路径](connection-path-design.md)），但中继与 netns 条件尚未用它重跑；未测蜂窝与 UDP 禁用；中继单点、无监控告警                                                                                                                                 |
| 连接状态透明     | 2026-10-22：Expo Web（Chrome）与 x86_64 Android 模拟器内置节点验证状态条；两个桌面 daemon 互联后互发文本；daemon 停止后显示“正在重新连接”并保留界面与草稿，恢复后自动变回；模拟器关闭 Wi-Fi/数据后约 150 秒显示“无法连接 P2P 网络”，恢复后自动回到正常状态；移除了无数据时显示的演示文件与传输。公网：服务器 x.most.red 上起独立测试实例（单独目录、仅监听本机、经 SSH 隧道访问），模拟器内置节点与其在同一频道互相发现，双向收发文本；服务器实例正常退出或 kill -9 后，手机约 40–50 秒内由“1 个节点在线”变为“暂无其他节点”；服务器停止期间手机发送的消息在服务器恢复后补同步。局域网：NAS（192.168.31.52）上起独立测试实例（监听局域网、需邀请码），Web 与安卓“远程节点 + 邀请码”均能连接并显示“通过 192.168.31.52:19761”；本机 daemon 与 NAS 实例在同一频道 1 分钟内互相发现并双向收发；模拟器内置节点加入同一频道后约 25 秒发现两者（“2 个节点在线”）并补齐历史。Web 现优先连接最后一次选择的节点，没有再用本机 daemon；连不上时回退并在状态条说明 | 真机、蜂窝网络未验证；同一台电脑上模拟器与本机 daemon 的一次测试 3 分钟内未互相发现（后续局域网测试成功，原因未查明，可能时好时坏）；邀请码流程仅在局域网地址上验证，未经公网 HTTPS；HyperDHT 离线判断依赖 dht-rpc 健康检查，有延迟；模拟器上安卓远程登录约 1 分钟，真机耗时未测 |
| iOS              | 旧版本曾有模拟器和未签名 arm64 Release 构建、负责人报告的本机 P2P 真机结果；10 月移动改动完成 bundle 与配置预检                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | 没有当前全功能候选包的签名 iPhone、完整远程节点或 TestFlight 验收证据                                                                                                                                                                                                            |

## 2026-11-13 复测（0.5.5 内部包）

基线提交 `b3eff9e`（含本轮 `bb19d94` 小修）；arm64 内部 APK `mostbox-android-0.5.5-release.apk`，SHA-256 `b0e1f83b0f3c2b7ca93e08b5c73b32182367f7ccf03006533fce4ffb56661ae4`，包名 `most.box`，由 0.5.3 覆盖安装。设备：Redmi K30S Ultra（M2007J3SC，Android 12，arm64-v8a，Wi-Fi、充电、屏幕亮）；x86_64 模拟器 API 36（全新安装，x86_64 内部 APK）；Expo Web（Chrome，Pixel 7 模拟）；根项目 `npm test` 717 项、`test:protocol`、typecheck、lint 和 app `npm test` / `typecheck` 全部通过。

| 范围                 | 结果                                                                                                                                                                                                                                                            |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 三节点接力（小文件） | 桌面发布 144 B → 真机深链先确认再下载 → 发布者退出 → 全新空节点 4.6s 内从真机拉取并重算 CID 一致；重启真机后文件仍为“做种中”、topic 已加入                                                                                                                      |
| 256MiB 接力          | 真机下载约 100s（下载中 PSS 约 330–385MB），发布者退出后空节点从真机拉取 43.9s、CID 一致；真机息屏并开启后台保持时，另一空节点仍可拉取同一文件（56.6s）                                                                                                         |
| 系统保存与前台服务   | 真机“保存”选择目录后字节与原文件一致；“开启后台保持”确认 `isForeground=true`，息屏期间做种传输正常                                                                                                                                                              |
| 聊天                 | Web ↔ 真机、Web ↔ 模拟器频道文本双向同步，历史补齐；模拟器语音（拒绝权限提示、授权后录音/试听/发送）与相册图片可被 Web 收到，Web 接收语音经 CID 校验后完成；频道备注可设置；非法 `most://` 链接被拒绝，冷启动深链先确认，无种子时 60 秒内提示“暂未发现在线种子” |
| 模拟器新节点         | 全新安装完成隐私同意后启动；仅凭链接从真机做种下载取得文件（发布者已退出）                                                                                                                                                                                      |

同日续测（解锁后的同一台真机，Wi-Fi，设备无 SIM，蜂窝未测）：

- 2112MiB 接力：手机下载期间 PSS 约 330–400MB；发布者退出后空节点从手机拉取 205s，CID 一致。
- 1GiB 中断恢复：约 40% 处 force-stop，重启后任务标记为失败并提示可重试，缓存保留 436MiB；点“重新下载”后只补传约 570MB，完成校验并做种。
- 权限：真机麦克风、相机拒绝后均有明确提示；授权后录音、试听、发送语音，系统相机拍照（2.3MiB JPEG）发送，Web 端均收到。
- 断网：关闭 Wi-Fi 约 20 秒显示“暂无其他节点”，约 60 秒显示“无法连接 P2P 网络”，恢复后约 45 秒自动回到“已连接”。
- 远程节点：连接局域网桌面 daemon（邀请码）并登录约 1 分钟，加入频道后与 Web 互通；切回本机节点正常。后台消息通知已发出，通知点击跳转未验证。
- 后台保持对照：开启时息屏 10 分钟后空节点仍可拉取 256MiB（72.6s）；关闭后台保持并息屏约 7 分钟后拉取失败（10s 无数据），符合“仅在用户开启时保持”。

本轮未覆盖或有限制：

- 蜂窝/跨网、Android 10 及其他机型、进程被系统清理后的恢复未测。
- 桌面端：Electron 能在隔离 profile 下启动并提供前端；没有对桌面窗口做逐项手工验收。
- 删除会话后收到新消息恢复未得出结论：Web 换到另一个 daemon 后缓存的频道在新 daemon 上不是成员，发送被服务端以 400 拒绝（代码会弹错误 toast，本轮没有观察到该提示），因此该用例未能用有效消息验证。
- 修复：下载进度对小文件显示 `0.0 / 0.0 MiB`，现按 B / KiB / MiB 显示。

## 2026-11-15 坏对端探测（F2）

基线提交 `3905675`；桌面引擎之间用内存复制（`replicateWith`，`disableNetwork`），非真实网络，样本量小，仅作定性结论。坏 peer 使用公开共享种子打开同一 CID drive，在 `/<cid>` 写入同长度错误字节（256KiB）。

- 完整性：直接从坏 peer 下载时 CID 校验拒绝，无 holding、无临时目录残留；所有成功的下载读回内容均正确；诚实种子与坏 peer 复制后仍提供正确内容。
- 已修复：修复前，同一下载者在坏 peer 之后重试（即使无任何 peer）会把残留块当作本地已有，报告成功、记 holding 并做种错误内容。修复后要求本机有发布记录或 holding 才算本地已有。移动核心原本就要求 holding，不受影响。
- 未解决（已知限制）：坏 peer 的块经复制留在本机共享密钥 core 中，Hypercore 11.37.2 的 `purge()` 不可用，`clear()` 后仍保留分叉签名。结果是该下载者此后对该 CID 持续失败（读到残留块时 CID 不符，或连接诚实种子时报 “Two conflicting signatures”），只能换数据目录恢复。
- 同时连接诚实种子与坏 peer 的全新下载者：6 次中 1 次因分叉冲突失败，5 次取得正确内容。
- 根因是 CID drive 的签名密钥由所有节点共享（`GLOBAL_SHARED_SEED`），知道 CID 即可签名任意内容。已由 CID drive 协议 v2 解决，见下节。

## 2026-11-16 CID drive 协议 v2

提交 `4588061`、`24faed3`（桌面）、`22e8b04`（移动）。设计见 [CID drive 协议 v2](cid-drive-protocol.md)。仍为本机内存复制或本地 DHT testnet，非真实网络与真机。

- 坏 peer 先到、诚实种子后到：同一次下载跳过坏 drive，取得正确字节并做种。
- 同时连接坏 peer 与诚实种子：50 次全部成功（25 次先遇到坏 peer），v1 为 6 次中 1 次失败。
- v1 数据目录：可校验的 holding 迁移后继续做种，新节点可下载；内容与 CID 不符的旧块不迁移，状态 error、不对外提供。
- 桌面引擎 ↔ 移动核心（Node 宿主、本地 DHT testnet）：双向下载并校验通过（`npm run test:cross-core`）。
- 回归：根 `npm test` 720 项、`test:protocol` 13 项、移动端 `npm test` 全部通过；`bundle:android` 与 `bundle:ios` 成功且包含新协议。
- 兼容性：v2 与 v1 客户端之间无法互传，需统一升级。
- 未覆盖：真实网络与真机（含蜂窝、跨 NAT）、截断/极慢/谎报大小的坏 peer、大文件迁移耗时。

## 2026-11-16 外部 CID 对照（F4）

基线提交 `a244314`，Windows 11 x64，Node v26.13.0，kubo 0.43.1（`kubo_v0.43.1_windows-amd64.zip`，SHA-512 与发布文件一致）。命令：`KUBO_BIN=<ipfs> npm run test:cid-oracle`。样本第 i 字节为 `i % 251`；kubo 参数为 `--cid-version=1 --raw-leaves --chunker=size-262144 --max-file-links=174`，与两端 importer 默认（256KiB 分块、每层 174 个子节点、balanced）一致。

13 个样本桌面引擎、移动核心与 kubo 全部一致（表中为三方相同的 CID）：

| 样本     | 字节数      | CID                                                           |
| -------- | ----------- | ------------------------------------------------------------- |
| empty    | 0           | `bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku` |
| one-byte | 1           | `bafkreidogqfzz75tpkmjzjke425xqcrmpcib2p5tg44hnbirumdbpl5adu` |
| chunk-1  | 262143      | `bafkreiagptg6ztonoojy4wflk3wwusl5xt4vcy6uult4wa7oemsjtxhjsu` |
| chunk    | 262144      | `bafkreibruh455iawsviqslif5c7uurdcfdemh22mtnytyzvnzn75kpejxy` |
| chunk+1  | 262145      | `bafybeiexg2oqkfnj56l7fcmawswqbijt5shq4b5rg6a546uwpkqqzwjioi` |
| layer-1  | 45613055    | `bafybeihq7k7e5vdrnuuzu3rrsvjotsdjvaf7neht7uw4j5dhywvk5bwqyq` |
| layer    | 45613056    | `bafybeihpe5snhzneq7xs53nivmsopto5lrogo3wjynauqylqeym5a3irbm` |
| layer+1  | 45613057    | `bafybeib4y7ghw2rq7bracc4xwtxrbzo7cfvagdpte2tmrkgwl6dyard3cm` |
| 2GiB-1   | 2147483647  | `bafybeifopdxj2txa25bybznssx4wosdivjvfmhdl3egazadnn7rm4xs5d4` |
| 2GiB     | 2147483648  | `bafybeiap3nvn74czd3riug3ziq5y2edrinly5gfwxeo26rpcy2ovwaz27u` |
| 4GiB-1   | 4294967295  | `bafybeih5gnck3x6kkor7sg7ymrpekebvzmsuhd2e3fxlckfv4d34a7vjfm` |
| 4GiB     | 4294967296  | `bafybeifnvweghzfpn2wxvdvd7c2cg23r24tpnqhezpd3aezu3v7pre7xke` |
| 10GiB    | 10737418240 | `bafybeid3lylyqw4v7xoux73qdeenkts54ifm4fmxzykpwz3g3bpxjhdhhm` |

- 对照有区分力：同一 `layer+1` 文件改用 `--max-file-links=1024` 时 kubo 给出不同 CID。
- 互通：kubo 0.43.1 新建仓库后直接 `ipfs add --cid-version=1` 与 MostBox CID 相同；不加 `--cid-version=1` 得到 CIDv0，使用 `unixfs-v1-2025` 配置（1MiB 分块、1024 子节点）得到不同 CID。
- 移动端运行的是 `app/backend/mobile-core.mjs`（importer 17.0.1），桌面为 17.1.1；对照覆盖的是实际生产代码，非 `app/src/mobileCore/cid.ts`。
- 未覆盖：集合（目录）CID；Bare 运行时本身（对照在 Node 宿主执行，Bare 包使用同一源码）。

## 2026-11-16 崩溃一致性（F3）

基线提交 `0ac89df`，Windows 11 x64，Node v26.13.0，桌面引擎，`disableNetwork` + 内存复制。命令：`npm run test:crash`。子进程执行发布或下载，在第 k 个持久化点自杀（`SIGKILL`）；父进程重启引擎，由全新空节点下载核对。

- 修复前 26 个崩溃点中 11 个违例：
  - 库记录写入后、holding 写入前崩溃（发布 2 点、下载 2 点）：文件出现在用户列表里且显示本地可用，但重启后没有 holding，不做种，其他节点下载不到。
  - 下载开始后任一点崩溃（9 点）：`.download-tmp-*` 永不清理，每次最多残留一个完整文件大小。
- 修复：发布、集合发布和下载都先写 holding 再写库记录，崩溃后“有库记录必有 holding”；引擎启动时（已持有存储锁）删除残留的 `.download-tmp-*`。
- 修复后 26/26 通过：所有声称做种或本地可用的 CID 都能被新节点下载并通过 CID 校验，重复发布或下载后恢复做种。根 `npm test` 720 项、`test:protocol` 13 项通过。
- 测试有区分力：对修复前的代码运行同一测试，11 项失败。
- 未覆盖：移动核心；集合发布与集合下载的崩溃点；Hyperdrive/RocksDB 内部写入中途（只在条目写入前后注入）；断电（只模拟进程被杀，未模拟操作系统未落盘）；元数据 `*.tmp` 在 rename 前崩溃会残留，体积很小，未清理。

## 2026-11-16 发布者退出后的接力（F5）

每轮：发布者发布 256KiB 随机文件 → 种子下载 → 发布者退出 → 全新节点凭链接下载并比对 SHA-256；种子按记录的随机种子上下线，只统计下载全程至少 1 个种子在线的尝试。统计由 `node scripts/relay-churn.js --summarize <log>` 从原始日志重算；日志在 `docs/evidence/`（gzip JSONL）。门槛为 AGENTS.md 2026-11-15 版本，测试后未改。

**修复：topic 重查。** Hyperswarm 对已加入的 topic 每 10 分钟才再查一次 DHT；首次查询漏掉种子（记录尚未落地或查询未命中）时，下载必然等到超时。现在桌面引擎与移动核心在没有可尝试的来源时每 5s 调用一次 `discovery.refresh()`。`lateSeed.test.js` 与 `test:cross-core` 让下载者首次查询返回空结果，没有重查时两者都失败。

**中继（2026-11-17 已撤销默认，下述为当时的测试配置）。** 服务器 x.most.red 上用 pm2 运行 `scripts/blind-relay.js`（种子文件持久化，公钥固定）；桌面与移动默认 `relayThrough` 该公钥，桌面可把 `relayPublicKey` 设为空关闭。Hyperswarm 只在本机 NAT 随机分配端口或打洞失败时走中继。中继能看到双方 IP、公钥、时间与流量，看不到内容；已写入 `PRIVACY.md` 与 README。

| 条件                                     | 环境                                           | 代码       | 结果                                                          | 发现 P50 / P95    | 结论                                                     |
| ---------------------------------------- | ---------------------------------------------- | ---------- | ------------------------------------------------------------- | ----------------- | -------------------------------------------------------- |
| loopback，种子 1/2/5                     | Windows 11，Node 26，`hyperdht/testnet`        | `4ccd8b5`  | 900/900                                                       | 23–28ms / 32–38ms | 达标                                                     |
| lan                                      | Ubuntu 24.04 netns（同网桥），种子 2           | 修复前     | 300/300                                                       | 78ms / 103ms      | 达标                                                     |
| cone（双方锥形 NAT，打洞）               | 同上                                           | 修复前     | 300/300                                                       | 79ms / 103ms      | 达标                                                     |
| mixed（下载者对称 NAT），无中继          | 同上                                           | 修复前     | 282/300                                                       | — / 17s           | **未达标**                                               |
| mixed，无中继                            | 同上                                           | 修复后     | 287/300（95.7%）                                              | 3.4s / 16.8s      | **未达标**                                               |
| mixed + 中继                             | 同上                                           | 修复后     | 300/300                                                       | 118ms / 136ms     | 达标                                                     |
| cone + netem 丢包 2%、延迟 40±20ms       | 同上                                           | 修复前     | 297/297 + 3 次准备阶段失败                                    | 0.8s / 1.9s       | 不足 300 次，未达标                                      |
| cone + netem，同上                       | 同上                                           | 修复后     | 300/300                                                       | 0.8s / 1.9s       | 达标                                                     |
| symmetric（双方对称 NAT），无中继        | 同上，30 次                                    | 修复前     | 0/30，全部在种子下载阶段失败                                  | —                 | 对照：无中继不可用                                       |
| symmetric + 中继                         | 同上，300 次                                   | 修复后     | 300/300                                                       | 98ms / 125ms      | 达标（中继门槛 ≥95%、≤60s）                              |
| real-wifi：手机作唯一种子                | Redmi M2007J3SC / Android 12，与桌面同一 Wi-Fi | 修复前 APK | 手机下载 24/30；新节点从手机下载 24/24                        | 6.0s / 8.3s       | 手机下载 80%，未达标                                     |
| real-wifi                                | 同上                                           | 修复后 APK | 手机下载 29/30（P50 4.6s / P95 9.5s）；新节点从手机下载 29/29 | 5.3s / 6.7s       | 脚本口径 29 次合格不足 30，判未达标；按 29/30 计为 96.7% |
| real-cross：服务器节点 ↔ 家庭 Wi-Fi 手机 | 同上，节点在 x.most.red                        | 修复后 APK | 手机下载 30/30（P50 5.3s / P95 7.4s）；新节点从手机下载 30/30 | 6.2s / 7.9s       | 达标                                                     |

- 随机种子：第一轮 20261116，第二轮 20261117；netns 拓扑见 `scripts/netns-topology.sh`（10 节点 DHT、路由器 MASQUERADE，对称 NAT 用 `--random-fully`）。“修复前/后”指 topic 重查；两轮都基于 `4ccd8b5` 加本次未提交改动，服务器副本与本次提交的桌面代码一致（移动核心的重查修复未同步到服务器，netns 只用桌面引擎）。
- 修复后 APK SHA-256：`7c9330e4871f1f68fe980b82d4ba0d9e7e28322ad14a60a9fd419ddd662c1437`（内部包 0.5.5）。
- mixed 无中继的 13 次失败全是 “Could not connect to any peers”，并且都发生在下载期间有种子上下线的轮次（13/95，平稳轮次 0/205）；与 HyperDHT 对随机端口 NAT 的打洞限速（无中继时直接放弃）一致，但未单独证实。默认配置带中继，该条件 300/300。
- real-wifi 修复后唯一失败是重装后的第一轮：发布者看到 1 个应用 peer 但送出 0 字节，手机显示“暂未发现在线种子”（截图 `2026-11-16-real-wifi-run-0-failure.png`），原因未查明。
- 测试环境要点：3 节点 testnet 会让首次打洞约 13s 超时，拓扑用 10 节点；路由器必须丢弃 WAN 侧 NEW 入站，否则 conntrack 竞争改写源端口导致打洞失败。
- 未覆盖：上述结果的连接路径按拓扑推断（lan 直连、cone 打洞、symmetric 只能中继）；2026-12-02 起 `relay-churn` 会记录下载完成时的连接路径（[连接路径](connection-path-design.md)），netns 条件尚未重跑；蜂窝（测试机无 SIM）；网络切换；移动端被系统清理；iOS；种子数 1、5 只在 loopback 跑过。

## 2026-11-16 DHT 枚举做种者（隐私实测）

提交 `e99f16c`。本机桌面引擎发布 256KiB 文件，Redmi M2007J3SC 经家庭 Wi-Fi 下载后做种；x.most.red（另一网络）只凭 `most://` 链接运行 `scripts/dht-enumerate.js`。原始记录：`docs/evidence/2026-11-16-dht-enumerate.jsonl`（家庭出口 IP 已替换为 `<home-ip>`）。

- 公共 DHT 的 topic 查询在 1 秒内返回 2 条公告记录，每条含做种者公钥和 3 个代为中转的 DHT 节点地址，不直接含做种者 IP。
- 按公钥连接（与普通下载者完全相同，无需任何权限），1.5–1.8 秒内两条都连通，对端地址都是家庭出口 IP（两台设备同一 NAT 后，端口不同）。即：知道链接的人可在数秒内拿到所有在线做种者的公网 IP；枚举者自己的 IP 也会暴露给每个被连接的种子。
- 发布者退出后约 3 秒再查：它的公告记录仍在 DHT 上（记录过期前都可查到），但连接失败；手机记录仍能连通并得到同一 IP。
- 本次连接为打洞直连；若经中继，枚举者看到的是中继地址，中继本身看到双方 IP。
- `PRIVACY.md` 已据此写明：知道链接的人可经 DHT 找到在线做种者并在数秒内得知其 IP。未覆盖：蜂窝网络（运营商 NAT）下的实测、IPv6。

## 2026-11-16 聊天不变量（C1–C5）

提交 `0022889`，Windows 11 x64，Node v26.13.0。命令：`npm run stats:chat-chaos -- --rounds 300 --rng <种子> --commit <提交> --out <log>`，结论由 `--summarize` 从原始日志计算；日志 `docs/evidence/2026-11-16-chat-chaos-<种子>.jsonl.gz`。4 个桌面引擎在同一进程内、关闭网络、经内存复制全连接；故障为随机二分分区、单节点停止后重启（正常 `stop()`）、两者叠加或无故障，每轮 1–6 条消息，约 10% 为同 `clientMessageId` 重发，30% 为重复文本 “ok”。

| 随机种子 | 轮次 | 消息 | 故障分布                                            | C1–C4 违例 | 收敛 P50 / P95 | 结论 |
| -------- | ---- | ---- | --------------------------------------------------- | ---------- | -------------- | ---- |
| 20261116 | 300  | 934  | 分区 109、重启 103、分区+重启 44、无 44；重发 92 次 | 0          | 33ms / 57ms    | 达标 |
| 20261117 | 300  | 955  | 同分布随机                                          | 0          | 35ms / 58ms    | 达标 |

- C5 边界（两轮一致）：其他成员全部离线时，重启后的本机能读到此前已同步到本机的全部历史（933/933、954/954）；其他成员在本机离线期间发送的消息不可见，对方上线并连通后约 25ms 出现。即：历史只来自本机已持有的块，不承诺离线可读他人新消息。
- **检查器发现并修复的缺陷**：某成员的 writer core 在本机只同步了一部分（复制中断）且该成员离线时，桌面引擎重启卡在 `start()`（重放成员资料时 `core.get` 无限等待缺失块），读历史与发送前的索引扫描同样会挂起；移动核心读历史挂起。首轮运行在第 74 轮因此中止。修复：读历史只读本地块（`wait: false`，遇缺块停止，下次重扫），打开远端频道 core 时显式 `download` 全部块（原先恰是阻塞读取在触发下载）。`server/tests/integration/channelPartialCore.test.js` 与 `app/backend/mobile-core.test.mjs`“remote block missing”用 `core.clear` 构造缺块：对旧代码分别失败于启动/读取挂起，去掉 `download` 则失败于缺块不再补齐。
- 检查器自身：`server/tests/unit/chatChaosSummary.test.js` 用构造日志确认能识别缺失、重复、同发送者乱序、集合不一致与收敛超时。
- **未解决**：停止引擎时若有块仍在途，hypercore 在存储关闭后继续校验该块，抛出未捕获的 `RocksDB session is closed`（`Replicator._resolveBlocksLocally` ← `Core.onappend`），进程崩溃；修复前的 147 轮中出现 1 次。检查器在断开连接后等待 100ms 再停止以绕开；生产中 `swarm.destroy()` 后立即关闭存储也可能触发，尚未处理。
- 未覆盖：真实网络（Hyperswarm/DHT）下的分区；`kill -9`；移动核心参与的混沌轮次；超过 4 个成员。

## 2026-11-18：协议 v2 在线状态（本地回归）

- `npm run test:cross-core`：桌面引擎与移动核心在本地 HyperDHT 的私有、公开频道双向交换签名在线状态。同一账号的两个桌面会话依次离开，移动核心在第一个离开后仍能看到第二个的资料更新，最后一个离开后才显示离线。
- `node --test server/tests/integration/voice-websocket.test.js server/tests/integration/channelAuthorization.test.js`：覆盖 WebSocket 身份和动作绑定、断开后本机清理与对端心跳超时、频道授权，以及中途加入时的会话恢复。超时用模拟时钟验证。未进行移动真机、系统清理或公网 NAT 测试。

## 2026-11-18：移动端成员资料（本地回归）

- `npm run test:cross-core`：桌面与移动核心通过本地 DHT，在私有和公开频道中双向读取签名成员资料。移动端的聊天记录仍只包含发送的两条消息。
- `npm --prefix app test`：覆盖共享签名样本、资料更新与清空、拒绝非规范或时间过远的写入，以及移动核心重启后从本地 writer core 恢复资料。未覆盖真机 UI 和公网。

## 2026-11-18：语音 v2（本地回归）

五种签名事件通过独立 Python 样本校验。三个 WebSocket 订阅者中只有指定会话收到信令，两条已授权的模拟 swarm 连接中只有目标连接收到原帧。覆盖未知目标、离开、断线和超时。命令：`node --test server/tests/unit/channelSignedVoice.test.js server/tests/integration/voice-websocket.test.js server/tests/integration/channelAuthorization.test.js`。未验证实际音频通话、真机或公网 ICE。

## 2026-11-18：测试节点与 Expo Web 切换到协议 v2

- 节点从 `pre-2023b27` 切换到 `8535f428`（Linux、Node 24.20.0，源码归档 SHA-256：`f5a9667098854f52ebbd7de691f59fc264dfb574c8b7027a1bba63f37541cd5e`）；`pre` 快进到同一提交。Pages 部署 `5d5ed28c-b2c1-49c8-b6f6-debdad55a567` 构建成功，部署专属地址和 Web 域名返回相同的 AppEntry（`4793377cf9674c5a9566de4d04b4c0ce`）。
- 回退演练（Linux/ext4）：正常停写后复制数据库，仅对同一文件系统上的 `CORESTORE` 设备标记保留原 inode，前后实例串行启动。旧程序从合成数据副本读回原消息和文件。实际切换保留升级前的完整目录和配置，在独立的数据副本上运行候选。普通 tar 副本即使保留扩展属性并挂回原路径也不能启动；未验证跨盘或整机灾备。
- 用旧程序在工作副本写入新的测试账号、消息和 16 B 文件。候选 HTTPS API 验证旧凭据迁移、文件列表、下载字节与重算 CID、旧消息仅原成员可读、两账号签名消息双向可读。Windows / Chrome 158 从已发布 Web 登录同一账号，看到带标识的旧消息及文件库条目；独立账号读到网页发送的消息并回信，网页重新进入频道后读到回信。浏览器连接曾超时，重试后成功；本轮不认定实时推送、跨节点 P2P 或弱网成功率。验收后恢复原邀请码，验证临时邀请码失效。

## 2026-11-18：0.5.5 → 0.7.0 客户形态升级演练（本地）

客户测试节点只读查询为 0.6.0（未改动）。本地 Windows / Node 26.13.0，隔离 HOME，P2P 开启。`v0.5.5` 程序与前端（依赖与 pre 锁定版本一致，复用同一 `node_modules`）配置 `remoteInvites`，用 ST 格式邀请链接（16 位十六进制频道 ID、两个 uid）经浏览器加入：客服发文本和 23 B 文件（`bafkreihtkl6n5ue7pe6l24veqjdq522f55giwapnvtv36jphrdjspcmkq4`），用户回复。Windows 上只能强制结束旧进程。

- 候选（`15ff2a8` + 本条修复）原地启动：文件迁入本机 seed drive 并重新 join，`/api/node/status` 为 0.7.0。两个邀请身份经新前端进入，看到 3 条带「旧消息」标识的历史（旧附件显示为 `most://` 文本），频道详情显示公开频道提示；双方新签名消息互相可读（重新进入后）；文件库预览内容与原文件一致。
- 发现并修复：旧消息快照的 `author` 统一为 `legacy`，Web 成员列表据此多出一个以最后旧作者命名、后缀 `#GACY` 的成员。修复后成员数为 2。
- 回滚：直接复制回的备份因 `CORESTORE` 设备标记 inode 变化而报「存储文件损坏」；把原目录中的标记文件 `mv` 进恢复目录后，Windows 上仍因 NTFS 文件名隧道改写创建时间而失败，手动恢复标记的时间戳后 0.5.5 读回原消息和文件。Linux 上的同一方法见上一节。
- 未验证：0.6.0 数据直接升级（上一节以 0.6.0 之后的 `pre` 为旧版）、实时推送、跨节点 P2P、移动 App、生产节点。

## 2026-11-18：客户测试节点升级到 0.7.0 后验收

客户自建测试节点由 0.6.0 原地升级到 0.7.0（节点 ID 不变，4 个 holding 均 `active` 且已 join），Web 为 pre.most.box（`667f6dc`），Windows / Chrome，经客户提供的 ST 邀请链接（客服身份与访客身份）。

- 客服：进入后侧栏列出该账号全部频道；旧文本带「旧消息 · 未签名」标识；公开频道提示显示；成员列表无 `legacy` 占位成员；新签名消息重新进入后仍在。文件库列出该账号 2 个文件，图片预览完整。
- 访客（26 位 v1 随机 ID，映射为私有频道，无公开提示）：发送消息；客服按频道 ID 加入后读到并回复；访客重新进入后读到回复。另一标签页的客服消息在访客页未手动刷新时出现，但两身份共用同一浏览器存储，不据此认定实时推送。
- 待客户确认：一个客服群中两个同名成员地址不同，未确认是两个账号还是未迁移的旧地址。未验证：移动 App、语音、跨节点 P2P、生产节点。

## 2026-11-18：文件协议 v2（`most-cid-drive/3`，本地回归）

设计见 [file-privacy.md](protocol/v2/file-privacy.md)。Windows 11、Node 26.13.0；内存复制或本地 HyperDHT testnet，非真实网络与真机。

- 向量：`vectors/v2/file.json` 由 `scripts/protocol-vectors/v2_file.py` 独立计算（手工解码 CID，只用 hashlib/hmac）；桌面、移动核心、移动 App 三处测试读取一致。
- 攻击测试（`server/tests/unit/cidDriveExchange.test.js`）：随机 proof 收不到 `have`，16 次后通道关闭；有效 `want` 重放到另一连接收不到 `have`；只知道 topic 时把 topic 当 key 打开 drive 读不到内容，同时知道 CID 的请求方能读到；未做种的 topic 不计入无效次数。人为让证明不绑定 challenge 与公钥后，重放用例失败。
- 迁移：0.5.x 形态（共享 `drive-<digest>`、记录中为摘要 topic）的数据目录在桌面与移动核心上迁入新 drive，只 join v2 topic，旧块清除；内容与 CID 不符的不迁移、状态 error。`test:crash` 新增迁移场景，4 个崩溃点重启后均能被新节点下载并校验。0.6/0.7 的 HMAC drive 不迁移（只支持 0.5.x → 0.8.0）。
- 回归：根 `npm test` 774 项、`test:crash` 30 项、`test:protocol` 13 项、`test:cross-core` 3 项（桌面 ↔ 移动核心双向）、移动端 `npm test` 全部通过；lint、`tsc` 通过；`bundle:android` 成功。
- `stats:relay-churn` loopback，种子数 1、2、5 各 10 次（`--rng 1`）：30/30 成功，发现时间 P95 33–51ms（基线 900 次为 32–38ms）。次数不足门槛，只作是否退化的对比。
- 兼容性：0.8.0 与 0.5.x、0.7.0 之间文件传输不互通。
- 未覆盖：真实网络、真机（Bare 运行时只验证了打包）、大文件迁移耗时与磁盘峰值（见 A8 演练）。

## 2026-11-18：会话帧与能力协商（envelope §4.2，本地回归）

- 每条聊天 swarm 连接先发 `{ "v": 2, "type": "session", "features": ["sig1"] }`；只认第一帧，校验数量、长度与格式，无效或未收到即视为能力为空。向量 `vectors/v2/session.json`（Python 独立校验，6 正 10 反）两端一致。
- `sig1` 不参与协商：对端不发会话帧或只列出其他能力时，未签名的在线状态与语音帧仍被拒收，同样的帧签名后被接受（桌面 `channelAuthorization.test.js`、移动 `mobile-core.test.mjs`；移动核心本就忽略语音帧）。0.8.0 没有依赖协商结果的帧，协商结果只记录在连接上供以后的能力使用。
- 回归：根 `npm test` 776 项、`test:cross-core` 3 项、`test:protocol` 13 项、移动端 `npm test` 全部通过。

## 2026-11-18：聊天帧 v2 格式（envelope §4.1、§4.3，本地回归）

- 两端发出的聊天帧都带 `v: 2`；`channel-proof-challenge` 改名 `channel-challenge`，它与 `channel-proof` 去掉 `version`；`account-hello` 加 `v`。接收端丢弃非 v2 帧但不断开（`isV2Frame`，向量 `vectors/v2/frames.json` 两端一致）。人为去掉接收检查后，「v1 形态的 scope/proof 不能授权频道」用例失败。
- 移动端 hello 补发 `memberAddresses`（channel-keys §5）：取本机 writer core 中验签通过的条目作者，打开频道时扫描、写入新条目时更新，0.7 已有频道无需迁移；重启后仍发送（去掉扫描后该断言失败）。
- 回归：根 `npm test` 778 项、`test:cross-core` 3 项、`test:protocol` 13 项、移动端 `npm test` 全部通过。
- `scripts/chat-chaos.js` 仍用 0.7.0 之前的未签名 `sendMessage` 接口，自 0.7.0 起无法运行；在 A4 中修复后再跑。

## 2026-11-18：停止引擎时的未捕获崩溃（A4）

- 原因：hypercore 的 `Core.onappend` 不等待地调用 `Replicator._resolveBlocksLocally`，存储关闭后到达的块校验在其中读取已关闭的 RocksDB 会话，抛出未捕获的 `RocksDB session is closed`（栈与 2026-11-16 记录一致）。引擎自身的关闭顺序（先 swarm、再 core、最后存储）无误；上游在 `hypercore@11.39.3` 起于该函数开头加 `if (this.destroyed) return`。
- 修复：根包与移动端都升级到 `hypercore@11.39.6`（随之 `hypercore-storage` 3.4.0、`rocksdb-native` 3.19.3 等；新解析的依赖都限定为 2026-11-04 之前发布）。根锁文件中 5 个指向镜像源的 `resolved` 改为 npmjs 官方源（完整性哈希不变）。
- 复现与对比：`node scripts/engine-stop-race.js --rounds 400 --widen`（把 `onappend` 推迟 20ms 放大窗口）。升级前 1600 轮 4 次未捕获错误、全部为该异常；升级后 1600 轮 0 次（单侧 Fisher p≈0.06，属统计证据，未能写成确定性测试：窗口要求存储已关而复制器未销毁，需改动存储层内部才能稳定触发）。
- 聊天混沌：`scripts/chat-chaos.js` 改用客户端签名消息（自 0.7.0 起旧接口无法运行），去掉停止前的 100ms 等待。`--rounds 300 --rng 20261118`：C1–C4 零违例，无崩溃，收敛 P50 123ms、P95 228ms，达标；C5 隔离节点可读全部 938 条既有消息。原始日志 `docs/evidence/2026-11-18-chat-chaos-20261118.jsonl.gz`。
- 回归：根 `npm test` 778 项、`test:crash` 30 项、`test:protocol` 13 项、`test:cross-core` 3 项、移动端 `npm test` 全部通过；`bundle:android` 成功。
- 风险：`rocksdb-native` 为原生模块，移动端经 APK 构建链接；本轮未构建 APK、未在真机运行新版本。升级后存储由新版 `hypercore-storage` 打开，回滚旧版程序前需按升级文档恢复备份。

## 2026-11-18：0.7.0 遗留项（A5）

- 「统一迁移」对应 `protocol/v2/README.md` 实现顺序第 6 步。逐项核对：未签名 `system` 条目的读取放行、节点代写的加入事件已不存在；WebSocket 不再广播频道事件，`node:log` 不含频道句柄；迁移、双向互通、攻击测试、`PRIVACY.md` 由 A1/A2 完成，冻结声明在 A7。
- 补齐：移动 App 频道信息页显示公开频道提示（channel-keys §7 要求界面标注，Web 已有）。`voice.md` 写明移动核心丢弃语音帧、语音只在 Web 与桌面端提供。
- 0.5.5 数据直接升级到 0.8.0 后的聊天身份、旧历史、公开频道与旧附件，在 A8 客户形态演练中逐项验证。

## 2026-11-18：设备证书有效期选项（A6）

- Web 与移动端登录时可选 4 小时、1 天、30 天（默认 30 天）。提醒/续期时点为到期前有效期的 1/10（30 天提前 3 天、1 天提前 2.4 小时、4 小时提前 24 分钟），有效期从证书自身 `expiresAt - issuedAt` 读取，续期沿用原有效期。两端单元测试覆盖三档与续期时点。
- Web：每分钟检查一次；内存中有种子（含邀请链接的空密码身份）时静默续期，否则弹出解锁框并说明「授权即将到期」，每张证书只提示一次。移动端不保存种子，进入窗口后在聊天页显示提醒条，点击进入节点页重新登录。
- 说明文案写明：只限制这台设备访问节点的时长，不影响 P2P 签名验证，不能阻止已泄露的设备密钥冒充发言（D5）。2026-11-19 起该设置移到个人资料页，界面改称「保持登录」，说明简化为「这只控制保持登录多久，不能用来防止设备丢失后被冒用」。
- 回归：lint、两端 typecheck、移动端 `npm test`、前端 `test:frontend`、`deviceAuth`/`mobileIdentityAuth` 单元测试通过。未在浏览器与真机上目视验证（A8 演练中补）。

## 2026-11-18：0.5.5 → 0.8.0 客户形态升级演练（本地，A8）

Windows 11 x64、Node 26.13.0、NVMe 固态盘，`disableNetwork` + 内存复制。旧版用 `v0.5.5` 标签的独立工作树和它自己的锁文件安装依赖（`hypercore` 11.37.2、`hypercore-storage` 3.2.0，与生产一致）；新版为当前 `pre`。脚本留在本机 scratchpad，未入库。

- 数据形态：0.5.5 引擎发布 31 个文件（20 个 50 KB–2 MB、8 个 5–47 MB、200 MB、250 MB、1.2 GB，共 1.97 GB，发布耗时 63 s）；一个 ST 格式频道中两个邀请身份（空密码 v1 钱包）互发 4 条消息，其中 1 条为 `most://` 附件链接。记录为 0.5.5 形态（摘要 topic、共享 `drive-<digest>`）。
- 升级：停机后同盘完整备份，0.8.0 原地启动。`start()` 187 ms 返回，**16.2 s** 后 31 个 holding 全部 `active`、0 个 `error`（约 8 s/GB）。数据目录 1.97 GB → 峰值 **4.13 GB（2.1 倍）** → 结束 **3.42 GB（1.73 倍）**：旧块已清除但 RocksDB blob 空间未回收；对存储执行一次 `compact()`（1.1 s）后为 2.65 GB（1.34 倍），再次执行不再下降。0.8.0 不自动执行这一步。
- 独立预言机：全新空节点逐个下载 31 个 CID，下载完成即重算 CID 通过，31/31，耗时 57 s。
- 聊天：两个身份以 v2 聊天身份（`createLoginIdentity(uid, '')`）调用账号迁移后，各自都能看到该频道并标为公开频道；4 条旧消息均为 `legacy`、作者名与内容正确，附件为 `most://` 文本，旧加入事件不显示。
- `node-holdings.json` 中旧 `topic`、`driveName` 未被改写（引擎按 CID 现算，不使用记录值），已写入升级文档。
- 回滚：升级后目录改名保留，复制回备份，把原目录的 `CORESTORE` 标记 `mv` 进恢复目录后，0.5.5 正常启动：31 个 holding `active`，抽 5 个 CID 由新节点下载校验通过，4 条消息都在。本次 Windows 上无需再手动修正时间戳（与 0.7.0 演练不同，未查明原因）。
- 未验证：浏览器 / 移动 App 界面（「未签名」标记、设备授权选项与续期提示、公开频道提示）、ST 邀请链接的完整网页流程、真实网络、Linux 与机械硬盘上的迁移速度、生产规模之外的数据量。

## 2026-11-19：0.5.5 → 0.8.0 用户迁移（测试服务器 + 安卓真机）

测试节点 x.most.red（Ubuntu、Node 24.20.0）用独立数据目录部署 `v0.5.5`（自身锁文件，`hypercore` 11.37.2）；原有测试实例停用、数据未动，测完恢复。手机 B：MIX 2S / Android 10，安装由 `v0.5.5` 标签源码构建的 APK（仅签名改为本机 debug 证书，以便原地升级到同签名的 0.8.0 包）。两台手机原装的「0.5.5」实为 0.5.5 之后的开发构建（已带 0.6.0 的设备证书），不能代表正式 0.5.5，未用于升级。

- 0.5.5 数据：线上 most.box（0.5.5）用 ST 格式邀请链接，客服（Chrome）与访客（Edge）在一个客服群与一个 26 位 v1 ID 的一对一频道中双向发消息，客服发图片与 3 MB 文件附件；手机 B 本机节点建频道 `miglocal` 发 2 条消息并发布 2 MB 文件，远程模式登录 x.most.red 在客服群发言并上传 1 MB 文件。
- 节点升级：按当时的 0.8.0 升级说明（现可通过 Git 历史查阅） 停机、同盘备份、原目录启动 0.8.0；2.2 s 可响应，3 个 holding 全部迁移为 `active`。
- 网页（节点自带 0.8.0 前端，同一邀请身份）：两身份迁移到 v2 地址，文件归属与两个频道成员随之转移；旧消息全部可见并带「未签名」，加入事件不再显示，旧附件为 `most://` 文本；客服群为 `public`、一对一为 `legacy`（私有）；新消息与新附件实时双向，签名消息不带标记。邀请用户看不到频道 ID 与公开提示（与 0.7.0 相同，升级文档已更正）。
- 手机 B 原地升级到 0.8.0：本机频道旧消息带「未签名」保留，本机文件迁移后做种；设备授权选项与说明显示正常。
- 真实网络：服务器上全新 0.8.0 节点只凭 CID 从手机 B 下载 2 MB 文件 7.2 s，SHA-256 与原文件一致；手机 B 凭 CID 从服务器下载已迁移的 3 MB 附件约 15 s，校验通过并做种。
- 发现并修复（本轮提交）：
  - 移动端频道名显示为 64 位公开 ID，「复制/分享频道」也给出该 ID，朋友无法凭它加入（自 0.7.0）。改为显示与分享用户输入的名字或 v1 ID；私有凭证只用于分享、不作标题。
  - 0.5.5 远程模式用户升级后 App 先回到本机节点，在本机模式下登录不会签署旧账号迁移，连接远程节点后其文件与频道仍留在旧地址。改为登录时（当前为远程或有远程节点历史）签署迁移批准并随身份保存，每次激活远程节点先发送（节点幂等）再切换，避免频道列表在迁移前加载为空。实测修复后手机账号的文件与成员身份转到新地址，频道立即可见。
- 代价：MIX 2S 上带迁移批准的登录约 67 s（v1 PBKDF2 为纯 JS 同步计算，远程模式登录自 0.7.0 起即如此）；纯本机用户跳过。后续可移到 Bare 原生层。
- 未验证：正式签名 APK 的覆盖升级（签名由 CI 持有）、iOS、生产节点、most.box 域名下浏览器保留旧身份时的路径（本轮网页在新域名，邀请链接按 uid 重新派生，路径相同）。

## 2026-11-19：网页同域名 0.5.5 → 0.8.0 升级（保留浏览器旧数据）

x.most.red 用新数据目录与邀请码部署 `v0.5.5` 节点并由它托管 `v0.5.5` 网页（同一 https 域名），升级时节点与网页一起换成 0.8.0，浏览器中 0.5.5 写下的本地数据保留（测试前已清空该域名下上一轮的测试数据）。

- 0.5.5：Chrome 经 ST 邀请链接进入（客服群 + 26 位 v1 一对一），发消息与附件；Edge 经「连接节点」填地址与邀请码、用户名密码登录（两步：预览地址后确认），加入客服群发消息。Edge 策略禁止自动化选择文件，密码用户未上传附件。
- 升级：节点 0.8.0 在原目录启动，附件 holding 迁移为 `active`。
- 密码用户从收藏直接打开 `/chat/`：0.8.0 丢弃旧身份（`mostbox_identity` 被删，节点地址与邀请码保留），列表为空且**无重新登录提示**；点「加入聊天」出现登录框（含 4 小时 / 1 天 / 30 天），同一用户名密码登录后自动迁移：频道成员由 v1 地址换为 v2，旧消息 3 条带「未签名」，频道详情显示频道 ID 与公开频道提示，新消息双向实时。
- 邀请用户从收藏直接打开 `/chat/`：同样为空列表（无密码，只能经邀请链接回来）；重新打开邀请链接后迁移成功，文件归属与成员转到 v2，旧消息与附件文本可见，新消息双向实时。
- 结论：同域名保留旧数据时迁移正常；用户需要重新登录或重新打开邀请链接，页面不提示（已写入升级文档）。测试后两浏览器该域名的本地数据已清除，x.most.red 恢复原测试实例。

## 当前未完成

- 协议 v2 聊天签名：桌面与移动端均已接入客户端签名的消息、成员资料和在线状态；桌面节点已接入语音签名与会话定向投递，移动核心按决定忽略语音帧（见 `protocol/v2/voice.md`）。统一迁移的核对见上文 A5。
- 2026-11-18 合入 `pre` 前的原地升级演练（Windows，`ba00af1` → `58b3d2a`，合成账号，禁用 P2P）：旧版写入一条已确认文本和一个文件，停机后用候选版打开同一数据目录。候选 Web 客户端的凭据派生和签名代码通过 HTTP 鉴权；`POST /api/user/migrate` 迁移了 1 个资料、1 个频道、1 个文件。按旧 CID 下载后字节一致，重算仍为 `bafkreihndvhn3h2q6b76lfrzjtl6g774o33zedwz4nq5fp5wmptrtrht2i`。**旧频道历史不可见**：升级前可读到测试文本，升级后历史接口返回 200、0 条；这不证明旧块已被删除。两个账号在同一候选引擎上可互读新签名文本。旧历史的发布决策见 `protocol/v2/channel-keys.md` §7。
- 同日只读核对测试服务器在用节点（发行目录 `pre-2023b27`）：OpenAPI 未列账号迁移接口，消息路由要求旧的 `content` 字段，不接受候选客户端只传 `signed` 的请求体。未在该服务上写入测试数据。候选 Expo Web 已导出，浏览器端完整登录未验收。
- 同一候选的 arm64 APK（0.6.0 / 600，SHA-256 `7312678f2607b314e464b41807e3835e7835d7998aad41794daf3185d827d638`）在 MIX 2S / Android 10 安装、冷启动成功。手机通过 ADB USB 转发连接隔离候选节点，用旧测试凭据登录后进入迁移频道；发送前历史为空。另一账号在同一节点读到手机新发的消息并回复，手机重新进入频道后读到回信。未据此认定实时推送、跨节点 P2P、音频或公网路径通过。
- 同次真机检查：登录迁移后首次打开文件库显示为空；重启并手动重新连接远程节点后，节点页显示 1 个远程文件。独立客户端用同一账号从 API 列出并下载 `fixture.txt`（24 字节），字节及重算 CID 与升级前一致。手机内打开文件内容尚未验证。
- 2026-11-18 修复复测（代码提交 `48c6083`）：用 `pre@ba00af1` 写入独立的旧账号、消息和 24 B 文件，正常关闭后在同一临时目录升级。MIX 2S / Android 10 经 USB 转发、Expo Web 生产构建经本机回环分别使用不同样本登录，均在频道内看到带「旧消息 · 未签名 · 仅本节点可读」标识的旧文本，首次进入文件库即可看到 `fixture.txt`，无需重连。手机详情页 CID 与原值一致；打开后进入系统应用选择器，未验证外部阅读器。真机行为复测包 SHA-256：`9278094779118286f25463fc45dd746ba11fef3396c23763a5a4b2f50958dc79`（提交前构建；随后只调整了归档消息的位置标识，不将该包记为最终发行包）。
- Windows 与测试服务器 Linux 独立目录的桌面集成回归曾验证账号迁移、重启、原成员可读、新成员不可读和旧 writer 不进入公开列表；移动内置节点另有相同存储格式的迁移回归。旧账号迁移现已移除，当前仅重放旧历史相关回归：`node --test server/tests/integration/localChannelArchive.test.js server/tests/unit/channelMetadata.test.js`、`node --test --test-name-pattern "reads v1 text from local storage" app/backend/mobile-core.test.mjs`。本轮未验证公网语音、生产服务升级或生产备份恢复；当时切换顺序可通过 Git 历史中的 README 查阅。

- 聊天剩余：跨机器真实网络与真实链路故障；`kill -9`、移动核心参与和进程间网络分区已由 2026-12-02 网络混沌覆盖（本地 testnet）。
- F5 剩余：网络切换；蜂窝已在 2026-12-07 真机测试（见文首）；real-wifi 首轮“有 peer 但 0 字节”很可能是移动端 30 s 找种子时限所致（2026-12-07 已改为 60 s）；2026-12-10 Wi-Fi 复测 30/30 未再出现（见文首），重装后第一轮未单独复测。
- Android 后台：当前运行库的连续息屏、无充电、系统清理、移除任务、通知权限拒绝和 Android 15/16 超时回调。既有 MIUI 自动清理失败仍是有效边界。
- iOS：按当前代码生成签名真机包，重新覆盖聊天、附件、本机/远程节点和生命周期；bundle 通过不能代替真机。
- 跨进程发送恢复：当前 UI 的失败发送尝试 ID 只在本次运行保留，不承诺进程重启后恢复未确认消息。
- 商店适配：两个商店版的功能边界、最终签名、隐私/SDK 申报、审核和大陆备案尚未完成，不将历史检查表当作通过证明。

## 证据位置与包身份

以下为原记录指向的本地证据位置，不保证它们已进入 Git 或始终存在；复用时应先检查文件和哈希。

- 生产与文件修复：`docs/qa/2026-10-07/`、`docs/qa/2026-10-08/`、`docs/qa/2026-10-09/android-physical/`。大文件记录包括 `network-256-handoff.json`、`network-2112-handoff.json` 和 `network-2112-cut10-handoff.json`。
- 10 月 14 日移动交互：`.codex-logs/overnight-2026-10-14/`、`.codex-logs/mobile-followup-2026-10-14/`。
- Wi-Fi 连续息屏：`.codex-logs/background-screen-result.json`、`.codex-logs/background-power.jsonl` 与 `verify-screen-35m.json`；以真实电源状态记录确认息屏，不使用旧脚本不匹配的字段。
- 双 Android 与蜂窝后台：`.codex-logs/two-android-2026-10-14/`，包括 `background-60m.json`、`verify-cellular-sleep-{2,30,60}m.json`、`verify-latest-a-handoff.json`。
- 双机最终内部 APK 的历史 SHA-256：`d548d6ca3bf5cf1841ac6e74536ab8519129990a7150ed01a5ac228ed068861e`；版本 `0.5.3 / 503`。`app/dist/mostbox-android-0.5.3-release.apk` 会被后续构建覆盖，应核对实际文件，不按文件名认定是同一包。

原分批日志中的自动化检查曾通过，测试数量随开发变化；当前应使用[验收指南](acceptance.md)中的命令重新执行，而不是沿用历史数量。新的验证结果更新本页并标注候选提交、日期、设备、网络与证据，不再建立重复的夜间流水账文档。

## 2026-11-18 scrypt 参数测量记录

以下记录从原协议提案移入，保留失败结果与参数取值依据。它们是当时的测量摘要，未补造提交号、原始日志或包哈希，不能替代完整真机验收证据。

测量方法（2026-11-18 起可用）：

- 真机：安装开发版（`npx expo run:android`），打开「节点 → 诊断详情」，点「scrypt 基准测试」。依次测 N=2^14 至 2^17，每档两次，取中位数；单次超过 15 秒或出错（例如内存不足）即停止加档。结果可选中复制。
- 桌面基线：在 `app/` 下运行 `npm run benchmark:scrypt`。2026-11-18 在 i5-12490F、Node 26 上：2^14 约 45 ms，2^15 约 81 ms，2^16 约 165 ms，2^17 约 325 ms。ethers 的 scrypt 是纯 JS，手机上的 Hermes 会慢很多，所以只能参考，不能用来定参数。
- 2026-11-18 真机实测（小米 MIX 2S，骁龙 845，6 GB，Android 10；release 构建、Hermes、ethers 纯 JS scrypt）：2^14 约 4.7 s，2^15 约 9.4 s，2^16 约 18.6 s；2^16 超过 15 秒后停止，2^17 未测。**没有任何一档能在 3 秒内完成**，比桌面慢约 100 倍。另外，计算期间 JS 线程被占满，界面完全不刷新、不响应点击。
- 当时失败结论：Hermes 纯 JS 路径无法满足 3 秒目标，后续改用 Bare 原生路径，结果如下。
- 2026-11-18 同一台手机改用 Bare 后端里的原生 libsodium（选项 A）：2^14 约 72 ms，2^15 约 123 ms，2^16 约 251 ms，2^17 约 524 ms，2^18 约 1078 ms（每档两次，中位数）。比 Hermes 纯 JS 快约 35 倍；计算在 Bare 线程里进行，界面不卡。
- libsodium 高层接口 `crypto_pwhash_scryptsalsa208sha256` 取 `opslimit = 32·N`、`memlimit = 2048·N` 时，结果与标准 scrypt(N, r=8, p=1) 逐字节一致（桌面 Node 上对 2^13–2^18 逐档比对，`opslimit` 少 1 即降一档），实现见 `app/backend/scrypt-native.mjs` 及其测试。
- 同一台手机的浏览器（Web 版的实际路径：ethers 纯 JS，由 `app/scripts/scrypt-benchmark-web.mjs` 打包同一测量模块，手机经 `adb reverse` 访问）：Chrome 151 为 2^14 约 168 ms、2^15 约 262 ms、2^16 约 511 ms、2^17 约 1033 ms；MIUI 浏览器 20.29（Chromium 135）为 180 / 256 / 532 / 1076 ms。V8 有 JIT，比 Hermes 快约 18 倍。计算期间页面不响应约 1 秒。
- 取值：**N = 2^17**。最慢的路径（手机浏览器）约 1.1 s、128 MiB，在 3 秒目标内并为更弱的手机留出余量；2^18 在手机 App 原生路径约 1.1 s，但浏览器预计约 2.1 s、要 256 MiB，余量不足。
- 实现：`app/src/devtools/scryptBenchmark.ts`（测量逻辑，手机与桌面共用）、`app/src/devtools/ScryptBenchmarkPanel.tsx`（仅 `__DEV__` 构建显示）。
