## AI 行为准则

- 默认使用中文回复。
- 编码前先明确目标、成功标准、已知约束和关键假设；不确定时说明歧义并提问。
- 简单优先、精准修改：只实现当前需求，只改直接相关的代码，不顺手重构或改变无关行为。
- 多步任务先写简短计划并说明每步如何验证；完成后运行最小必要检查，说明已验证内容、未验证风险和原因。
- 浏览器控制（Expo Web / 管理台验证、截图、表单、UI 调试）一律使用 `browser-skill`。

---

# Most.Box

以去中心化聊天为核心、文件传输为辅的 P2P 工具：用户加入频道交换消息，也可发布文件得到 `most://` 分享链接；下载完成者默认继续做种，像 BitTorrent 一样传播。不是云盘、备份或付费存储，不承诺端到端加密、无服务器或永久在线。对外定位 **MostBox · 去中心化聊天与文件传输**。

**最高目标**：成为能脱离创始人长期存在的公共协议——第三方可依公开材料独立实现兼容节点并接替基础设施与维护；官方服务不可用时已有群体仍能通信、新节点仍能加入。这是待验收目标，不代表已达成。详见 `docs/decentralization-plan.md`。

Web3 工具箱和以太坊钱包是独立工具，不参与聊天、文件传输或做种主流程；不要把钱包作为文件分享前置条件。

## 文档入口

当前事实来源是代码、`README.md`（英文首页）、`README.zh-CN.md`（完整中文说明）和 `docs/`（入口 `docs/README.md`）。

| 需求                         | 阅读                                                             |
| ---------------------------- | ---------------------------------------------------------------- |
| 群聊规则                     | `docs/chat-model.md`                                             |
| 身份、群入口与数据保管       | `docs/data-custody-design.md`                                    |
| 新用户、本地验收和 MVP 回归  | `docs/acceptance.md`                                             |
| 已有证据和未覆盖项           | `docs/validation-status.md`                                      |
| 公共协议目标、独立实现与交接 | `docs/decentralization-plan.md`、`docs/protocol/README.md`       |
| 客户端与发行范围             | `docs/roadmap.md`                                                |
| Android / iOS                | `docs/mobile-android-alpha.md`、`docs/mobile-ios-feasibility.md` |
| 发版流程与版本同步           | `README.zh-CN.md` 的 CI/CD 小节（发版前必读）                    |

官网、上架、备案与公司资质在私有仓库 `most-people/most.people`（本机通常为同级目录）。本仓库公开：不要复制公司证件、账号 ID、联系电话、订单号或审核往来，只引用文档路径。

## 产品约束

- 群内只有普通用户，只用一个产品 `channelId` 标识并加入群，历史平权；节点运维和管理台授权独立于群权限。现行 v2 线上 `channelId` 是内部派生值，产品 `channelId` 对应输入 `handle`。
- “备份就是设备”：不提供账号备份文件，同账号设备登录即同步。
- 文字历史全部同步保存，界面分页读取（默认每页 100 条），不截断。空间不足如实提示，不静默删数据或误报保存成功。
- 收到回执、本地屏蔽完善暂不开发。
- 先做全功能版，再适配海外与中国大陆商店版；三版共享代码与协议核心，不复制业务工程。中国大陆包名 / Bundle ID 为 `most.people`（`inkbox` profile）。

## 当前 MVP 口径

首版优先验证两个相互连接的闭环，聊天第一、文件第二：

```
频道
  → 创建或加入 P2P 频道
  → 客户端签名的消息在在线节点间同步
  → 聊天附件使用 most:// 链接并按 CID 校验

CID
  → most:// 分享链接
  → 发布者按 CID 的文件 topic 做种
  → 下载者凭链接下载并重算 CID 校验
  → 下载者默认持续做种
  → 发布者退出后，只要还有下载者在线即可继续传播
```

每条结论都要有失败模型、可检查的不变量、分布式统计、独立预言机和可复现的原始证据。执行方式见 `docs/acceptance.md` 的「MVP 深度验收」。

