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

两个长期 swarm 的本地参数为 `maxPeers: 64`、`firewall: () => false`、`connectionKeepAlive: 5000`、`handshakeTimeout: 120000`、`maxParallel: 16`（原因见 §4）。随机打洞（一端 NAT 端口随机时需要，蜂窝网络常见）为 `randomPunchInterval: 1000`、最多同时 3 次，桌面与移动内置节点相同（HyperDHT 默认为 20000、1 次）。HyperDHT 对超出名额的拨号不排队，直接以 `HOLEPUNCH_ABORTED` 失败；名额在拨号和被拨两端都检查，用默认值时，手机切到蜂窝后同时重连多个对端、多部蜂窝手机同时连一台电脑，都会有对端等几十秒或连不上（2026-12-31 真实 5G 对照，见[验证状态](../../validation-status.md)）。这是本地策略，不改变线上字节。接受连接不等于授予频道权限。同一对端可在两个 swarm 中分别建立连接；文件公钥和聊天公钥不能混用。

## 3. Topic

| 用途       | 派生                                    | swarm                | 加入时机                        |
| ---------- | --------------------------------------- | -------------------- | ------------------------------- |
| 文件       | `H("topic/file", digest)`               | 文件                 | 发布、下载、做种恢复            |
| 频道复制   | `H("topic/channel-replication", K)`     | 文件                 | 加入或恢复频道                  |
| 频道聊天   | `H("topic/channel-chat", K)`            | 聊天                 | 加入或恢复频道                  |
| 账号复制   | `H("topic/account-sync", syncKey)`      | 文件                 | 账号在本节点登录                |
| 账号 hello | `H("topic/account-sync-chat", syncKey)` | 聊天                 | 同上                            |
| 五子棋大厅 | `H("gomoku/lobby")`                     | 临时（每次随机密钥） | 等待匹配期间（gomoku §3，草案） |

### 3.1 文件

`digest` 是 CID 的 32 字节 multihash 摘要；topic 不等于摘要，不截断。已持有内容的节点以 server/client 双模式加入；尚未持有时（下载中或只查看文件夹清单）只以 client 模式查找，校验并保存后再宣告，避免没有内容的节点被当成种子。暂停或删除时离开。只有知道 CID 的人才可把 topic 对应到文件；知道 CID 仍可经 DHT 查询在线宣告者的 IP。持有证明和其余可见信息见 [文件访问](file-privacy.md)。

### 3.2 频道

`K` 的来源见 [频道密钥](channel-keys.md) §3–4。只加入频道复制与聊天两个 topic，不存在“频道候选”topic 或加入前同名探测。加入就是加入相应 topic；离开频道时退出两者。topic 不能从线上公开 `channelId` 推出。应用层 hello 和在线状态仍须逐连接通过频道持有证明。

### 3.3 账号同步

`syncKey` 是原始 32 字节子密钥，见 [签名与账号](signatures.md) §7。不得对带 `0x` 的字符串另加 `:chat` 求哈希。收到成功解密的 `account-hello` 后，按其中的 `appPublicKey` 在文件 swarm 调用 `joinPeer`，日志格式见 [聊天](chat.md) §8。桌面与移动内置节点共用同一实现（`server/src/core/accountSyncLog.js`）。

### 3.4 向量

现行 topic 向量分别位于 `../vectors/v2/file.json`、`channel.json`、`chat-identity.json`。分类与旧夹具限制见 [向量索引](../vectors/README.md)。

## 4. 重新查找

