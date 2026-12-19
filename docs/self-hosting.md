# 自建引导节点与中继

给想让自己的群体不依赖上游公共引导节点、不依赖任何官方服务器的运营者。MostBox 代码里不内置任何中继，默认使用 Holepunch 的上游公共引导节点；下面两项都由你自己运行，替换方式只是改节点配置。验证结果见[验证状态](validation-status.md)“真实网络 F5 接力与自建引导节点”，验收要求见[公共协议独立性验收 P2](acceptance.md#p2创始人退出与新节点加入)。

## 需要什么

- 一台有公网 IPv4 的 Linux 主机，Node.js ≥ 24，本仓库源码（`npm ci`）。
- 入站 UDP 放行。云主机的“安全组 / 防火墙”通常默认不放行 UDP，需要在控制台另加规则；只放行主机防火墙不够。下文默认端口为 49790–49800（引导与 DHT 节点）和 49740（中继，可选）。
- 放行后可从别处验证：节点能 ping 通即说明 UDP 可达，见下文“检查”。

## 1. DHT 引导节点

```sh
node scripts/dht-bootstrap.js --host <公网IPv4>
# 默认：引导 UDP 49800，另起 8 个常驻 DHT 节点于 49790–49797
# 可改：--port 49800 --nodes 8 --first-node-port 49790
```

**不要只运行一个 `DHT.bootstrapper`。** 节点只填你的引导地址时，它们组成一个与上游隔离的 DHT。网络里只有一个公网节点时，NAT 后的节点无法得知自己的地址，公告与打洞消息也无处转发，实测文件接力 2/2 失败；加上 8 个常驻节点后 60/60 成功。群体里如有其他公网可达、长期在线的主机，也可以各运行一份，并把它们都写进配置。

用进程管理器常驻运行（例如 `pm2 start scripts/dht-bootstrap.js --name most-dht -- --host <公网IPv4>`）。重启后引导地址不变。

## 2. 盲中继（可选）

只有双方都在端口随机分配的 NAT 后、无法打洞时才需要。中继转发加密连接，看不到内容，但能看到双方 IP、公钥、时间和流量；风险与坏中继能做的事见[P2P 风险红线 · 志愿中继](p2p-risk-boundaries.md#志愿中继)。

```sh
node scripts/blind-relay.js --seed-file /var/lib/most-relay/seed --port 49740 \
  --bootstrap '["<公网IPv4>:49800"]'
# 首行输出 relayPublicKey，告诉要用它的人
# 上限默认 256 个并发会话、每个对端 16 个、每会话 10 GiB（--max-sessions 等可改）
```

种子文件即中继身份：保存好，泄露后他人可冒用该公钥。不加 `--bootstrap` 时中继使用上游引导。

## 3. 让节点使用它们

| 客户端               | 引导节点                                                             | 中继公钥                                       |
| -------------------- | -------------------------------------------------------------------- | ---------------------------------------------- |
| 桌面 / daemon        | `~/.most-box/config.json` 的 `node.bootstrap`，或 Web 管理台「设置」 | `node.relayPublicKey`                          |
| MostBox 移动内置节点 | 「节点 → 诊断 → DHT 引导节点（高级）」                               | 「节点 → 诊断 → 盲中继（高级）」（墨盒不提供） |
| 移动远程节点模式     | 由所连的远程节点决定                                                 | 同左                                           |

```json
{
  "node": {
    "bootstrap": ["<公网IPv4>:49800"],
    "relayPublicKey": "<64 位十六进制>"
  }
}
```

修改后重启生效。群里所有成员要填同一组引导地址，否则会落在不同的 DHT 里互相找不到。

## 4. 检查

- **UDP 可达**：在主机上 `tcpdump -ni any udp port 49800`，从外网节点启动时应能看到包；看不到说明云防火墙还在拦。
- **文件接力**：`scripts/real-network-relay.js` 把发布者、接力种子、新节点分别放在本机或经 SSH 的主机上，每轮都用空数据目录，例如 `--bootstrap <公网IPv4>:49800 --runs 30`，再用 `node scripts/relay-churn.js --summarize <log>` 计算成功率与发现时间。
- **聊天**：`scripts/chat-chaos-net.js --placement ... --bootstrap <公网IPv4>:49800` 把四个聊天节点分布到多台主机，注入 kill -9、重启与分区后检查 C1–C4。

## 不在本页范围

- 代替上游 Holepunch 协议栈本身：引导节点与中继仍是上游 `hyperdht` / `blind-relay` 的实现，只是由你运行。
- 节点发现名单、中继公告、自动选择中继：尚未设计，见[长期方案 3.1](decentralization-plan.md#阶段-3去掉对创始人的依赖)。
