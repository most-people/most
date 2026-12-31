# 连接

本文定义节点密钥和连接建立后每类 swarm 连接上跑什么协议。swarm 与 topic 见 [discovery.md](discovery.md)。

范围：Holepunch 上游协议（HyperDHT 握手、加密流、Protomux、Hypercore 复制）只写协议名、版本与上游链接，不在本仓库逐字节重述；MostBox 自己定义的格式逐字节写出。

## 1. 上游协议栈

| 层         | 协议                                                               | 桌面版本 | 移动版本 | 上游                                                    |
| ---------- | ------------------------------------------------------------------ | -------- | -------- | ------------------------------------------------------- |
| 发现与打洞 | HyperDHT                                                           | 6.37.0   | 6.37.0   | https://github.com/holepunchto/hyperdht                 |
| 连接握手   | Noise `IK`，曲线 ed25519（`noise-curve-ed`）                       | 4.2.1    | 4.2.1    | https://github.com/holepunchto/noise-handshake          |
| 加密流     | `@hyperswarm/secret-stream`（libsodium secretstream）              | 6.9.2    | 6.9.2    | https://github.com/holepunchto/hyperswarm-secret-stream |
| 连接管理   | Hyperswarm                                                         | 4.17.2   | 4.17.2   | https://github.com/holepunchto/hyperswarm               |
| 通道复用   | Protomux                                                           | 3.13.1   | 3.13.1   | https://github.com/holepunchto/protomux                 |
| 消息编码   | compact-encoding                                                   | 3.7.1    | 3.7.1    | https://github.com/holepunchto/compact-encoding         |
| 复制       | Hypercore（Protomux 协议 `hypercore/alpha`，按 discoveryKey 配对） | 11.42.2  | 11.42.2  | https://github.com/holepunchto/hypercore                |
| 存储与命名 | Corestore                                                          | 7.16.1   | 7.16.1   | https://github.com/holepunchto/corestore                |
| 文件系统   | Hyperdrive                                                         | 13.3.4   | 13.3.4   | https://github.com/holepunchto/hyperdrive               |

版本取自 `node_modules/<包>/package.json` 与 `app/node_modules/<包>/package.json`（2026-12-02），两端相同。桌面引擎 ↔ 移动核心的双向下载由 `npm run test:cross-core`（Node 宿主、本地 DHT testnet）覆盖，见 [验证状态](../../validation-status.md)。本仓库用到的 compact-encoding 编码（`fixed32`、`fixed64`）在 2.x 与 3.x 中都是不带长度前缀的原始字节。

连接建立后，`conn.remotePublicKey` 是对端在该 swarm 中的 32 字节 ed25519 公钥，由 Noise 握手认证。频道持有证明（`chat.md`）把双方的这个公钥绑进 HMAC。

### 1.1 参考安装对上游库的补丁

参考实现在 `npm install` 的 postinstall 阶段给三个上游库打补丁（`scripts/patch-hyperswarm-runtime.mjs`、`scripts/patch-hyperdht-runtime.mjs`、`scripts/patch-unixfs-runtime.mjs`）。独立实现须知道它们的影响：

| 补丁                                                                      | 作用                                                                                                                                          | 对互通的影响                                                                                                                      |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Hyperswarm 4.17.0 / 4.17.2 发现重试                                       | 修正 peer 在重新发现时被重置、丢弃队列后无法重新入队的本地状态问题                                                                            | 不改变线上字节；未打补丁时只是连接重试更差                                                                                        |
| Hyperswarm 4.17.0 / 4.17.2 重复连接                                       | 本端拨号尚未打开时收到同一对端已打开的连接：留住 1 s，本端拨号仍未打开则放弃它、采用对方的；上游在本端公钥较大时会立即断开对方的连接          | 不改变线上字节；未打补丁时，对端切换网络后可能多等十几秒才恢复                                                                    |
| HyperDHT 6.37.0 连接路径标注                                              | 在加密流上记录本端看到的连接路径（`mostPath`），仅供诊断，见[连接路径设计](../../connection-path-design.md)；已向上游提交 PR #334，合入后移除 | 不改变控制流和线上字节；独立实现不需要                                                                                            |
| protons-runtime 7.x / 8.x 的 uint64 编码（`ipfs-unixfs-importer` 的依赖） | 把 `LongBits` 的高低 32 位按无符号处理                                                                                                        | **影响 ≥ 2 GiB 文件的 CID**：未打补丁时 UnixFS 中的文件大小被写错，CID 与 kubo 和参考实现不一致。见 [标识符](identifiers.md) §1.1 |