失败模型（验收必须覆盖）：

- 对端：正常、发错字节、截断、极慢、谎报大小。
- 网络：同局域网、跨 NAT 打洞、经中继、丢包与抖动、网络切换。
- 进程：任一持久化写入点被 kill -9；移动端被系统清理。
- 流失：在线种子数 1、2、5，节点按记录的随机种子上下线。

文件接力不变量：

- F1 只有重算 UnixFS CID v1 与链接一致的内容才会保存、记录 holding、join topic；应用/daemon 重启后自动重新 join。
- F2 发送坏数据的 peer 永远不能让下载者做种错误内容。MVP 接受“整文件下载后校验”：单个坏 peer 单次尝试的代价上界为该 peer 声明的文件大小（且不超过 `maxFileSizeBytes`），超出即中止；校验失败后临时文件清理、不记 holding、不报告本地已有。不做边下载边校验（属于协议变更）。坏 peer 被跳过后继续尝试其他种子，见 `docs/cid-drive-protocol.md`。
- F3 任意崩溃点重启后，holding、`published-files.json` 与 Hyperdrive `/<cid>` 实际可读性一致；不一致时以 CID 可读为准自愈或报错，不误报“已有”。
- F4 根项目、移动端与 kubo/Helia 对同一黄金样本集给出相同 CID（含 0B、块边界 ±1、2/4/10GiB 编码边界）。
- F5 发布者退出后，只要至少 1 个下载者在线做种，新节点可完成下载并校验。

聊天不变量：

- C1 已确认消息不丢；C2 不重复；C3 同一发送者顺序保持。
- C4 分区恢复后，在线成员最终收敛到同一消息集合。
- C5 明确并测试“其他成员全部离线时可读到的历史”边界。

量化门槛（2026-11-15 确定；先提交、再测试，结果不得事后改口径）：

- 本地模拟网络接力（`hyperdht/testnet` + NAT/丢包模拟，小文件）：每种网络条件 ≥300 次。同网与打洞成功率 ≥99%，发现时间 P95 同网 ≤10s、打洞 ≤30s；中继成功率 ≥95%，发现时间 P95 ≤60s（界面提示“暂未发现在线种子”的时限）。
- 流失场景：只统计下载全程至少有 1 个种子在线的尝试，门槛同上。
- 真机/真实网络接力：每种条件（Wi-Fi、蜂窝、跨网）≥30 次，成功率 ≥90%，报告 P50/P95，不设时间门槛。
- 聊天：随机断连/分区/重启注入 ≥100 轮，C1–C4 零违例；分区恢复后收敛时间 P95 ≤30s。
- 变异测试：CID 计算与下载校验、holding 恢复、`most://` 解析三条路径合计变异得分 ≥85%。得分 =（杀死 + 超时）/（变异体总数 − 已列明的等价变异）；等价变异（改了也不改变任何可观察行为的变异）逐条记入 `scripts/mutation/equivalent-mutants.json` 并写明理由，其余存活一律计入分母，由 `npm run test:mutation:score` 计算（2026-12-24 创始人确定此计分方式）。比较下载 CID 与链接 CID 的判断，其变异体必须 100% 被杀死。

证据要求：每次结论附提交号、包 SHA-256、设备/OS、NAT 类型与连接路径（直连/打洞/中继）、随机种子、原始事件日志；一条命令可在干净环境从原始日志重算统计。隐私事实写明：知道 CID 的人可经 DHT 枚举做种者 IP。

用户可见状态：本机正在做种的 CID、文件大小、topic join 状态、连接路径和基础日志。

## 协议不变量

