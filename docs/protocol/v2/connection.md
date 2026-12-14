# 连接

本文定义节点密钥、连接建立后每类 swarm 连接上跑什么协议，以及 MostBox 自定义的 P2P Ping 帧与设备配对。swarm 与 topic 见 [discovery.md](discovery.md)。

范围：Holepunch 上游协议（HyperDHT 握手、加密流、Protomux、Hypercore 复制）只写协议名、版本与上游链接，不在本仓库逐字节重述；MostBox 自己定义的格式逐字节写出。

## 1. 上游协议栈

| 层         | 协议                                                               | 桌面版本 | 移动版本 | 上游                                                    |
| ---------- | ------------------------------------------------------------------ | -------- | -------- | ------------------------------------------------------- |
| 发现与打洞 | HyperDHT                                                           | 6.29.6   | 6.32.0   | https://github.com/holepunchto/hyperdht                 |
| 连接握手   | Noise `IK`，曲线 ed25519（`noise-curve-ed`）                       | 4.2.0    | 4.2.0    | https://github.com/holepunchto/noise-handshake          |
| 加密流     | `@hyperswarm/secret-stream`（libsodium secretstream）              | 6.9.1    | 6.9.1    | https://github.com/holepunchto/hyperswarm-secret-stream |
| 连接管理   | Hyperswarm                                                         | 4.17.2   | 4.17.0   | https://github.com/holepunchto/hyperswarm               |
| 通道复用   | Protomux                                                           | 3.10.1   | 3.11.0   | https://github.com/holepunchto/protomux                 |
| 消息编码   | compact-encoding                                                   | 2.19.2   | 3.2.0    | https://github.com/holepunchto/compact-encoding         |
| 复制       | Hypercore（Protomux 协议 `hypercore/alpha`，按 discoveryKey 配对） | 11.39.6  | 11.39.6  | https://github.com/holepunchto/hypercore                |
| 存储与命名 | Corestore                                                          | 7.13.0   | 7.12.0   | https://github.com/holepunchto/corestore                |
| 文件系统   | Hyperdrive                                                         | 13.3.4   | 13.3.3   | https://github.com/holepunchto/hyperdrive               |

版本取自 `node_modules/<包>/package.json` 与 `app/node_modules/<包>/package.json`（2026-12-02）。两端版本不同；桌面引擎 ↔ 移动核心的双向下载由 `npm run test:cross-core`（Node 宿主、本地 DHT testnet）覆盖，见 [验证状态](../../validation-status.md)。本仓库用到的 compact-encoding 编码（`fixed32`、`fixed64`）在 2.x 与 3.x 中都是不带长度前缀的原始字节。

连接建立后，`conn.remotePublicKey` 是对端在该 swarm 中的 32 字节 ed25519 公钥，由 Noise 握手认证。频道持有证明（`chat.md`）把双方的这个公钥绑进 HMAC。

### 1.1 参考安装对上游库的补丁

参考实现在 `npm install` 的 postinstall 阶段给三个上游库打补丁（`scripts/patch-hyperswarm-runtime.mjs`、`scripts/patch-hyperdht-runtime.mjs`、`scripts/patch-unixfs-runtime.mjs`）。独立实现须知道它们的影响：

| 补丁                                                                      | 作用                                                                                                                                          | 对互通的影响                                                                                                                      |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Hyperswarm 4.17.0 / 4.17.2 发现重试                                       | 修正 peer 在重新发现时被重置、丢弃队列后无法重新入队的本地状态问题                                                                            | 不改变线上字节；未打补丁时只是连接重试更差                                                                                        |
| HyperDHT 6.29.6 / 6.32.0 连接路径标注                                     | 在加密流上记录本端看到的连接路径（`mostPath`），仅供诊断，见[连接路径设计](../../connection-path-design.md)；已向上游提交 PR #334，合入后移除 | 不改变控制流和线上字节；独立实现不需要                                                                                            |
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

### 2.2 聊天 swarm 与 Ping swarm 密钥对

