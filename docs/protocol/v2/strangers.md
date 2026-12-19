# 陌生人随机聊天（草案）

> **状态：草案。** 桌面参考实现已有 MVP（2026-12-18，见 §8），测试向量见 [vectors/v2/strangers.json](../vectors/v2/strangers.json)。只有桌面实现，未经第三方实现或评审，独立实现无需支持。

两个互不认识的用户一键进入公共大厅，被随机配成一对，进行匿名、纯文字的一对一聊天；任一方点“下一个”或断开即结束，消息不保存。

范围（2026-12-18 负责人决定）：

- 只进全功能版（桌面 / 网页）；海外商店版与中国大陆商店版（`inkbox` profile）不提供。移动核心不实现。
- 只做全局随机匹配，不做地区与兴趣标签。
- 入口为独立网页页面，与聊天频道、文件和钱包流程互不依赖。
- 本文只定义 MVP。

派生原语见 [版本与信封](envelope.md) §3，上游协议栈见 [连接](connection.md) §1。

## 1. 与频道聊天的区别

| 项目   | 频道聊天（[chat.md](chat.md)）     | 陌生人聊天（本文）                     |
| ------ | ---------------------------------- | -------------------------------------- |
| 身份   | 账号设备证书签名，节点公钥长期不变 | 每次匹配用新的随机临时密钥，无账号身份 |
| 历史   | 全部同步保存，可分页读取           | 只在内存中，会话结束即丢弃             |
| 参与者 | 群内多人                           | 恰好两人                               |
| 不变量 | C1–C5                              | 不适用；见 §6                          |
| 发现   | 由群加入值派生的私有 topic         | 所有人共用一个公开大厅 topic           |

## 2. 临时 swarm

每次进入大厅（首次“开始”以及每次“下一个”），节点都新建一个**独立的 Hyperswarm 实例**：

```
keyPair = crypto_sign_keypair()      // 随机 ed25519，不由节点种子派生，不落盘
```

- 不复用文件 swarm 或聊天 swarm（[连接](connection.md) §2）：那两者的公钥长期不变，会让陌生人跨会话认出同一设备，也会把长期公钥暴露在公开大厅中。
- 引导节点与长期 swarm 相同（[发现](discovery.md) §1）；节点配置了 `relayPublicKey` 时同样作为 `relayThrough` 传入。
- 本地参数：`maxPeers: 16`，`firewall: () => false`，`connectionKeepAlive: 5000`。
- 会话结束（§4.4）或用户离开页面时销毁整个实例，密钥随之丢弃。下一次匹配换新密钥，两次会话之间在协议层不可关联。

## 3. 大厅

```
lobbyTopic = H("strangers/lobby")
```

无额外输入。等待匹配的节点以 server/client 双模式加入 `lobbyTopic`，并按 `freshLookup` 每 5 秒重查一次（与配对相同，见 [发现](discovery.md) §4），直到匹配成功或用户取消。大厅中每条连接都打开 `most-strangers/1` 通道（§4）。

匹配成功后立即 `leave(lobbyTopic)` 并关闭除会话连接以外的全部连接。

### 3.1 向量

```text
lobbyTopic = 86c4800fd0e2aede984239d4eedbbf005c95d0d542f7147ff0542e556518129c
```

各帧的规范编码与文字边界样例见 [strangers.json](../vectors/v2/strangers.json)。

## 4. 通道与帧

`most-strangers/1` 是临时 swarm 连接上的 Protomux 通道，无握手负载，只有一种消息，编码为 compact-encoding `string`，内容是一个 UTF-8 JSON 对象。超过 4096 字节或不是合法 JSON 即关闭连接。每个对象都有 `type` 与 `version: 1`；`version` 不是 1 或 `type` 未知的帧忽略。

| type      | 字段                                   | 何时发送                      |
| --------- | -------------------------------------- | ----------------------------- |
| `propose` | `nonce`：32 位小写十六进制             | 大厅中，向一个空闲对端提议    |
| `accept`  | `nonce`：与收到的 `propose` 相同       | 接受提议                      |
| `decline` | `nonce`                                | 拒绝提议（忙或已有会话）      |
| `msg`     | `seq`：从 1 起的整数；`text`：消息正文 | 会话中                        |
| `bye`     | 无                                     | 主动结束会话（“下一个”/离开） |

发送方 JSON 键顺序为 `type, version, nonce, seq, text`（只写出现的键）；接收方不依赖键顺序。

### 4.1 节点状态

```
idle ──propose 发出──▶ proposing ──accept──▶ matched ──bye/断开──▶ ended
  ▲                       │
  └──decline / 5 s 超时───┘
idle ──收到 propose 并 accept──▶ matched
```

每个节点任意时刻至多有一个未决的 `propose`，至多一个会话。

### 4.2 提议

1. 处于 `idle` 的节点，每当连接集合变化或上一次提议失败后，等待 0–1000 ms 随机延迟，从当前已打开通道、且未在本轮拒绝过自己的连接中**均匀随机**选一条，发送 `propose`（`nonce` 为 16 字节随机数），进入 `proposing`。
2. 5 秒内未收到同 `nonce` 的 `accept` / `decline`，视为失败，回到 `idle`，本轮不再向该连接提议；之后若迟到的 `accept` 到达，回 `bye` 并关闭该连接。所有连接都在本轮拒绝或超时后，等 2 秒清空本轮记录重新开始。
3. 收到 `propose` 时：
   - 本节点 `idle`：回 `accept`，进入 `matched`。
   - 本节点 `proposing`，且未决提议正是发往**同一连接**（双方同时提议）：双方各自都会收到对方的 `propose`，据此直接进入 `matched`，不回 `accept`，也不再另发帧。需要区分先后时（例如界面显示谁发起），以临时公钥（`noise.publicKey` 与 `noise.remotePublicKey`）按字节序较小的一方为发起方，双方结论一致。
   - 其他情况（`proposing` 到别的连接、已 `matched`）：回 `decline`。