- `most://<cid>?filename=...` 是原生分享链接，不改成 `magnet:`，不做双格式。CID 即权限，链接泄露不是漏洞。
- CID 是唯一内容身份：发布、做种 topic、Hyperdrive key、下载发现、本地已有判断、预览/打开和完整性校验都以 CID 为准；文件名、路径和 metadata 只服务展示与保存路径。
- 不承诺永久保存或离线可用。发布和下载成功后固定自动做种，不提供关闭开关、同时做种上限或应用层限速。
- 文件模型是完整副本：不分片、不做纠删码。
- 文件 topic 为 `H("topic/file", cid.multihash.digest)`（`docs/protocol/v2/file-privacy.md` §3），不得改回摘要或另换规则。
- Hyperdrive 只存文件内容，key 固定为 `/<cid>`。每个节点只做种自己的 CID drive，drive 名为 `MAC(节点密钥, "cid-drive/name", topic)`；下载者经 `most-cid-drive/3` 发送带证明的 `want`，证明有效才回 driveKey。不要恢复共享密钥 drive，记录中的 `topic`、`driveName` 一律现算。见 `docs/protocol/v2/file-privacy.md`、`docs/cid-drive-protocol.md`。
- 用户文件列表由 `published-files.json` 维护，做种持有记录由 `node-holdings.json` 维护。
- 不实现上链存储、智能合约、支付、质押、订单、赏金、fraud proof、Treasury 或云端下单。

## 协议演进

- 现行实现以 `docs/protocol/v2/` 为准。1.0.0 之前处于早期，允许不兼容升级，不默认维护旧协议分支、双写或历史数据迁移；不因此擅自删除用户数据。
- 自 1.0.0 起冻结当时的现行协议：`most://` 链接、topic 派生、密钥派生、签名格式、帧格式、条目格式只增不改，新能力用 `features` 协商，旧节点须能继续聊天和传文件；标为草案的协议（如 `most-gomoku/1`）除外。只能破坏兼容才能修的严重安全漏洞须先请示创始人。见 `docs/decentralization-plan.md`「协议兼容与冻结策略」。
- 每次协议变更同步规范、测试向量、参考客户端与独立实现验收范围；不兼容内容用明确版本或新标签/topic 区分。新派生用途与标签登记到规范。
- 同版本内按会话 `features` 协商可选能力，`sig1` 必选；版本隔离、签名验证、CID 校验和权限边界不放宽。
- 独立实现可复用公开上游协议库，但不能仅封装或复制本仓库生产核心；桌面与移动双端互通不替代第三方独立实现验收。
- 协议不得依赖官方认证、官方域名或作者私钥。

## 技术栈

- 前端：React 19、Vite、TanStack Start（static prerender）+ Router、TypeScript、Zustand、Lucide React
- 后端：Hono、`@hono/node-server`、WebSocket；P2P：Hyperswarm 4.x、Hyperdrive 13.x、Corestore 7.x
- 桌面：Electron 45；移动：Expo 57、React Native 0.86、react-native-bare-kit / Bare Worklet
- 测试：Node.js built-in test runner；Node.js >= 24

## 核心实现约束

- CID 使用 UnixFS CID v1（`server/src/core/cid.js`），参数 `cidVersion: 1`、`rawLeaves: true`、`wrapWithDirectory: false`。`ipfs-unixfs-importer@17.1.1` 与 `ipfs-unixfs@13.1.2` 两端固定同版本，升级须同步两端并先跑 CID 黄金样本测试。
- 下载只接受精确的 `/<cid>`；完成后必须重算 CID，一致才保存、写入 Hyperdrive、记录 holding 并做种。
- “本地已有”必须确认本机可按 `/<cid>` 读到内容，metadata、文件名或路径匹配不算。
- 节点配置保留 `maxFileSizeBytes`、`capacityBytes` 和数据目录。
- 稳定入口是 HTTP API + WebSocket + OpenAPI；Web 管理台给人用；薄 CLI 只做安装、启动、诊断。

## P2P / 聊天注意点

以下均来自真实网络实测，本机 testnet 测不出，不要改回：

