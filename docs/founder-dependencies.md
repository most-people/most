# 创始人与官方服务依赖清单

清点日期：2026-12-01（`pre` 分支）；2026-12-06 在 `feat/data-custody` 上按同一范围复核（见第三部分末尾）。对应[长期方案 · 阶段 3.6](decentralization-plan.md#阶段-3去掉对创始人的依赖)。本文只记录现状与建议，不代表已修改；改动按条目单独实施和验证。扫描范围为运行时代码与 CI，不含 `node_modules`、测试、构建产物和 Markdown 文档。

## 结论

P2P 核心（`server/src`、`app/backend`）**没有**依赖创始人运营的服务器：

- 没有内置中继：`relayPublicKey` 默认为空。
- 没有托管的默认远程节点。
- 没有远程推送、统计或崩溃上报。
- 代码里没有写死创始人或管理员的公钥。
- DHT 引导节点用的是上游 Holepunch 的公共节点，而且**不可配置**。

官方域名和账号失效后，受影响的是更新提示、网页下载链接、`https://most.box/cid/...` 网页分享链接、移动端的法律与支持链接，以及发行渠道。其中两项存在信任风险：发布清单没有签名，`most.box` 在 Origin 白名单里删不掉。

## 一、运行时依赖

| #   | 位置                                                                             | 内容                                                                                                | 官方服务消失后                                                                      | 可配置                                                                             | 建议                                                                                                 |
| --- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| R1  | `server/src/config.js:45-49`；`app/backend/mobile-core.mjs:110-114`              | DHT 引导：上游 `node1-3.hyperdht.org`（固定 IP）                                                    | 不受 MostBox 服务影响；Holepunch 引导失效时新节点无法发现（硬失败）                 | 仅构造参数 `options.bootstrap`（测试用）；无配置项、无环境变量，移动端完全不可配置 | **优先**：增加节点配置 `bootstrap`（桌面与移动），缺省仍为上游；修复 R2                              |
| R2  | `server/src/index.js:741`                                                        | P2P ping 的 swarm 写死 `SWARM_BOOTSTRAP`（P2P Ping 已于 2026-12-14 移除）                           | 即使传入 `options.bootstrap`，这里仍连上游                                          | 否                                                                                 | 改用 `this.#options.bootstrap`（缺陷）                                                               |
| R3  | `server/src/http/access.js:1-8`                                                  | 默认允许的 Origin 包含 `https://most.box`、`https://pre.most.box`                                   | 功能不受影响（节点自带 UI）；域名易主后，新主人的网页仍被当作可信来源去访问本机节点 | `MOSTBOX_ALLOWED_ORIGINS` 只能追加，不能移除默认值                                 | **优先**：默认只保留本机来源，官方站点改为显式配置；同步核对部署流程中的 Origin 配置                 |
| R4  | `electron/updateChecker.js:8-11`；`electron/main.js:209-273`                     | 启动时从 `download.most.box` 拉取更新清单；允许的下载主机为 `download.most.box` 和整个 `github.com` | 静默跳过，用户收不到新版提示                                                        | 环境变量 `MOSTBOX_RELEASE_MANIFEST_URL`，普通用户实际用不上                        | **优先**：清单签名或至少把 GitHub 路径限定到项目仓库；清单地址可在设置中改；失败时提示“无法检查更新” |
| R5  | `src/lib/shareLink.ts:3, 29-31` → `CidPage.tsx:223`                              | 网页分享链接固定为 `https://most.box/cid/<cid>`                                                     | 接收方打开的是失效站点；`most://` 链接不受影响                                      | 否                                                                                 | 改用当前访问的 origin，或在节点配置中指定；`most://` 仍为主链接                                      |
| R6  | `src/lib/downloadOptions.ts:49-51, 135-145`                                      | 下载页清单来自 `download.most.box`，失败时回退到 GitHub Releases                                    | 两者都失效则下载链接全部失效                                                        | 构建时 `VITE_RELEASE_MANIFEST_URL`、`VITE_R2_PUBLIC_BASE_URL`；GitHub 地址写死     | GitHub 地址也改为构建时可配置                                                                        |
| R7  | `app/product-profiles.json:10-12, 31-33` → `app/src/privacy/legalUrls.ts:3-6`    | 移动端隐私、条款、支持、账号删除链接（`most.box`、`most-people.com`）                               | 应用仍可用，链接失效；影响商店合规（账号删除入口）                                  | 构建时按 product profile                                                           | 维持构建时配置；接手发行者在自己的 profile 中替换                                                    |
| R8  | `app/src/privacy/legalUrls.ts:7` → `ChatScreen.tsx:1180`                         | 举报邮箱 `dev@most.box`                                                                             | 举报发往失效邮箱                                                                    | 否                                                                                 | 移入 product profile                                                                                 |
| R9  | `public/privacy/`、`support/`、`terms/`；`AboutPage.tsx:226`；`DownloadPage.tsx` | 静态法律页、仓库、npm 与 Docker 镜像链接                                                            | 只是信息性链接失效                                                                  | 否                                                                                 | 低优先级，随发行交接（5.5）处理                                                                      |
| R10 | `src/hooks/useVoiceRoom.ts:8-10`                                                 | 语音 STUN 用 Google `stun.l.google.com`；没有 TURN                                                  | 第三方服务，与创始人无关；不可达时只能局域网或直连                                  | 否                                                                                 | 按阶段 3.5 改为可配置                                                                                |
| R11 | `src/components/PingPanel.tsx`（网络测速页）                                     | 品牌图标运行时从 `api.iconify.design` 加载                                                          | 第三方服务，与创始人无关；加载失败时显示本地 lucide 图标                            | 否                                                                                 | 已降级，不改；测速目标本身就是外部站点                                                               |
| R12 | `app/src/features/node/AboutMostBox.tsx`（墨盒）                                 | 备案号链接 `beian.miit.gov.cn`                                                                      | 只是信息性链接                                                                      | 按 product profile 只在墨盒显示                                                    | 不改                                                                                                 |

不需要修改的常量：`LINK_PARSE_BASE_URL = 'https://most.box/'`、`auth.js` 和 `identity.ts` 里用于路径规范化的 `most.box`、钱包盐 `/most.box/`、头像种子和证书域串。这些只是解析基准或协议、身份常量，不会发起网络请求。**修改它们会破坏身份与签名兼容**，不能当作“去官方化”处理。

已确认不存在依赖的项：中继（默认空，`node.relayPublicKey` 可配置）、默认远程节点（只有用户手动填写）、Universal Links / App Links（只用 `most://` scheme）、expo-updates、远程推送、统计或崩溃 SDK、内置管理员（节点管理只对本机回环地址开放，没有管理员账号）。

## 二、构建与分发依赖

这部分属于阶段 5.5「维护与发布交接」，接手者需要用自己的账号和签名替换，不能也不应共享：

| 项              | 位置                                                                                     | 风险                                                                                        |
| --------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| GitHub Releases | `.github/workflows/release.yml`                                                          | 下载回退链接依赖 `most-people/most` 仓库                                                    |
| npm `most-box`  | `release.yml:85-125`（OIDC 可信发布）                                                    | npm 分发绑定在创始人的包所有权上                                                            |
| Android 签名    | `release.yml:327-343` secrets；`app/scripts/verify-apk-signature.mjs` 固定证书指纹       | 密钥库丢失后，新包无法覆盖安装已有版本；第三方发行必须换签名，用户需要重装或迁移            |
| Cloudflare R2   | `release.yml:396-560`、`verify-r2-release.yml`；`R2_*` secrets                           | 为 R4、R6 的更新清单供数                                                                    |
| Docker 镜像     | `.github/workflows/docker.yml`；`docker-compose.example.yml`                             | `ghcr.io/most-people/most-box` 绑定 GitHub 组织                                             |
| 商店与 EAS      | `app/eas.json`、`app/app.json`、`product-profiles.json`                                  | 包名、Bundle ID 和商店账号属于创始人与公司（已在已知限制中说明）                            |
| 网页托管        | `public/_redirects`（静态托管）；部署流程不在仓库中                                      | `most.box` 的部署方式在仓库里看不到，接手者无法复现；需要补充公开的部署说明                 |
| 桌面签名        | Windows 无签名配置；macOS 见 `mac-build.yml`，`MOSTBOX_MAC_*`、`MOSTBOX_APPLE_*` secrets | macOS 证书和公证密钥属于公司 Apple 账号，第三方发行须换成自己的；Windows 用户无法验证发布者 |

## 三、处理进度

- 2026-12-02（未提交、未发版）：
  - **R1、R2 已改**：节点配置 `config.json` 的 `node.bootstrap`（字符串数组，`host:port` 或 `ip@host:port`，空即上游默认；也可在 Web 管理台「设置」或 `POST /api/node/config` 修改，重启生效）；P2P ping swarm 改用同一配置；移动核心接受 `bootstrap` 参数；App「节点 → 诊断」新增“DHT 引导节点（高级）”设置，保存后重启生效（未真机验证）。测试：`server/tests/unit/nodeConfig.test.js`、`server/tests/integration/swarmBootstrap.test.js`（修复前失败）、`app/backend/mobile-core.test.mjs`。
  - **R4 部分已改**：`github.com` 下载地址只接受 `/most-people/most/releases/` 路径。
  - **R4 清单签名已改**（私钥由负责人离线保管，2026-12-02 决定）：桌面版只采用带有效 Ed25519 分离签名（`latest.json.sig`）的清单；签名由负责人本机生成，CI 只验签并上传。公钥尚未生成，`electron/releaseKeys.js` 为空期间桌面版不提示更新；下一次发版前须生成密钥并填入公钥。步骤见[更新清单签名](release-signing.md)。
  - **R5、R6 已改**：构建变量 `VITE_CID_SHARE_ORIGIN`（网页分享链接站点，2026-12-27 起也用于聊天分享链接）、`VITE_RELEASE_FALLBACK_URL`（回退下载页），默认值不变，说明见 README CI/CD 小节。
  - **R10 已改**：构建变量 `VITE_STUN_URLS`（逗号分隔），默认仍为公共 STUN；仍无 TURN 中继兜底。
  - **R8 已改**：举报邮箱移入 `app/product-profiles.json` 的 `reportEmail`；MostBox 仍为 `dev@most.box`，墨盒为 `most-people@qq.com`（负责人 2026-12-02 指定）。接手发行者在自己的 profile 中替换。
  - **R3 不改，保留默认值**（负责人 2026-12-21 决定，撤销 2026-12-02 只进 `pre` 的改动）：`most.box` 是去中心化域名，不存在易主风险，`https://most.box`、`https://pre.most.box` 继续作为默认允许的来源；其他部署域名仍经 `MOSTBOX_ALLOWED_ORIGINS` 追加。客户节点升级无需额外配置。
  - **R3 部分调整**（负责人 2026-12-27 决定）：默认来源只保留 `https://most.box`，移除 `https://pre.most.box`；要用预览站的节点须在 `MOSTBOX_ALLOWED_ORIGINS` 手动添加。

- 2026-12-06 复核（`feat/data-custody`，上述改动均已提交、未推送、未发版）：
  - 重新扫描 `server/src`、`app/src`、`app/backend`、`electron`、`src`、`.github` 与 Docker 文件中的外部地址。新增 R11（测速页图标，第三方、可降级）、R12（墨盒备案号链接，信息性）；Web3 工具箱的 `debank.com` 链接属于阶段 5.1 移出范围，不计入。
  - 核实为解析基准、不发请求的常量：`src/lib/chatJoinToken.ts` 的 `parseChatJoinTokenInput` 默认 `https://most.box`（邀请链接由当前页面 origin 生成）、`ChatJoinDemoPage.tsx` 的预渲染回退 origin，与上文 `LINK_PARSE_BASE_URL` 同类。
  - 降级行为：更新检查失败只记录日志并跳过（`electron/main.js` `checkForUpdates`）；下载清单取不到时回退到 GitHub Releases 列表（`src/lib/downloadOptions.ts`）；引导节点、中继、STUN、分享与下载站点均可配置。没有发现官方服务缺失时功能直接失败的运行时路径；上游 DHT 引导不可达仍是硬失败，须配置 `node.bootstrap`。
  - 仍待办：R4 公钥须由负责人在下一次发版前生成并填入 `electron/releaseKeys.js`；更新清单地址与下载主机仍为源码常量（`electron/updateChecker.js`，运行时可用 `MOSTBOX_RELEASE_MANIFEST_URL`），第三方发行者连同自己的公钥一起替换，归入 5.5；R7、R9 与第二部分随 5.5 处理；R3 合入 `main` 前须与客户约定生产节点配置。

## 四、建议实施顺序

1. **R1 + R2**：引导节点可配置，同时修复 ping swarm 忽略配置的问题。这是 P2 演练（阻断官方服务、换用第三方引导）的前提。
   - 验证：`node --test` 覆盖配置传递；用 `hyperdht/testnet` 的本地引导节点，让两个节点完成聊天和文件接力。
2. **R3**：默认 Origin 白名单只保留本机来源。
   - 验证：`server/tests` 中有关 access 的测试；注意先核对现有部署是否依赖默认值（参见“WS Origin 白名单”既有问题）。
3. **R4**：更新清单签名，或至少收紧下载主机路径；清单地址可配置。
4. **R5、R6、R8**：分享链接的 origin、下载回退地址、举报邮箱改为可配置。
5. R7、R9、R10 和第二部分随阶段 3.5、5.5 处理。

每项改完后，在验证状态中登记；完成 1–2 项后，按[公共协议独立性验收 P2](acceptance.md#p2创始人退出与新节点加入)做隔离演练，并记录阻断规则和实际连接日志。