Hyperswarm 默认每十分钟重新查找已加入的 topic。下载等待来源且没有候选 drive 时，每 5000 ms 对该文件 topic 调用 `discovery.refresh()`，避免后上线的种子要等十分钟才被发现。刚加入频道（含启动时重新加入）后，在加入后 5、15、30、60 秒检查两个 topic：聊天 topic 在该频道还没有聊天连接时 `refresh()`，复制 topic 在该频道的 writer core 都还没有复制对端时 `refresh()`，两者都满足即停止；之后依赖默认节奏。经聊天问候得知并打开一个远端 writer core 时，若该频道仍没有复制对端，立即对复制 topic `refresh()` 一次。原因：双方几乎同时加入时，各自的查找可能早于对方公告落地，没有重试就要等十分钟（2026-12-02 由一致性工具发现，回归见 `scripts/cross-core.test.js`）；消息块只经复制 topic 上的连接传输，只有聊天连接时能收到问候却收不到历史（2026-12-07 跨机器 C5 发现，回归见 `server/tests/integration/channelDataDiscovery.test.js` 与 `scripts/cross-core.test.js`）。每次计划重查都要发起一次新的查询：Hyperswarm 在查询进行中调用 `refresh()` 只会复用那次查询，而公共 DHT 上一次公告查询要 5–7 秒，长于第一次重查的 5 秒，参考实现因此先等进行中的查询结束、再刷新一次（`server/src/core/topicRefresh.js`）。每个 swarm 允许 16 个并行连接尝试（Hyperswarm 默认 3）：下线成员的公告会在 DHT 上保留一段时间，连一个 NAT 后已下线的对端约 17 秒才失败，名额只有 3 个时在线成员排在它们后面。2026-12-07 真实网络对照：新频道上两个节点首次连接 P50 由 16.3 s 降到 7.6 s（各 5 次）。频道失去最后一个聊天或复制连接时，按同一节奏（5、15、30、60 秒，满足即停）重新查找；一轮下来仍没有对端的频道在 10 分钟内不因其他连接关闭再次重查（收到该频道的聊天问候即解除），否则做种时文件连接的频繁开合会让节点为每个安静频道持续发起查询：Hyperswarm 不会重拨对方发起的连接，网络切换时它自己的重查发生在死连接仍计入期间，真机上曾有一次切到 Wi-Fi 后文件 swarm 4 分钟没有重连（回归见 `server/tests/integration/channelPeerLossRefresh.test.js` 与 `scripts/cross-core.test.js`）。移动内置节点收到 DHT 的 `network-change`（如在 Wi-Fi 与蜂窝之间切换）后 2 s，断开期间发生过重传超时（`rawStream.rtoCount` 增加）的连接，按公钥立即重拨这些对端并重查频道：切换后旧连接要约 13 s 才超时，对端随后才重拨；只看收到的字节不够，刚连上 Wi-Fi 时对端的包仍经蜂窝到达而本机的包已到不了对端；全部断开又会拖慢多半能存活的切到蜂窝的连接（真机 30 次切换各组对照，见验证状态）。聊天优先：移动内置节点冷启动后，先加入频道，等每个频道都有复制对端（最多 20 s）再重新加入持有文件的 topic；做种的文件各占文件 swarm 上一个 topic，同时恢复会与频道查找争用查询和连接名额。真机持有 40 个文件时，重连 P95 由 12.7 s 降到 5.1 s（交替各 20 轮，回归见 `scripts/cross-core.test.js`）。这是本地查找策略，不改变线上字节，独立实现应采用同等或更积极的重试。账号同步登记后（含启动时恢复登记）按同一节奏（5、15、30、60 秒）对账号聊天 topic 重新查找，收到同账号其他设备的 `account-hello` 即停止：设备只经聊天 topic 上的问候互相得知同步日志 core，第一次查找错过对方公告时，文件 swarm 上即使已有连接也无法开始同步（2026-12-10 节点退出演练「从已有设备恢复」中本机 3 轮失败 1 轮、跨机器 10 轮失败 1 轮，回归见 `server/tests/unit/accountSyncNode.test.js`）。

加入几百个频道的节点不能让 Hyperswarm 自行查找：它对所有 topic 同时发起公告，HyperDHT 每秒只发出有限的请求，其余排成一队，结果没有一个公告能完成，新加入的频道和新登录的账号也一直不被发现（2027-01-02 在有 559 个频道的公网节点上查明，见[验证状态](../../validation-status.md)）。桌面与服务器节点因此让每个 swarm 同时只进行少量查询（`server/src/core/topicQueue.js`）：启动时恢复的频道和文件最多同时 8 个；刚加入的 topic（90 秒内）、只查找的下载和账号同步的两个 topic 另有 8 个名额，不排在旧 topic 后面，其中账号 topic 的例行续期也走这些名额，因为设备只能经它们互相找到。只排队不够：公告 20 分钟过期，而一次公告要约 150 个请求（其中大部分用来查找离 topic 最近的 20 个节点），几百个 topic 一轮续不完。因此 swarm 的 topic 超过 100 个时，续期直接向上次的 20 个节点进行（约 50 个请求），每 6 次或仍应答的不足 12 个时重新完整查找；到期的续期排在从未公告过的之前；有查询在排队时，5 分钟内公告过的 topic 不因安静频道的计划重查再查一次；这些查询的请求最多重发 2 次（默认 5 次）。不要靠提高 HyperDHT 的请求窗口来加快：公网上发得越快，超时越多。移动内置节点未采用。这是本地策略，不改变线上字节；测量脚本 `scripts/many-channels-bench.js`。

## 5. 中继

桌面节点配置 `relayPublicKey` 非空时，作为 `relayThrough` 传给 swarm；默认为空，代码不内置运营者地址或公钥。Hyperswarm 在要求强制中继或 NAT 随机端口映射等路径使用它。中继转发加密流，不改变上层帧、证明或 Noise 公钥。

MostBox 移动 App 的内置节点可在「诊断」中填写中继公钥，下次启动时作为 `relayThrough` 传入；墨盒不提供该设置。没有可用中继时，对称 NAT 等网络可能无法连接。

盲中继可观察公钥、时间与流量；持有群加入值、保存消息的节点可读取正文，不能把这两种角色混为一谈。详细披露见 [隐私说明](../../../PRIVACY.md)。

## 6. 实现位置

桌面：`server/src/config.js`、`server/src/index.js`、`server/src/node/accountSync.js`、`server/src/node/config.js`。移动：`app/backend/mobile-core.mjs`、`app/backend/channel-keys-v2.mjs`。上游发现与打洞报文按 [连接](connection.md) §1 所列协议实现。

---

[目录](README.md) · 上一篇：[连接](connection.md) · 下一篇：[频道密钥与授权](channel-keys.md)