- Hyperswarm 4.x 中 `conn` 直接作为流使用，不要调用 `conn.openStream()`。
- Channel append 监听用 `lastCoreLength` 只处理新消息。双方都拥有频道时，通过 `store.namespace(\`channel-${name}\`).replicate(conn)` 复制。
- WebSocket 订阅要等 `peerId` 就绪；未就绪时暂存频道名，随后补发。
- 下载等待来源时两端每 `TOPIC_LOOKUP_INTERVAL`（5s）调用 `discovery.refresh()`（Hyperswarm 自身每 10 分钟才重查），不要删除。
- 频道加入后的计划重查分两个 topic：聊天 topic 到有聊天连接为止，复制 topic 到频道 core 有复制对端为止；每次重查用 `freshLookup`，swarm `maxParallel` 为 16。见 `docs/protocol/v2/discovery.md` §4。
- 读频道历史只用 `core.get(i, { wait: false })`，缺块即停；远端频道 core 打开时 `core.download({ start: 0, end: -1 })`，否则作者离线时会挂起（`channelPartialCore.test.js`）。
- 代码中不写入任何默认中继地址或公钥；中继只由节点配置 `relayPublicKey` 指定，默认空。改中继行为时核对 `PRIVACY.md`。

## 常用命令

```bash
npm start              # 前端，端口 2020
npm run server         # 后端，默认端口 1976
npm run serve          # 构建并由后端 serve
npm test
npm run test:unit
npm run test:protocol
npm run lint
npm run format

cd app && npm install && npm start   # 移动端；npm test / npm run build
```

## 验证策略

- 改 CID、发布、下载、链接解析、P2P pull：先跑 `npm run test:protocol`。
- 改后端核心：跑相关 `node --test server/tests/...`，范围大时跑 `npm test`。
- 改前端：跑 `npm run typecheck`、`npm run typecheck:strict-router`、`npm run lint`，必要时启动前后端手动验证。
- 涉及 MVP 主线时，以“发布者退出后，下载者种子仍可继续传播并校验”为最高验收场景；涉及协议独立性时，按 `docs/acceptance.md`「公共协议独立性验收」。
- 发版时 Android 子包版本和 Expo 可见版本必须随根包版本一起更新。

## 代码约定

- ESM，本地导入带 `.js` 扩展名；2 空格缩进、单引号、不写分号。提交前必须运行 `npm run format`。
- 命名：组件/类 `PascalCase`，函数/变量 `camelCase`，常量 `UPPER_SNAKE_CASE`，私有字段 `#field`。TypeScript 避免 `any`，Props 命名 `{ComponentName}Props`。
- 路由：`src/routes/**/index.tsx` 只做路由注册与关键配置；页面组件放同目录 `index.lazy.tsx`，从 `src/features/**` 引入。
- 全局状态在 `src/stores/useAppStore.ts`，组件通过 action 修改。
- i18n 文案按域放在 `src/lib/i18n/messages/*.ts`，业务代码通过 `MessageKey` 使用，不直接写中文 UI 文案。
- 错误类在 `server/src/utils/errors.js`；P2P 网络噪声错误可静默。
- 测试用 `node:test` + `node:assert`，文件名 `*.test.js`。
- 移动核心引用的 `app/` 之外的文件只能导入 `node:` 内置模块和相对路径（`app/scripts/shared-imports.test.mjs` 检查）。

## 前端样式

- 只用 CSS class，禁止内联 `style={{}}`。全局变量与基础类在 `src/styles/globals.css`，页面样式放 `src/styles/{模块}.css`。
- 按钮和输入框复用 `.btn` / `.input` 及其变体。图标用 `lucide-react`，自定义图标放 `src/components/icons/`。
- `ModalOverlay` 是唯一弹窗玻璃容器；弹窗 CSS 不重复定义容器的尺寸、背景、模糊、边框、阴影、圆角。

## 关键入口

- 前端：`src/features/chat/ChatPage.tsx`、`src/features/files/AppPage.tsx`、`src/features/admin/AdminPage.tsx`、`src/features/web3/Web3Page.tsx`
- 后端：`server/index.js`（daemon）、`server/src/http/app.js`（路由）、`server/src/index.js`（核心引擎）、`server/src/node/config.js`（做种配置）、`server/src/config.js`
- 工具：`server/src/utils/`（钱包、安全、用户身份、头像）
- Electron：`electron/main.js`、`electron/preload.cjs`；移动端：`app/`