```
chatKeyPair = crypto_sign_seed_keypair(KDF(seed, "swarm/chat"))
```

聊天 swarm 两端都由 §2.1 的同一 `seed` 派生，重启后不变；文件与聊天公钥不同。Ping swarm 为诊断会话临时创建，不传 seed，每次随机。向量见 [vectors/node.json](../vectors/node.json)。

公钥固定是有意的取舍（2026-12-07 负责人决定，当前优先连接速度）：重启后对端可以按已知公钥回连，也不会在 topic 上留下死公告；代价是看到公钥的人能跨时间、跨网络认出同一设备（见 [隐私说明](../../../PRIVACY.md)）。此前移动两个 swarm 与桌面聊天 swarm 每次启动随机，真机上每次冷启动都在频道 topic 留下两条死公告、对端无法回连。每次启动换公钥的选项以后可作为开关提供。

### 2.3 peerId

```
peerId = hex(文件 swarm 公钥)      // 64 个小写十六进制字符
```

peerId 在 `channel-hello` 中上线，hello 的 `authorName` 为 peerId 前 4 个字符。它标识节点连接，不是用户账号；用户身份由设备证书和内容签名验证。

注意：peerId 是**文件 swarm** 公钥，而它所在的帧走**聊天 swarm**；接收方不能用聊天连接的 `remotePublicKey` 校验 peerId。

- 桌面：`server/src/index.js:903-906`、`7270-7274`。
- 移动：`app/backend/mobile-core.mjs:3599-3605`（取不到时回退为字符串 `android`）、`2170-2174`。

两端差异：桌面 peerId 跨重启不变；移动每次启动都变。

## 3. 各 swarm 连接上的协议

| swarm      | 连接上的内容                                                                                                                     | 定义                                                 |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| 文件 swarm | Protomux：`hypercore/alpha`（Corestore 复制，含 CID drive、频道 writer core、账号同步 core）+ `most-cid-drive/3` + `most-pair/1` | [file-transfer.md](file-transfer.md) §2–3、`chat.md` |
| 聊天 swarm | 不用 Protomux：加密流上直接传换行分隔的 UTF-8 JSON 帧，单帧上限 128 KiB                                                          | `chat.md`                                            |
| Ping swarm | 不用 Protomux：换行分隔的 UTF-8 JSON 帧，缓冲上限 4096 字节                                                                      | §4                                                   |

文件 swarm：桌面 `server/src/index.js:676-686`，移动 `app/backend/mobile-core.mjs:619-624`。
聊天 swarm：桌面 `server/src/index.js:689-697`、`735` 起，移动 `app/backend/mobile-core.mjs:631-645`、`2885` 起。

## 4. P2P Ping

用户手动发起的双向连通性诊断，与文件和聊天无关；两端实现相同（桌面 `server/src/core/p2pPing.js`，移动 `app/backend/p2p-ping.mjs`，仅方法顺序不同）。

### 4.1 会话

1. 一方（host）生成 6 位十进制 `code`：取 4 字节随机数按大端读为无符号整数，≥ 4294000000 时重抽，再对 1000000 取模并左补 0。code 经带外渠道告诉另一方（join）。
2. 双方各为两个方向开一个临时 swarm，加入 topic（discovery §3.5）：

   ```
   topic = H("p2p-ping/topic", UTF8(code) ‖ 0x00 ‖ UTF8(direction) ‖ 0x00)
   ```

   | direction    | 发起方（client） | 应答方（server） |
   | ------------ | ---------------- | ---------------- |
   | `hostToJoin` | host             | join             |
   | `joinToHost` | join             | host             |

3. host 会话 2 分钟过期，join 等待 45 秒。

桌面：`server/src/core/p2pPing.js:9-20`、`124-157`、`227-277`、`350-356`。

### 4.2 帧

每帧是一行 JSON 加 `\n`：

```json
{
  "type": "p2p-ping",
  "version": 3,
  "direction": "hostToJoin",
  "nonce": "<32 位十六进制>",
  "proof": "<64 位十六进制>"
}
```

