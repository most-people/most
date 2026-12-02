# 连接路径逐连接记录（设计稿）

状态：设计稿，2026-12-02，未实现。负责人决定先写设计稿（2026-12-02）。对应 AGENTS.md「证据要求」中的连接路径（直连 / 打洞 / 中继）与「用户可见状态」中的连接路径，以及[验证状态](validation-status.md)里 F5 和中继两行的缺口“未逐连接记录路径”。

## 1. 问题

现有 F5 证据按拓扑推断路径：netns 中 `lan` 当作直连、`cone` 当作打洞、`symmetric` 当作中继。验收要求“不能仅凭拓扑推断路径”（[公共协议独立性验收](acceptance.md#公共协议独立性验收) P2 第 4 步），用户界面也要显示连接路径。

难点在于上游不公开这部分信息：

- Hyperswarm 交给应用的是 `NoiseSecretStream`，它的 `rawStream`（UDX 流）只有当前的 `remoteHost` / `remotePort`。
- 路径由 HyperDHT 内部决定（`lib/connect.js` 客户端、`lib/server.js` 服务端）：对方防火墙为 OPEN 时直连；同一公网地址时走局域网地址；否则 `Holepuncher` 打洞；配置 `relayThrough` 时先经盲中继配对，打洞成功后用 `rawStream.changeRemote()` 切到直连地址。`relayPaired`、`puncher.connected` 等状态都挂在内部握手对象上，连接建立后不再可达。
- `dht.stats.punches`、`dht.stats.relaying` 是全局计数，多个连接并发时无法对应到具体连接。
- 同一连接的路径会变化：先中继、后打洞成功。只记录建立时刻会漏掉切换。

版本：桌面 `hyperdht@6.29.6`、`udx-native@1.19.2`；移动 `hyperdht@6.32.0`、`udx-native@1.20.7`。两端都要覆盖。

## 2. 目标与非目标

目标：

- 每条 Hyperswarm 连接有一个路径值，取值见第 3 节；路径切换时记录切换。
- 节点日志、`/api/node/status`（桌面）与移动核心状态里可见；F5 实验日志（`scripts/relay-churn.js`）的每次下载记录实际用到的连接路径，汇总按路径分组。
- 判定只来自连接自身的事件，不由拓扑或运行条件反推。

非目标：

- 不改变线上字节和协议行为；不影响路径选择本身。
- 不记录对方 IP 到用户可见状态和证据日志（见第 6 节）。
- 不判断 NAT 类型；NAT 类型仍由实验环境标定。

## 3. 路径取值

| 值          | 含义                                                     | HyperDHT 中的判定点（客户端 / 服务端）                                                              |
| ----------- | -------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `open`      | 对方可直接访问，未打洞                                   | `connect.js` 中 `payload.firewall === OPEN` 分支（`stats.punches.open++` 处）；`server.js` 同名分支 |
| `lan`       | 双方公网地址相同，改用局域网地址直连                     | `connect.js` 中 `c.lan && relayed && clientAddress.host === serverAddress.host` 分支                |
| `holepunch` | 打洞成功后直连                                           | `Holepuncher` 的 `onconnect`（`stats.punches.consistent/random++` 处）                              |
| `relay`     | 经盲中继转发，尚未打洞成功                               | `relayPaired` 为真且 `rawStream` 已连接、`puncher` 未连接                                           |
| `unknown`   | 以上都未命中（如上游新增路径），如实记录，不归入任何一类 | ——                                                                                                  |

`relay → holepunch` 记为一次切换（时间、前后值），连接的最终路径与“曾经中继”分开统计。

## 4. 方案比较

### A. 仅凭远端地址推断（不改上游）

连接建立后读 `conn.rawStream.remoteHost:remotePort`：等于本机到中继公钥那条连接的远端地址即 `relay`；私有地址段为 `lan`；其余为“直连或打洞”。

- 优点：零补丁，升级上游无风险。
- 缺点：区分不了 `open` 与 `holepunch`，而这正是 F5 门槛按条件区分的两类；切换只能轮询；对端与中继在同一主机时误判。只能作为交叉校验。

### B. 运行时补丁标注路径（推荐，近期）

沿用现有 `scripts/patch-hyperswarm-runtime.mjs` 的做法：安装时对 `hyperdht/lib/connect.js`、`lib/server.js` 打精确字符串替换补丁，在第 3 节各判定点给 `encryptedSocket` 写入只读诊断字段并发事件：

```js
// 仅诊断，不改变任何分支走向
stream.mostPath = 'holepunch'
stream.emit('most-path', { path: 'holepunch', from: 'relay' })
```

- 补丁只赋值和发事件，不改控制流；按版本白名单（桌面 6.29.6、移动 6.32.0）应用，未知版本安装失败并提示重新核对，与 hyperswarm 补丁一致。
- `server.js` 中服务端在 `onsocket` 之前可能已经通过中继建立 `encryptedSocket`（见源码“Handles the case where onsocket is never called”注释），因此标注点要放在 `encryptedSocket` 创建处和 `onsocket` 两处。
- 补丁写入[连接](protocol/v2/connection.md) §1.1 的上游补丁表，注明“不影响线上字节，独立实现不需要”。
- 回归：补丁单测（源码替换命中、版本白名单）+ 第 5 节的路径实验。

### C. 向上游提交 PR（长期）

向 HyperDHT 提议在 `NoiseSecretStream` 上公开连接路径（或 `connection-path` 事件）。合入并发布后删除方案 B 的补丁。不阻塞近期工作，也不能假设一定被接受。

**建议**：实现 B，并用 A 做交叉校验（`relay` 两种判定必须一致，`lan` 在私有地址时一致）；同时提交 C。

## 5. 接入点与验证

接入：

1. 桌面 `server/src/index.js` 与移动 `app/backend/mobile-core.mjs` 在 swarm `connection` 事件里读取 `mostPath`，订阅 `most-path` 切换；连接表增加 `path`、`pathChanges`。
2. 节点日志记录 `{ peer: 公钥前 8 位, topicKind: channel|file|ping, path, from? }`。
3. `/api/node/status` 的连接列表与 Web 管理台、App「节点 → 诊断」显示路径（i18n 文案键，不内联样式）。
4. `scripts/relay-churn.js`：下载完成时记录给出数据的连接路径；`--summarize` 按路径输出成功率与发现时间，并单列“曾中继后打洞”的次数。

验证（先提交实验设计、再跑，结果不改口径）：

| 条件                               | 期望路径                         | 判定                                                          |
| ---------------------------------- | -------------------------------- | ------------------------------------------------------------- |
| loopback testnet                   | `open` 或 `lan`                  | 全部连接非 `unknown`，与方案 A 不矛盾                         |
| netns `lan`                        | `lan` / `open`                   | 同上                                                          |
| netns `cone`                       | `holepunch`                      | 期望值占比记录在报告中；出现 `relay` 要逐条解释（如打洞超时） |
| netns `symmetric` + 中继           | `relay`                          | 方案 A 与 B 一致                                              |
| netns `mixed`（锥形 ↔ 对称）+ 中继 | `holepunch` 或 `relay`，可能切换 | 记录切换次数                                                  |
| 真实网络（Wi-Fi、蜂窝、跨网）      | 不预设                           | 只报告分布，不设门槛                                          |

路径分布本身不设通过门槛；它是 F5 证据的标注，F5 门槛不变。

## 6. 隐私

- 路径值和公钥前缀进入日志和状态，对方 IP 不进入用户可见状态和提交到仓库的证据。
- 方案 A 交叉校验需要比较地址，只在内存中比较，不写日志。
- 若以后在管理台显示对端地址，须另行评估并更新 `PRIVACY.md`。

## 7. 待决定

- 是否接受对 `hyperdht` 再加一个运行时补丁（方案 B）。不接受时，只能先上方案 A 的粗分类（`relay` / `lan` / “直连或打洞”），F5 的打洞与直连仍无法区分。
- 是否以项目名义向上游提交方案 C 的 PR。