Hyperswarm 4.x 中 `conn` 本身就是加密双工流，直接读写，不调用 `conn.openStream()`。

## 2. 节点密钥与 peerId

### 2.1 文件 swarm 密钥对

```
keyPair = crypto_sign_seed_keypair(seed)      // ed25519，libsodium
```

- 桌面：`seed` 为 32 字节节点种子，保存在数据目录 `node-identity.json`：`{"version": 1, "seed": "<64 位十六进制>"}`，首次启动随机生成并以独占创建 + fsync 写入，之后不变。桌面：`server/src/node/nodeIdentity.js:8-9`、`18-36`、`138-169`；`server/src/index.js:592`、`651-652`。
- 移动：`seed` 为数据目录的 32 字节 `node-secret`（首次启动随机生成，之后不变；与 CID drive 的 `secret` 相同）。`server/src/core/swarmKeys.js`、`app/backend/mobile-core.mjs`。

HyperDHT `keyPair(seed)`：`node_modules/hyperdht/index.js` `static keyPair`、`hypercore-crypto` `keyPair`。

节点种子（移动为 `node-secret`）还用作 CID drive 的 `secret`（[file-transfer.md](file-transfer.md) §4）。

### 2.2 聊天 swarm 密钥对

```
chatKeyPair = crypto_sign_seed_keypair(KDF(seed, "swarm/chat"))
```

聊天 swarm 两端都由 §2.1 的同一 `seed` 派生，重启后不变；文件与聊天公钥不同。向量见 [vectors/node.json](../vectors/node.json)。

公钥固定是有意的取舍（2026-12-07 负责人决定，当前优先连接速度）：重启后对端可以按已知公钥回连，也不会在 topic 上留下死公告；代价是看到公钥的人能跨时间、跨网络认出同一设备（见 [隐私说明](../../../PRIVACY.md)）。此前移动两个 swarm 与桌面聊天 swarm 每次启动随机，真机上每次冷启动都在频道 topic 留下两条死公告、对端无法回连。每次启动换公钥的选项以后可作为开关提供。

### 2.3 peerId

```
peerId = hex(文件 swarm 公钥)      // 64 个小写十六进制字符
```

peerId 在 `channel-hello` 中上线，hello 的 `authorName` 为 peerId 前 4 个字符。它标识节点连接，不是用户账号；用户身份由设备证书和内容签名验证。

注意：peerId 是**文件 swarm** 公钥，而它所在的帧走**聊天 swarm**；接收方不能用聊天连接的 `remotePublicKey` 校验 peerId。

- 桌面：`server/src/index.js:903-906`、`7270-7274`。
- 移动：`app/backend/mobile-core.mjs:3599-3605`（取不到时回退为字符串 `android`）、`2170-2174`。

两端 peerId 都跨重启不变（移动文件 swarm 自 2026-12-07 起由 `node-secret` 派生，见 §2.2）。

## 3. 各 swarm 连接上的协议

| swarm      | 连接上的内容                                                                                                     | 定义                                                 |
| ---------- | ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| 文件 swarm | Protomux：`hypercore/alpha`（Corestore 复制，含 CID drive、频道 writer core、账号同步 core）+ `most-cid-drive/3` | [file-transfer.md](file-transfer.md) §2–3、`chat.md` |
| 聊天 swarm | 不用 Protomux：加密流上直接传换行分隔的 UTF-8 JSON 帧，单帧上限 128 KiB                                          | `chat.md`                                            |

文件 swarm：桌面 `server/src/index.js:676-686`，移动 `app/backend/mobile-core.mjs:619-624`。
聊天 swarm：桌面 `server/src/index.js:689-697`、`735` 起，移动 `app/backend/mobile-core.mjs:631-645`、`2885` 起。

## 4. 互通检查

原语见 [版本与信封](envelope.md) §3。节点种子向量是 `../vectors/node.json`。设备配对（`most-pair/1`，2026-12-20 移除，未进入发布版本）已由账号同步上的快传取代，见 [聊天](chat.md) §8；协议名 `most-pair/1` 不得复用。上游版本表是 2026-12-02 的核对快照，不代表以后安装的版本已通过同样验证。

---

[目录](README.md) · 上一篇：[标识符与链接](identifiers.md) · 下一篇：[发现](discovery.md)