```
proofKey = H("p2p-ping/proof-key", UTF8(code) ‖ 0x00)
proof    = hex(MAC(proofKey, "p2p-ping/proof",
               UTF8(direction) ‖ 0x00 ‖ UTF8(type) ‖ 0x00 ‖ UTF8(nonce) ‖ 0x00))
```

`code`、`direction`、`type`、`nonce` 都按 UTF-8 字符串参与哈希（`nonce` 是十六进制字符串本身，不是解码后的字节）。

交换（每条连接）：

1. 发起方连上后生成 16 字节随机 `nonce`（32 位小写十六进制），发 `p2p-ping`。
2. 应答方校验 `direction` 与本方向一致、`nonce` 匹配 `^[0-9a-f]{32}$`、`version === 3`、`proof` 正确，回 `p2p-pong`（同一 nonce）。
3. 发起方校验 `p2p-pong` 后发 `p2p-ack`，该方向成功。
4. 应答方校验 `p2p-ack` 后该方向成功。

任何不符合预期的帧、空行、超过 4096 字节的缓冲或 JSON 错误都会关闭该连接，继续等待其他连接。一个方向成功后关闭该方向的其他候选连接。

桌面：`server/src/core/p2pPing.js:67-107`（证明与校验）、`159-190`（编解码）、`410-560`（交换）。

### 4.3 向量

`code = "123456"`、`direction = "hostToJoin"` 时，topic 为：

```text
797182b27b933fc78fa74dd3e6ed440adce67cc2779cbf4acab28c6c56fefb1c
```

固定 nonce 的完整三帧、证明密钥及两个方向的 topic 见 [Ping 向量](../vectors/v2/p2p-ping.json)。发送方 JSON 键顺序为 `type, version, direction, nonce, proof`；接收方不依赖键顺序。

## 5. 设备配对（`most-pair/1`）

两台设备用一次性 6 位码配对一次，之后按文件 swarm 公钥互相直连、互发文件。配对双方只交换固定帧：ping/pong、文件邀约（`most://` 链接与大小）和解除配对；**不传任何自由文字**，没有群、好友列表或在线广播。两端共用实现 `server/src/core/devicePairing.js`（桌面引擎与移动核心都导入它）。

### 5.1 配对会话

1. 发起方（host）按 §4.1 同样的方法生成 6 位十进制 `code`，经带外渠道（当面、电话）告诉另一方（join）。
2. 双方都在**文件 swarm**（§2.1 的长期密钥对）以 server/client 双模式加入：

   ```
   topic = H("pair/topic", UTF8(code) ‖ 0x00)
   key   = H("pair/key",   UTF8(code) ‖ 0x00)
   ```

   每 5 秒重新查询一次（`freshLookup`）。host 的码 10 分钟有效；join 找 host 90 秒，找不到即失败。会话结束（成功、过期、失败或取消）即离开该 topic。

3. 连接上 `most-pair/1` 通道打开后，join 发 `pair-request`。host 用当前码校验，**只接受第一个有效请求**：记下对端公钥、回 `pair-accept`，会话成功，码作废。join 校验 `pair-accept` 后记下 host 公钥，会话成功。
4. 同一通道发来 3 个错误的 `pair-request` 后，host 关闭该通道。

```
proof = hex(MAC(key, "pair/proof", UTF8(type) ‖ 0x00 ‖ senderPublicKey ‖ receiverPublicKey))
```

`type` 为 `pair-request` 或 `pair-accept`；两个公钥是该连接 Noise 握手认证的 32 字节文件 swarm 公钥（`noise.publicKey` / `noise.remotePublicKey`），发送方在前。证明因此绑定在这条连接的双方上，不能转发到别的连接。

**安全边界**：码只有 10⁶ 种。看到 DHT 上 topic 的人可以离线穷举出码，在 10 分钟内抢先连上 host 完成配对。此时真正的 join 会一直找不到可用的 host 并失败，host 的配对列表里会多出一台陌生设备，用户可解除配对。本协议不使用 PAKE，不承诺抵抗这种主动攻击；配对后的连接仍由 Noise 认证，不能被冒充。加入 pair topic 也会让能穷举出码的人得知 host 的文件 swarm 公钥（见 §2.2 的公钥固定取舍）。

