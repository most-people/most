# 发现

本篇定义节点如何通过 HyperDHT 相遇；连接建立后的协议见 [连接](connection.md)。派生原语见 [版本与信封](envelope.md) §3。

## 1. DHT 与引导节点

参考实现使用 Hyperswarm 4.x 和公共 HyperDHT，默认引导地址为：

```text
88.99.3.86@node1.hyperdht.org:49737
142.93.90.113@node2.hyperdht.org:49737
138.68.147.8@node3.hyperdht.org:49737
```

格式为 `[建议 IP@]主机:端口`，有建议 IP 时不做 DNS 查询。桌面配置见 `server/src/config.js`，移动见 `app/backend/mobile-core.mjs`；桌面节点的 `bootstrap` 选项用于测试网覆盖。以上是参考实现的默认入口，不能据此认定第三方已能接替公共引导设施，退出演练见 [验收指南](../../acceptance.md#公共协议独立性验收)。

`join(topic, {server: true, client: true})` 同时宣告自己、查找宣告者并主动连接。topic 一律为 32 字节。

## 2. Swarm

| swarm | 密钥与用途                                                                             | 连接内容                            |
| ----- | -------------------------------------------------------------------------------------- | ----------------------------------- |
| 文件  | 由持久节点 secret 派生（connection §2.1）；用于文件与 core 复制                        | Corestore 复制与 `most-cid-drive/3` |
| 聊天  | 由同一 secret 派生（connection §2.2）；用于频道授权、hello、在线状态、语音和账号 hello | 换行分隔 JSON                       |
| Ping  | 诊断会话临时创建，按方向分开                                                           | 独立 Ping 帧                        |

两个长期 swarm 的本地参数为 `maxPeers: 64`、`firewall: () => false`、`connectionKeepAlive: 5000`、`randomPunchInterval: 20000`、`handshakeTimeout: 120000`。接受连接不等于授予频道权限。同一对端可在两个 swarm 中分别建立连接；文件公钥和聊天公钥不能混用。

## 3. Topic

| 用途       | 派生                                                              | swarm | 加入时机                      |
| ---------- | ----------------------------------------------------------------- | ----- | ----------------------------- |
| 文件       | `H("topic/file", digest)`                                         | 文件  | 发布、下载、做种恢复          |
| 频道复制   | `H("topic/channel-replication", K)`                               | 文件  | 加入或恢复频道                |
| 频道聊天   | `H("topic/channel-chat", K)`                                      | 聊天  | 加入或恢复频道                |
| 账号复制   | `H("topic/account-sync", syncKey)`                                | 文件  | 账号在本节点登录              |
| 账号 hello | `H("topic/account-sync-chat", syncKey)`                           | 聊天  | 同上                          |
| Ping       | `H("p2p-ping/topic", UTF8(code) ‖ 0x00 ‖ UTF8(direction) ‖ 0x00)` | Ping  | 诊断会话期间                  |
| 设备配对   | `H("pair/topic", UTF8(code) ‖ 0x00)`                              | 文件  | 配对会话期间（connection §5） |

### 3.1 文件

`digest` 是 CID 的 32 字节 multihash 摘要；topic 不等于摘要，不截断。以 server/client 双模式加入，暂停或删除时离开。只有知道 CID 的人才可把 topic 对应到文件；知道 CID 仍可经 DHT 查询在线宣告者的 IP。持有证明和其余可见信息见 [文件访问](file-privacy.md)。

### 3.2 频道

`K` 的来源见 [频道密钥](channel-keys.md) §3–4。只加入频道复制与聊天两个 topic，不存在“频道候选”topic 或加入前同名探测。加入就是加入相应 topic；离开频道时退出两者。topic 不能从线上公开 `channelId` 推出。应用层 hello 和在线状态仍须逐连接通过频道持有证明。

### 3.3 账号同步

`syncKey` 是原始 32 字节子密钥，见 [签名与账号](signatures.md) §7。不得对带 `0x` 的字符串另加 `:chat` 求哈希。收到成功解密的 `account-hello` 后，桌面按其中的 `appPublicKey` 在文件 swarm 调用 `joinPeer`，日志格式见 [聊天](chat.md) §8。移动核心未实现账号同步。

### 3.4 向量

现行 topic 向量分别位于 `../vectors/v2/file.json`、`channel.json`、`chat-identity.json`、`p2p-ping.json`、`pairing.json`。分类与旧夹具限制见 [向量索引](../vectors/README.md)。

### 3.5 Ping

`code` 为六位数字字符串，`direction` 为 `hostToJoin` 或 `joinToHost`。每个方向一端只做 client、另一端只做 server；会话、证明和帧见 [连接](connection.md) §4。

## 4. 重新查找

Hyperswarm 默认每十分钟重新查找已加入的 topic。下载等待来源且没有候选 drive 时，每 5000 ms 对该文件 topic 调用 `discovery.refresh()`，避免后上线的种子要等十分钟才被发现。刚加入频道（含启动时重新加入）后，在加入后 5、15、30、60 秒检查两个 topic：聊天 topic 在该频道还没有聊天连接时 `refresh()`，复制 topic 在该频道的 writer core 都还没有复制对端时 `refresh()`，两者都满足即停止；之后依赖默认节奏。经聊天问候得知并打开一个远端 writer core 时，若该频道仍没有复制对端，立即对复制 topic `refresh()` 一次。原因：双方几乎同时加入时，各自的查找可能早于对方公告落地，没有重试就要等十分钟（2026-12-02 由一致性工具发现，回归见 `scripts/cross-core.test.js`）；消息块只经复制 topic 上的连接传输，只有聊天连接时能收到问候却收不到历史（2026-12-07 跨机器 C5 发现，回归见 `server/tests/integration/channelDataDiscovery.test.js` 与 `scripts/cross-core.test.js`）。每次计划重查都要发起一次新的查询：Hyperswarm 在查询进行中调用 `refresh()` 只会复用那次查询，而公共 DHT 上一次公告查询要 5–7 秒，长于第一次重查的 5 秒，参考实现因此先等进行中的查询结束、再刷新一次（`server/src/core/topicRefresh.js`）。每个 swarm 允许 16 个并行连接尝试（Hyperswarm 默认 3）：下线成员的公告会在 DHT 上保留一段时间，连一个 NAT 后已下线的对端约 17 秒才失败，名额只有 3 个时在线成员排在它们后面。2026-12-07 真实网络对照：新频道上两个节点首次连接 P50 由 16.3 s 降到 7.6 s（各 5 次）。频道失去最后一个聊天或复制连接时，按同一节奏（5、15、30、60 秒，满足即停）重新查找：Hyperswarm 不会重拨对方发起的连接，网络切换时它自己的重查发生在死连接仍计入期间，真机上曾有一次切到 Wi-Fi 后文件 swarm 4 分钟没有重连（回归见 `server/tests/integration/channelPeerLossRefresh.test.js` 与 `scripts/cross-core.test.js`）。移动内置节点收到 DHT 的 `network-change`（如在 Wi-Fi 与蜂窝之间切换）后 2 s，断开期间发生过重传超时（`rawStream.rtoCount` 增加）的连接，按公钥立即重拨这些对端并重查频道：切换后旧连接要约 13 s 才超时，对端随后才重拨；只看收到的字节不够，刚连上 Wi-Fi 时对端的包仍经蜂窝到达而本机的包已到不了对端；全部断开又会拖慢多半能存活的切到蜂窝的连接（真机 30 次切换各组对照，见验证状态）。聊天优先：移动内置节点冷启动后，先加入频道，等每个频道都有复制对端（最多 20 s）再重新加入持有文件的 topic；做种的文件各占文件 swarm 上一个 topic，同时恢复会与频道查找争用查询和连接名额。真机持有 40 个文件时，重连 P95 由 12.7 s 降到 5.1 s（交替各 20 轮，回归见 `scripts/cross-core.test.js`）。这是本地查找策略，不改变线上字节，独立实现应采用同等或更积极的重试。账号同步登记后（含启动时恢复登记）按同一节奏（5、15、30、60 秒）对账号聊天 topic 重新查找，收到同账号其他设备的 `account-hello` 即停止：设备只经聊天 topic 上的问候互相得知同步日志 core，第一次查找错过对方公告时，文件 swarm 上即使已有连接也无法开始同步（2026-12-10 节点退出演练「从已有设备恢复」中本机 3 轮失败 1 轮、跨机器 10 轮失败 1 轮，回归见 `server/tests/unit/accountSyncNode.test.js`）。

## 5. 中继

桌面节点配置 `relayPublicKey` 非空时，作为 `relayThrough` 传给 swarm；默认为空，代码不内置运营者地址或公钥。Hyperswarm 在要求强制中继或 NAT 随机端口映射等路径使用它。中继转发加密流，不改变上层帧、证明或 Noise 公钥。

MostBox 移动 App 的内置节点可在「诊断」中填写中继公钥，下次启动时作为 `relayThrough` 传入；墨盒不提供该设置。没有可用中继时，对称 NAT 等网络可能无法连接。

盲中继可观察公钥、时间与流量；持有群加入值、保存消息的节点可读取正文，不能把这两种角色混为一谈。详细披露见 [隐私说明](../../../PRIVACY.md)。

## 6. 实现位置

桌面：`server/src/config.js`、`server/src/index.js`、`server/src/node/accountSync.js`、`server/src/node/config.js`。移动：`app/backend/mobile-core.mjs`、`app/backend/channel-keys-v2.mjs`、`app/backend/p2p-ping.mjs`。上游发现与打洞报文按 [连接](connection.md) §1 所列协议实现。

---

[目录](README.md) · 上一篇：[连接](connection.md) · 下一篇：[频道密钥与授权](channel-keys.md)