4. 发起方收到匹配的 `accept` 进入 `matched`；收到 `decline` 回到 `idle`，并在本轮不再向该连接提议。

本协议不使用中心协调者，不保证公平或最短等待；大厅人数少时可能多轮提议才成功。

### 4.3 会话

- 只有 `matched` 的那条连接上可以收发 `msg`；其他连接上的 `msg` 忽略。
- `text` 为非空 UTF-8 字符串，按 Unicode 码点计最多 1000 个；去掉首尾空白后为空、或超长的帧直接忽略，不关闭连接。
- `seq` 由发送方从 1 开始逐条加 1，仅用于界面去重与排序；收到不大于已见最大值的 `seq` 时丢弃。
- 文字按纯文本显示：不渲染 HTML / Markdown，不把链接做成可点击，不加载任何远端内容。MVP 不传文件、图片、`most://` 链接卡片和“正在输入”。
- 帧大小：1000 个码点的正文在 JSON 转义后仍可能超过 4096 字节（例如控制字符写成 `\u0001`，每个 6 字节）。发送方在编码后超过上限时拒绝发送，不消耗 `seq`；接收方按 §4 关闭超限连接。
- 限速：单个对端 10 秒内超过 30 帧，关闭连接并结束会话。

### 4.4 结束

以下任一情况会话结束，状态变为 `ended`：

- 收到 `bye`，或本端发出 `bye`；
- 会话连接关闭或出错（含 keepalive 超时）；
- 用户离开页面或关闭应用。

结束后立即销毁临时 swarm（§2）；消息仍在内存中留给页面显示，直到用户点“下一个”或离开时清空。用户点“下一个”时新建 swarm 重新进入大厅。不提供重连到同一陌生人的方式。

## 5. 安全与隐私边界

- **IP 可见**：任何人都能加入公开的 `lobbyTopic`，经 DHT 看到在线等待者的 IP；匹配成功的对方经直连看到本机 IP（经中继时看到中继）。界面须在“开始”前如实提示。
- **匿名只到协议层**：临时公钥不关联设备或账号，但对方仍可能通过 IP、时间、聊天内容认出你。
- **无审核、无封禁**：没有服务器，任何人无法替用户封禁他人。MVP 只提供本地“下一个”。不做本地屏蔽列表（换密钥后也无法识别同一人）。
- **年龄**：“开始聊天”按钮下一行提示仅限 18 岁以上、对方能看到 IP；点击开始即视为知悉，不另设勾选。
- **不保存**：消息不写入磁盘、日志或 HTTP 响应缓存；daemon 日志只记录匹配 / 结束事件，不记录正文和对方公钥。
- **加密**：两端之间由 Noise + secretstream 加密；不额外签名，因为没有需要证明的长期身份。
- **滥用者可占用大厅**：恶意节点可以大量连接并接受所有提议后立即沉默。MVP 接受这一风险，用户可点“下一个”。

## 6. 不变量（MVP 验收）

- S1 匹配成功的两端在同一条连接上，且各自只有这一个会话。
- S2 会话中的 `msg` 只来自该会话连接；大厅其他连接无法把消息注入会话。
- S3 用户点“下一个”或离开后，进程内不保留消息正文；数据目录始终没有因陌生人聊天新增的文件。
- S4 两次会话使用不同的临时公钥；长期文件 / 聊天 swarm 公钥从不出现在大厅中。
- S5 同时提议（§4.2 第 3 条）时双方得出同一匹配结果，不会一方 `matched` 而另一方仍在 `proposing`。

聊天 C1–C5 与文件 F1–F5 不适用于本功能。

## 7. 登记

- 新标签：`strangers/lobby`，已登记到 [版本与信封](envelope.md) §3.3。
- 新 Protomux 协议名：`most-strangers/1`。
- 向量：[vectors/v2/strangers.json](../vectors/v2/strangers.json)，含 `lobbyTopic`、各帧的规范编码与文字边界。由不导入实现的独立脚本 `node scripts/protocol-vectors/v2_strangers.mjs docs/protocol/vectors/v2/strangers.json`（只用 `node:crypto`）生成。

## 8. 参考实现（MVP，桌面）

- 核心状态机与帧编解码：`server/src/core/strangers.js`（只依赖 `node:` 内置和相对路径，以后移动端可复用）。单元测试 `server/tests/unit/strangers.test.js` 覆盖 §4.2 各分支、S1–S5、限速、畸形帧，并逐字节核对向量。
- daemon：`server/src/node/strangersSessions.js` 为每位已登录用户各开一个会话，每节点最多 8 个；页面 60 秒没有读取（关闭标签页）即自动离开。HTTP 接口 `GET /api/strangers`、`POST /api/strangers/start|next|leave|messages`，需要登录，已写入 OpenAPI。页面每秒轮询，不走 WebSocket。日志只记匹配与结束，不记正文和公钥。
- 网页：`/strangers/`，首页增加“陌生人”卡片。
- 集成测试 `server/tests/integration/strangers.test.js`：两个引擎在 `hyperdht/testnet` 上匹配、互发、离开、再匹配，并检查数据目录不变。
- 2026-12-18 本机经公共 DHT 手动验证：网页与另一引擎匹配、互发（HTML 按纯文本显示）、下一个、离开。未做跨 NAT、真机和量化统计。

---

[目录](README.md) · 上一篇：[语音信令](voice.md)