### 5.2 通道与帧

`most-pair/1` 是文件 swarm 连接上的 Protomux 通道（与 `hypercore/alpha`、`most-cid-drive/3` 并列），无握手负载，只有一种消息，编码为 compact-encoding `string`：内容是一个 UTF-8 JSON 对象，超过 4096 字节或不是合法 JSON 即关闭通道。每个对象都有 `type` 与 `version: 1`；`version` 不是 1 或 `type` 未知的帧忽略。

| type           | 字段                                                            | 谁可以发          | 收方处理                                                                |
| -------------- | --------------------------------------------------------------- | ----------------- | ----------------------------------------------------------------------- |
| `pair-request` | `proof`                                                         | 配对会话中的 join | 见 §5.1                                                                 |
| `pair-accept`  | `proof`                                                         | 配对会话中的 host | 见 §5.1；只接受本连接上发过请求后的应答                                 |
| `pair-ping`    | `nonce`：32 位小写十六进制                                      | 已配对设备        | 回同一 `nonce` 的 `pair-pong`                                           |
| `pair-pong`    | `nonce`                                                         | 已配对设备        | 与本机发出的 ping 匹配后得到往返时间                                    |
| `file-offer`   | `id`：32 位小写十六进制；`link`：`most://` 链接；`size`：字节数 | 已配对设备        | 记为待接收邀约，由用户接收或忽略；接收即按 `link` 走常规下载与 CID 校验 |
| `unpair`       | 无                                                              | 已配对设备        | 从配对列表删除对方                                                      |

发送方 JSON 键顺序为 `type, version, proof, nonce, id, link, size`（只写出现的键）；接收方不依赖键顺序。除 `pair-request` / `pair-accept` 外，来自未配对公钥的帧一律忽略。

`file-offer` 只是通知：文件须已由发送方发布并做种。收方接收后用 [文件传输](file-transfer.md) 的常规流程下载，因为双方已连在文件 swarm 上，`most-cid-drive/3` 的 `want` 会直接发给发送方。文件名仍只用于展示与保存（商店版收到可执行文件时追加 `.1`，见 `app/src/mobileCore/storeFilePolicy.ts`）。

### 5.3 配对后

- 配对列表存于数据目录 `paired-devices.json`：`{"version": 1, "devices": [{"publicKey": "<64 位十六进制>", "pairedAt": <毫秒>}]}`，不设数量上限。
- 启动时对列表中每个公钥调用文件 swarm 的 `joinPeer`，此后由 Hyperswarm 保持重连；双方都在线时自动连上，通道打开即视为“在线”。
- 解除配对：若在线先发 `unpair`，再从列表删除并 `leavePeer`。对方离线时只删除本机记录，对方之后的帧被忽略。
- 设备公钥来自 §2.1 的节点种子；重装应用或换数据目录后公钥改变，需要重新配对。
- 收到的邀约只在内存中保留（最多 100 条），重启后清空。

### 5.4 向量

`code = "123456"` 时 topic 为：

```text
bc94cc8c8c839776c21482b29fa9d50642a604db3ae62970c9fa5c4108f5a566
```

`key`、固定公钥下的两种证明帧以及其余帧的编码见 [配对向量](../vectors/v2/pairing.json)。

## 6. 互通检查

原语见 [版本与信封](envelope.md) §3。节点种子向量是 `../vectors/node.json`，现行 Ping 向量是 `../vectors/v2/p2p-ping.json`，配对向量是 `../vectors/v2/pairing.json`；旧 Ping 向量不用于新连接。上游版本表是 2026-11-18 的核对快照，不代表以后安装的版本已通过同样验证。

---

[目录](README.md) · 上一篇：[标识符与链接](identifiers.md) · 下一篇：[发现](discovery.md)
