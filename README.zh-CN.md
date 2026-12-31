# MostBox：去中心化聊天与文件传输

[English](README.md) · 简体中文

[![CI](https://github.com/most-people/most/actions/workflows/ci.yml/badge.svg)](https://github.com/most-people/most/actions/workflows/ci.yml)
[![GitHub release](https://img.shields.io/github/v/release/most-people/most)](https://github.com/most-people/most/releases/latest)
[![npm version](https://img.shields.io/npm/v/most-box)](https://npmjs.com/package/most-box)
[![Node.js version](https://img.shields.io/badge/node-%3E%3D24-brightgreen)](https://nodejs.org)
[![License](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[下载](https://most.box/download) · [在线入口](https://most.box) · [X](https://x.com/MostBoxApp) · [开发与发行路线](docs/roadmap.md) · [文档入口](docs/README.md) · [验收指南](docs/acceptance.md) · [P2P 风险红线](docs/p2p-risk-boundaries.md) · [ST 邀请集成](docs/st-chat-join-integration.md) · [参与贡献](CONTRIBUTING.md) · [问题讨论](https://github.com/most-people/most/discussions)

**长期目标：成为能脱离创始人长期存在的公共协议。** 第三方能够依据公开规范实现兼容节点，自行运行基础设施，并接手维护与分发；官方服务不可用时，已有群体仍能通信，新节点仍能加入。该目标尚未完成整体验收，见[长期方案](docs/decentralization-plan.md)与[验证状态](docs/validation-status.md)。

本仓库提供协议规范、测试向量与参考客户端。当前优先补齐独立实现、基础设施接替和可靠性证据；客户端先验证全功能版，再适配海外和中国大陆 APP 商店版。商店是分发渠道之一。

项目仍处早期：1.0.0 之前不承担历史版本兼容，允许有明确版本边界的不兼容升级，不默认保留兼容分支或承诺旧数据迁移。自 1.0.0 起冻结当时的现行协议，只增不改，新能力用 `features` 协商，见[协议兼容与冻结策略](docs/decentralization-plan.md#协议兼容与冻结策略)。

MostBox 以去中心化 P2P 频道聊天为核心。用户加入频道交换消息，也可以发送 `most://` 文件链接；接收者从在线节点下载完整文件并重算 CID，校验通过后默认继续做种。

首批用户是愿意搭建远程节点、供朋友或公众使用的人。使用者通过这些节点聊天和传文件，群体自行维持可用性。产品追求像微信一样方便的聊天与文件传输体验；完全去中心化的长期目标以任何人可独立实现节点、基础设施可接替和维护可交接来验证，当前仍待验收。

群聊成员平权，只使用一个 `channelId` 标识并加入群。文字历史默认全部同步保存，界面按 100 条分页；附件点击下载、CID 校验后默认做种，空间清理主要针对本机附件。用户自行保管身份与已有数据，须能在原节点消失后换节点继续使用。完整规则、分页与清理设计及实现差异统一见[群聊模型](docs/chat-model.md)，这些要求仍须按候选版本验收。

因此，聊天保持在参与者之间传播；原发布者退出后，只要仍有至少一个下载者在线，新的接收者就可以继续下载同一份内容。

```text
加入 P2P 频道 -> 发送消息 -> 按需附加 most:// 文件 -> 下载并校验 CID -> 下载者继续做种
```

> CID 是 MostBox 唯一的内容身份。文件名和目录只用于展示与本地保存，不替代 CID 判断内容是否存在或可信。
>
> MostBox 不承诺永久保存或离线可用；可用性来自当前在线种子。知道 `most://` 链接的人即可尝试下载对应内容。
>
> 开发和上架边界见 [P2P 风险红线](docs/p2p-risk-boundaries.md)：MostBox 不做公开资源目录、内容搜索、推荐、官方种子库或侵权用途宣传。

## 验证核心闭环

1. 在两台设备上安装 [MostBox 客户端](https://most.box/download)，或运行 `npx most-box@latest`
2. 设备 A 发布一个文件并复制生成的 `most://` 链接
3. 设备 B 粘贴链接下载，确认 CID 校验通过并进入做种列表
4. 关闭设备 A；保持 B 在线，再用设备 C 下载同一链接

完整的本地回归步骤和通过标准见 [验收指南](docs/acceptance.md)。

## 核心能力与工具边界

| 入口 | 用户理解                                          | 协议边界                                        |
| ---- | ------------------------------------------------- | ----------------------------------------------- |
| 文件 | 发布文件、复制 `most://` 链接、下载校验并持续做种 | `most://` + CID 校验 + 下载后做种               |
| 聊天 | 按频道 ID 打开聊天，以 `/chat/#<channelId>` 分享  | 频道 ID 即权限；Channel + WebSocket + Hypercore |
| Web3 | 密钥、钱包和地址工具                              | 独立工具箱，不是聊天或文件传输的前置条件        |

## 在线入口

在线 Web 入口：[MostBox](https://most.box)

> Web 入口只负责连接已有 MostBox 节点；要在本机发布、下载、校验和持续做种，优先使用桌面客户端，或在本机运行 `npx most-box@latest` 启动完整节点。

## 立即使用

### 方式一：桌面客户端（推荐）与 Android App

前往 [MostBox 下载页](https://Most.Box/download) 下载 Windows、macOS、Linux 桌面端；Android 可从 [Google Play](https://play.google.com/store/apps/details?id=most.box) 安装或在下载页下载 APK，iOS 从 [App Store](https://apps.apple.com/app/id6843857137) 安装。桌面端与 Android 全功能开发版提供完整 MostBox 工具箱：文件发布、`most://` 链接接收、CID 校验、持续做种、频道聊天和 Web3 工具，并可按需连接远程 MostBox 节点。

### iOS / Android

iOS / Android 使用共享 React Native UI 和 Bare Worklet P2P 核心。当前先开发全功能版，包含本机与远程节点、身份、频道聊天、文件传输及独立工具，再按目标渠道适配商店版。海外 Android `most.box / 0.8.4` 已在 [Google Play](https://play.google.com/store/apps/details?id=most.box) 上架，海外 iOS `most.box` 已在 [App Store](https://apps.apple.com/app/id6843857137) 上架（中国大陆区与法国暂未供应）；中国大陆 Android 包名为 `most.people`（`inkbox` 配置），2026-11-26 已生成永久签名候选包并完成小文件前台接力烟测，完整合规与商店验收仍待完成。开发流程见 [Android 验收](docs/mobile-android-alpha.md)与[iOS 验收](docs/mobile-ios-feasibility.md)，功能完成情况和验证限制见[验证状态](docs/validation-status.md)。

移动端工程入口以 `app/` 子包为准，Android 与 iOS 共享 React Native UI 和 Bare Worklet P2P 核心。仓库根目录不提供 `android:start`、`android:test` 或 `android:build` 包装脚本，本地开发、测试和打包命令统一在子包目录执行：

```bash
cd app
npm install
npm start      # 启动 Expo Web，默认访问 http://localhost:2021
npm test       # 运行移动端 CID、most:// 和 Bare Worklet IPC 测试
npm run typecheck
npm run build  # 生成内部 Alpha APK 和 SHA256 校验文件
npm run build:release # 使用永久 App Signing Key 生成 GitHub Release APK
npm run build:store # 现有签名 APK 构建入口，不代表已完成商店适配
npm run build:play # 使用独立 upload key 生成 Google Play AAB
```

Expo 57 移动端子包建议使用 Node.js >= 24。

### 方式二：npm 包

适合开发、自托管或临时启动本机节点。请先安装 Node.js >= 24，然后运行：

```bash
npx most-box@latest
```

> 使用 `@latest` 确保每次运行最新版本。

启动后在浏览器打开 **http://localhost:1976**

## 需求

- 使用桌面客户端：无需单独安装 Node.js。
- 使用 `npx most-box@latest` 或本地源码开发：建议 Node.js >= 24。当前 TanStack Start static prerender 前端和 Electron 45 开发/打包都建议 Node.js >= 24。
- MostBox Web 界面只连接已有节点；在线入口或单独打开的浏览器页面不会替你启动 P2P 节点。
- MostBox 会创建本地身份用于本机数据隔离和 API 签名；这不是云端注册账号。

## 开发

```bash
git clone https://github.com/most-people/most.git
cd most
npm i
npm start
npm run server
```

开发模式需要两个进程：`npm start` 启动 TanStack Start 前端，默认访问 `http://localhost:2020`；`npm run server` 启动本地 daemon，默认监听 `http://localhost:1976`。在根目录运行 `npm run app` 启动 Expo Web（等同于 `cd app && npm start`），默认访问 `http://localhost:2021`；`npm run mohe` 启动墨盒网页版，默认访问 `http://localhost:2022`。三个前端可以同时运行。

### 浏览器来源白名单

daemon 默认允许 `https://most.box`，以及 `localhost` 和 `127.0.0.1` 的 HTTP 开发来源（端口 `2020`、`2021`、`2022`）和 daemon 自身端口的本地来源；与请求 Host 完全匹配的同源页面也可访问。其他部署域名（包括预览站 `https://pre.most.box`）可在启动 daemon 时通过 `MOSTBOX_ALLOWED_ORIGINS` 追加，保留默认来源，多个来源用英文逗号分隔。每项填写完整的来源（协议、域名和可选端口），不带路径，不使用通配符。

PowerShell：

```powershell
$env:MOSTBOX_ALLOWED_ORIGINS = 'https://web.example.com,https://admin.example.com'
npm run server
```

Linux / macOS：

```bash
MOSTBOX_ALLOWED_ORIGINS='https://web.example.com,https://admin.example.com' npm run server
```

该配置同时用于 HTTP 和 WebSocket 的来源检查，修改后需要重启 daemon。生产部署请在服务进程或容器的环境变量中设置；来源白名单不替代远程访问所需的邀请码和请求签名。

## 项目结构

前端源码集中在 `src/`：

- `src/routes/`：TanStack Router file-based routes。`index.tsx` 保留路由关键配置，`index.lazy.tsx` 加载页面组件。
- `src/features/`：页面和业务实现，例如聊天、文件分享、管理台和 Web3 工具箱。
- `src/components/`：跨功能共享 UI。
- `src/hooks/`、`src/lib/`、`src/stores/`、`src/styles/`：共享 hooks、工具、状态和样式。
- `src/lib/i18n/messages/*.ts`：按域拆分的中英文文案 catalog，由 `src/lib/i18n/messages.ts` 聚合。
- `server/`：daemon、HTTP API、P2P 引擎和协议测试。
- `app/`：Android/iOS 移动端应用和共享 Bare Worklet P2P 核心。

## 测试与格式化

```bash
npm run format        # 格式化全仓文件
npm run lint          # 运行 ESLint
npm run test:frontend # 运行前端轻量回归
npm test              # 运行全部后端测试
npm run test:unit     # 只运行后端单元测试
npm run test:protocol # 运行 CID / 发布 / 下载 / P2P 接力协议回归

cd app
npm test              # 运行 Android 子包协议和 IPC 测试
```

## 访问场景

| 场景       | 方式                               | 访问地址                |
| ---------- | ---------------------------------- | ----------------------- |
| 本地       | 桌面客户端或 `npx most-box@latest` | `http://localhost:1976` |
| 局域网/NAS | 监听 `0.0.0.0`，仅信任家庭局域网   | `http://NAS-IP:1976`    |
| 远程管理   | SSH 隧道 + `/admin/`               | `http://localhost:1976` |
| 外网       | Caddy 反向代理                     | `https://your-domain`   |

### 飞牛 OS / NAS 局域网部署

飞牛 OS 自带 Docker，可以把 NAS 变成一台 24 小时在线的 MostBox 做种机。推荐使用官方 Docker 镜像，容器启动时不会再临时安装 npm 包或 Debian 依赖。

你只需要准备两样东西：

- 飞牛 OS 已安装并启用 Docker。
- 知道 NAS 的局域网地址，例如 `192.168.31.107`。如果你是通过 `http://192.168.31.107:5666/` 打开飞牛 OS，那么 NAS 地址就是 `192.168.31.107`。

部署步骤：

1. 打开飞牛 OS 桌面的 **Docker**。
2. 找到 **Compose**、**项目** 或 **创建项目** 入口。
3. 项目名填写 `mostbox`。
4. Compose 内容整段复制下面这一块。
5. 保存并启动项目。

```yaml
services:
  mostbox:
    image: ghcr.io/most-people/most-box:0.9.5
    container_name: mostbox
    network_mode: host
    restart: unless-stopped
    environment:
      HOME: /data
    volumes:
      - /vol1/docker/mostbox/home:/data
```

启动后，在同一局域网的电脑或手机浏览器打开：

```text
http://你的NAS地址:1976
```

例如你的飞牛地址是 `192.168.31.107`，就打开：

```text
http://192.168.31.107:1976
```

看到 MostBox 页面后，就可以在 NAS 上发布文件。发布后点击文件卡片上的分享按钮，在 CID 页面复制 `most://<cid>?filename=...` 链接发给别人；下载者运行自己的 MostBox，粘贴链接下载。你的 NAS 会继续在线做种，关闭浏览器页面也不影响容器做种。

节点管理 `/admin/` 只对本机回环地址开放，局域网里的其他电脑和手机打不开。要管理 NAS 上的节点，按下方「远程管理节点」用 SSH 隧道转发 1976 端口后，在本机打开 `http://127.0.0.1:1976/admin/`；或者设置管理密码（见下）。

#### 管理密码（可选，0.9.4 起）

在 Compose 的 `environment` 里加一行，至少 8 位；留空或太短时节点拒绝启动：

```yaml
MOSTBOX_ADMIN_PASSWORD: 换成你自己的长密码
```

设置后，任何地址都要先验证，局域网和 NAS 本机也不例外：

- 主人：打开 `http://你的NAS地址:1976/connect/` 输入管理密码，即可使用并进入 `/admin/` 管理。管理登录 12 小时后或节点重启后失效。
- 家人和手机：用邀请码。第一次启动会自动生成一个，主人登录后点「分享给朋友」就能得到邀请链接和二维码。
- 不能在网页上改数据目录。
- 请用 NAS 的局域网地址或自己的 https 域名打开，`localhost` 页面不支持密码登录。
- http 不加密，只在信任的局域网里输入密码；从外面访问请用 https。

不设置这个变量时，一切和以前一样。

升级到新版本时，把 Compose 里的镜像 tag 改成新版本，然后重新拉取并启动：

```bash
docker compose pull
docker compose up -d
```

如果你之前用过旧的临时 `node + npx` 方案，且不需要保留旧数据，可以先停止项目并删除 `/vol1/docker/mostbox`，再按上面的 Compose 重新创建。

验证节点状态：

```bash
curl --noproxy "*" http://你的NAS地址:1976/api/node/status
```

常见问题：

- 页面打不开：先确认 Docker 项目状态是“运行中”，再确认访问的是 NAS 的局域网 IP 加 `:1976`。
- 镜像拉取失败：确认 NAS 能访问 `ghcr.io`，必要时只给 Docker 拉镜像配置代理；容器启动后不依赖 npm 或 apt。
- 数据目录：文件和节点数据保存在 NAS 的 `/vol1/docker/mostbox/home`，通常位于飞牛的第一个存储空间。
- 文件权限：0.9.2 之后的镜像以普通用户（UID 1000）运行。从旧版升级时，第一次启动会自动把数据目录改成这个用户所有，文件多时启动会慢一些。
- 安全提醒：`--host 0.0.0.0` 是给家庭局域网使用的。不要在路由器里把 `1976` 端口直接暴露到公网；需要公网 Web 入口时，请使用 HTTPS 反向代理，并在管理台配置远程访问邀请码。

### 远程管理节点

MostBox 默认只监听 `127.0.0.1`，无需开放端口即可安全运行。

要管理部署在远程服务器上的节点，使用 SSH 隧道将服务器的 1976 端口转发到本地：

```bash
ssh -L 1976:127.0.0.1:1976 user@your-server
```

然后在本地浏览器打开 `http://localhost:1976/admin/` 即可管理远程节点。

### 外网访问（Caddy）

```caddy
mostbox.example.com {
  reverse_proxy localhost:1976
}
```

开放到公网时，在 `/admin/` 中配置邀请码，远程请求必须携带有效邀请码。节点本身不做请求限流，邀请码请使用长随机串（如 `openssl rand -hex 16`），防刷交给前面的反向代理或 CDN。

**反向代理必须保留原来的 Host。** Caddy 默认保留；nginx 默认会改写，要加 `proxy_set_header Host $http_host;`，WebSocket 还要转发 `Upgrade` 和 `Connection`。没有保留 Host、又没设管理密码时，节点会把外来访问当成本机，任何人都能管理节点。

分享给朋友：连上远程节点后，在「连接节点」页点「分享给朋友」，复制邀请链接或让对方扫码。链接形如 `https://<网页地址>/connect/#node=<节点地址>&invite=<邀请码>`，可加 `&to=/games/` 指定连上后打开的页面。参数放在 `#` 后，不会发给服务器、不进访问日志；打开后页面会先从地址栏清除再连接。链接就是凭证：可以给每位朋友配不同的邀请码（`remoteInvites` 支持多个），想收回时只删那一个。

## 核心功能

1. **CID 优先的 P2P 文件发布**
   - 采用标准 IPFS UnixFS Chunking 算法计算 CID v1
   - 相同文件生成一致的 CID 链接
   - CID 决定做种 topic、Hyperdrive 存储 key 和下载校验结果；文件名变化不改变内容身份

2. **大文件流式传输**
   - 支持 GB 级别超大文件的发布与下载

3. **完整性校验**
   - 下载完成后自动验证 CID，防止数据篡改

4. **自定义 most:// 链接**
   - 分享文件生成 `most://<cid>` 格式链接
   - 接收方通过链接直接下载，无需其他配置

5. **P2P 频道聊天**
   - 默认创建 128 位、26 位小写 base32 随机频道 ID，也可使用 3-30 位自定义 ID；输入不区分大小写并统一转为小写
   - 通过 `/chat/#<channelId>` 分享，知道频道 ID 的人即可读取历史、发送消息和加入语音
   - peer 必须先完成绑定当前连接的频道 ID 挑战证明；仅知道派生 topic 不能获取频道 metadata 或 writer core key
   - 消息、附件和语音信令通过 P2P Channel 明文复制，不提供应用层端到端加密
   - 原生或自定义客户端接入见 [HTTP/WebSocket 聊天协议](docs/native-chat-protocol.md)，包括稳定历史分页、发送幂等和订阅确认

6. **网络连通性测试**
   - 内置 Ping 工具检测 P2P 网络状态

## 常见问题

### 文件存储在哪里？

文件以 **P2P 方式** 保存在分享者和接收者的设备上。每个做种节点都持有完整文件副本；MostBox 不会把文件集中上传到云端服务器。

### 双方都无法打洞时怎么办？

默认不使用中继。桌面/daemon 可在节点配置的 `relayPublicKey` 中填写自己运行或信任的盲中继公钥（中继程序见 `scripts/blind-relay.js`，默认最多 256 个并发会话、每个对端公钥 16 个、每会话转发 10 GiB，可用 `--max-sessions`、`--max-sessions-per-peer`、`--max-session-bytes` 调整，0 为不限）：只在本机 NAT 随机分配端口或打洞失败时转发双方的加密连接（之后若打洞成功会改为直连），中继看不到文件和消息内容，但能看到双方 IP、公钥、连接时间和流量。MostBox 移动 App 的内置节点可在「节点 → 诊断 → 盲中继（高级）」填写同样的公钥，重启 App 后生效；墨盒（大陆商店版）不提供此设置。详见[隐私政策](PRIVACY.md)。

### 节点配置在哪里？能不能不用默认的引导节点？

桌面/daemon 的节点配置是 `~/.most-box/config.json`（Windows 为 `%USERPROFILE%\.most-box\config.json`），默认数据目录是 `~/most-data`，可在 Web 管理台「设置」中修改。`node` 下的常用字段：`host`、`capacityBytes`、`maxFileSizeBytes`、`remoteInvites`、`relayPublicKey`，以及 `bootstrap`。

`bootstrap` 是 DHT 引导节点列表（`host:port` 或 `ip@host:port`），留空使用上游公共引导节点。群体可以在一台有公网 IPv4 的主机上运行 `node scripts/dht-bootstrap.js --host <公网IP>`（默认引导端口 49800，另起 8 个常驻 DHT 节点于 49790–49797，这些 UDP 端口都要放行入站），再让成员节点填写 `<公网IP>:49800`，修改后重启生效。只运行一个 `DHT.bootstrapper` 不够：与上游隔离的 DHT 里公网节点太少，NAT 后的节点无法得知自己的地址，也找不到彼此。完整步骤见[自建引导节点与中继](docs/self-hosting.md)。手机在「节点 → 诊断」中设置。

### 如何分享文件给其他人？

1. 打开 MostBox 桌面客户端，或运行 `npx most-box@latest` 后打开本机 Web 界面
2. 使用本地身份登录
3. 上传文件或文件夹
4. 点击「复制链接」获取 `most://<cid>` 链接
5. 将链接发送给接收者

### most:// 链接是什么？

`most://` 是 MostBox 自定义的协议链接，完整格式为 `most://<cid>?filename=...`。CID 决定要下载和校验的内容；`filename` 只是建议展示名或本地保存路径。

### 为什么 Web 界面需要登录？

这里的登录是本地身份，不是云端账号注册。MostBox 用它隔离同一节点上的不同用户文件列表，并为本地 HTTP API 请求生成短期签名；知道 `most://` 链接的人仍然可以尝试下载对应 CID 内容。

### 换设备或丢了设备怎么办？

MostBox 没有备份文件，也没有云端副本：登录同一账号的设备会自动同步群、文件列表和资料，聊天记录在每台加入群的设备上。换设备时用原来的用户名和密码登录，只要还有一台旧设备在线就能恢复。资料页显示已同步的设备数，只有一台时会提示风险；想让某台设备持有全部文件内容，打开“在这台设备上保存我的全部文件”。详见[换设备与恢复](docs/account-recovery.md)。

### 支持大文件吗？

支持。目前默认单文件上限为 **10GB**，可在本地节点策略中调整；传输采用流式处理，内存占用低。

### 频道聊天是什么？

频道聊天是 MostBox 的 P2P 即时通讯功能：

- 可以生成 16 字节、26 位小写 base32 频道 ID
- 也可以输入 3-30 位字母、数字、下划线或连字符组成的自定义 ID；ID 不区分大小写并统一转为小写
- 分享链接固定为 `https://most.box/chat/#<channelId>`，与当前打开的页面地址无关，打开链接会自动加入频道；连接的是 https 远程节点时，链接改为 `https://most.box/connect/#…` 并附带该节点和邀请码；http 远程节点仍用当前页面或节点地址，因为浏览器不允许 https 页面访问它
- 房间备注只保存在本地用于展示，不参与频道发现
- 消息通过 P2P Channel 明文复制，附件仍按 `most://` CID 下载和校验

频道 ID 是 bearer capability：peer 需要通过绑定当前连接双方公钥和随机挑战的持有证明，才能接收频道 metadata 和 writer core key；单独拿到派生 topic 不会被授权。知道原始 ID 仍拥有读取历史、发送消息和加入语音的能力。随机 ID 难以猜测，但自定义短 ID 的强度由创建者负责；ID 泄露后只能创建新频道。MostBox 不防拥有 daemon、数据目录访问权或已经加入频道的 peer 读取消息。

### 如何使用频道聊天？

1. 打开 `/chat/`，点击「加入聊天」
2. 弹窗会自动生成新的高熵 ID；也可输入已有聊天 ID/分享链接，或点击随机按钮重新生成
3. 点击「加入」；已有 ID 会加入对应聊天，新随机 ID 会创建聊天
4. 在聊天设置中复制 `https://most.box/chat/#<channelId>` 分享链接
5. 开始发送文本、附件或加入语音

### 如何在其他设备上下载文件？

优先安装桌面客户端；桌面端内置完整 P2P 节点，无需 Node.js。

如果要用 npm 入口，请确保设备已安装 Node.js >= 24 后运行：

```bash
npx most-box@latest
```

浏览器访问 `http://localhost:1976`，输入链接即可下载。

在线 Web 入口只能连接已有节点；它本身不提供本机发布、下载校验或持续做种能力。

## 技术栈

- **前端**: React 19, Vite, TanStack Start static prerender, TanStack Router, TypeScript, Zustand, Lucide React
- **后端**: Hono + @hono/node-server + WebSocket
- **P2P**: Hyperswarm 4.x, Hyperdrive 13.x, Corestore 7.x
- **桌面**: Electron 45, electron-builder
- **移动端**: Expo 57, React Native 0.86, react-native-bare-kit / Bare Worklet
- **测试**: Node.js built-in test runner

## CI/CD

发布前先完成发版提交，再推送 tag 触发自动构建。每次发版必须更新 `CHANGELOG.md`，并将版本号同步到根目录 `package.json` / `package-lock.json`、`app/package.json` / `app/package-lock.json`、`app/app.json` 和文档里的 Docker 示例 tag；`app/app.json` 的 Android `versionCode` 与 iOS `buildNumber` 也必须同步，例如 `0.4.8` 对应 `408`。Android APK 文件名虽然由发布 tag 驱动，但移动端子包版本和 Expo 可见版本也要每次一起更新。`npm run check:versions -- --tag vx.x.x` 会检查这些版本和移动端构建号；本地 iOS 原生工程存在时也会校验其版本，并由 `app` 下的 `npm run bundle:ios` 自动同步。

Expo Web 生产入口由 Cloudflare Pages 直接连接 `most-people/most` 仓库：production branch 为 `main`，Root directory 应设置为 `app`，Build command 为 `npm run build:web`，Build output directory 为 `web-dist`。若 Pages 后台仍使用旧值 `mobile`，需先改为 `app`；仓库修改不会自动同步后台配置。推送到 `main` 后由 Pages 自动构建并发布到 `https://app.most.box`，不使用 GitHub Actions 或 Cloudflare API Token。

墨盒网页版用同一份代码、按 `inkbox` 配置构建：`npm run build:web:mohe`，输出到 `web-dist-mohe`，由另一个 Cloudflare Pages 项目从 `main` 发布到 `https://mohe.most.box`（Root directory 同为 `app`）。它仍须连接 MostBox 节点，节点要在 `MOSTBOX_ALLOWED_ORIGINS` 追加 `https://mohe.most.box`；墨盒的 APP 备案号只用于 APP，网页不显示。

### 安装包自带源码

每个 MostBox 安装包都带有构建它的那份源码，GitHub 仓库不可用时仍可取得：桌面端、网页、npm 和 Docker 在「关于」页点「下载源代码」，手机 App 与 app.most.box 在「我」→「关于 MostBox」点「保存源代码」（手机 App 无需联网）。墨盒不带源码。

源码包由 `scripts/pack-source.mjs` 在构建时自动生成，无需手动操作：网页构建写入 `out/mostbox-source.zip`，移动端由 `app/metro.config.cjs` 写入 `app/assets/source.zip`。在 git 仓库里只打包已提交的文件，因此正式包要在提交后构建；没有 `.git` 时（Docker，或直接用源码包再构建）按 `.gitignore` 取文件，这时仍需安装 git。不含 git 历史、`docs/evidence` 和 `app/store-assets`；依赖仍要从 npm 安装。

### Code signing policy

MostBox 的 Windows 发布签名按 [代码签名政策](CODE_SIGNING_POLICY.md) 管理。项目正在申请 SignPath Foundation 开源代码签名；只有带有有效 Authenticode 签名的产物才会标记为已签名。Free code signing provided by SignPath.io, certificate by SignPath Foundation.

发布新版本：

```bash
# 更新版本文件并提交后
git tag -a vx.x.x -m "MostBox vx.x.x"
git push origin vx.x.x
```

发布只需推送 tag，Release 与 Docker workflow 由 `v*` tag 触发，不依赖推送 `main`。

需要重建已有版本时，可在 `main` 手动运行 Release workflow，并将 `tag` 输入设为对应的发布 tag；各构建任务会检出该 tag 的源码，复用已发布的 npm 包，并补齐安装包与 R2 镜像。

触发后自动执行：

1. **npm 包发布** — 发布 `most-box` 到 npm registry
2. **Windows 打包** — 分别构建 `.exe` 安装包（x64 / arm64）并上传 Release
3. **macOS 打包** — 构建 `.dmg` 安装包（x64 + arm64），用 Developer ID 签名并经 Apple 公证，核验通过后上传 Release
4. **Linux 打包** — 构建 `.AppImage` 安装包（x64 + arm64）并上传 Release
5. **Android 打包** — 使用固定的永久 App Signing Key 构建 Android `.apk` 和 SHA256 校验文件并上传 Release
6. **下载镜像** — 将 Release 资产同步到 Cloudflare R2，生成 `releases/latest.json`，并在新版本校验成功后删除旧版本安装包
7. **清单签名（半自动）** — Release 完成后，负责人在保管私钥的电脑上运行 `npm run release:sign -- --key <私钥>`：核对清单与 GitHub Release、离线签名、上传 `latest.json.sig` 并从公开地址复核；签名上传前桌面客户端不会提示新版本，步骤见[更新清单签名](docs/release-signing.md)

GitHub Release 是可信备用源；下载页优先读取 R2 的 `releases/latest.json` 并使用 R2 下载链接。

### 分支保护

`main` 不设分支保护，可直接推送；推送后 `most.box`、`app.most.box` 和 `mohe.most.box` 会同时按 `main` 重新部署。客户客服入口 `support.most.box` 从 `support` 分支部署，因此保护规则只加在 `support` 上（经典分支保护规则，规则名为 `support`），用于阻断误推和误合。

`support` 当前生效的规则：

- **Require a pull request before merging**：禁止直接 `push` 到 `support`，`git push --force` 同样被拒。
  `Require approvals` 保持不勾选（即 0 人批准）。单人维护时作者无法批准自己的 PR，设成 1 会把维护者锁死。
- **Do not allow bypassing the above settings**：规则对管理员同样生效，误推时自己也不能绕过。
- **Allow force pushes** 关闭：不允许强推覆盖 `support` 历史。
- **Allow deletions** 关闭：不允许删除 `support` 分支。

不启用 Require status checks：CI 只在 `main` 的推送和 PR 上运行，`support` 的 PR 不会产生检查结果，设为必需会让 PR 永远无法合并。需要时先在 `.github/workflows/ci.yml` 的触发分支中加入 `support`，再勾选必需检查。

更新客服入口必须走分支和 PR，并先评估对客户节点的影响：

```bash
git push origin <commit>:support-update
# 在 GitHub 开 PR（support-update → support），确认后合并
```

误推 `support` 时服务端直接拒收（`remote rejected ... protected branch hook declined`），远程 `support` 不变，本地提交也不受影响。

需要绕过 PR 紧急修复 `support` 时，在 Settings → Branches 打开该规则，临时取消勾选 `Require a pull request before merging` 并保存，推送完成后立刻重新勾选并保存；这是唯一后门，只有仓库 admin 能改动，改动会记入仓库审计日志。

### 配置 Secrets

R2 发布资产使用独立公开桶，默认 bucket 为 `most-box-releases`，默认公开域名为
`https://download.most.box`。该桶只存放公开的版本安装包和 manifest。
Release workflow 不设置 Infrequent Access，R2 对象保持默认 Standard 存储层，并在上传后用
`head-object` 校验存储层与缓存头。版本化安装包使用
`public, max-age=31536000, immutable`；`releases/latest.json` 使用
`public, max-age=60, stale-while-revalidate=300`。
R2 只保留最新版本：新版本安装包和 manifest 上传并校验成功后，Release workflow 会删除
`releases/` 下除当前版本目录、`latest.json` 和 `latest.json.sig` 以外的对象。GitHub Release 仍保留历史版本，
可作为回退下载源。
桶级 CORS 是持久基础设施配置，只在规则变更时使用具备 `PutBucketCors` 权限的管理密钥运行
`npm run r2:cors`。Release workflow 不需要桶级管理权限，而是在上传完成后严格验证公开域名对
`https://most.box` 和 `https://most-people.com` 的 GET 与 OPTIONS 响应；也可以随时运行
`npm run r2:verify-cors` 复查当前配置。
新发版只在 manifest 和 R2 中发布当前系统可手动打开的 installer（Windows `.exe`、
macOS `.dmg`、Linux `.AppImage`、Android `.apk`），不再发布 updater / blockmap 资产。
需要临时复查线上对象时，可手动运行 GitHub Actions 的 `Verify R2 Release` workflow；
它复用仓库 R2 secrets 做只读 `head-object` 检查，不需要在本机输入 R2 密钥。

在仓库 Settings → Secrets and variables → Actions 中添加：

| Secret                              | 说明                                                          |
| ----------------------------------- | ------------------------------------------------------------- |
| `NPM_TOKEN`                         | npm 发布令牌（`npm token create` 生成）                       |
| `MOSTBOX_ANDROID_KEYSTORE_BASE64`   | 永久 Android App Signing Key 的 Base64 内容                   |
| `MOSTBOX_ANDROID_KEYSTORE_PASSWORD` | Android keystore 密码                                         |
| `MOSTBOX_ANDROID_KEY_ALIAS`         | Android App Signing Key alias                                 |
| `MOSTBOX_ANDROID_KEY_PASSWORD`      | Android App Signing Key 密码                                  |
| `MOSTBOX_MAC_CERTIFICATE_BASE64`    | Developer ID Application 证书（`.p12`）的 Base64 内容         |
| `MOSTBOX_MAC_CERTIFICATE_PASSWORD`  | `.p12` 密码                                                   |
| `MOSTBOX_APPLE_API_KEY_BASE64`      | 公证用 App Store Connect 团队 API 密钥（`.p8`）的 Base64 内容 |
| `MOSTBOX_APPLE_API_KEY_ID`          | 该 API 密钥的 Key ID                                          |
| `MOSTBOX_APPLE_API_ISSUER`          | 该 API 密钥的 Issuer ID                                       |
| `R2_ACCOUNT_ID`                     | Cloudflare 账户 ID                                            |
| `R2_ACCESS_KEY_ID`                  | R2 S3 API Access Key ID                                       |
| `R2_SECRET_ACCESS_KEY`              | R2 S3 API Secret Access Key                                   |
| `R2_BUCKET`                         | 可选；默认 `most-box-releases`                                |
| `R2_PUBLIC_BASE_URL`                | 可选；默认 `https://download.most.box`                        |

下载页默认读取 `https://download.most.box/releases/latest.json`。部署环境可额外配置
`VITE_R2_PUBLIC_BASE_URL` 覆盖公开域名，或直接配置
`VITE_RELEASE_MANIFEST_URL` 指向指定的 `latest.json`。清单不可用时的回退下载页可用
`VITE_RELEASE_FALLBACK_URL` 替换（默认本项目 GitHub Releases）；网页分享链接
`/cid/<cid>` 和聊天分享链接的站点可用 `VITE_CID_SHARE_ORIGIN` 替换（默认 `https://most.box`）。
语音打洞的 STUN 服务器可用 `VITE_STUN_URLS`（逗号分隔，默认公共 `stun:stun.l.google.com:19302`）替换。第三方自行发行时用这些变量换成自己的站点，不依赖官方域名。

## 社区

- **使用帮助与讨论**：[GitHub Discussions](https://github.com/most-people/most/discussions)
- **确认过的 Bug**：[GitHub Issues](https://github.com/most-people/most/issues)
- **参与开发**：[贡献指南](CONTRIBUTING.md)
- **支持范围**：[支持说明](SUPPORT.md)
- **安全问题**：[私密报告漏洞](https://github.com/most-people/most/security/advisories/new)
- **社区规范**：[贡献者公约](docs/CODE_OF_CONDUCT.md)

## 许可证

MIT
