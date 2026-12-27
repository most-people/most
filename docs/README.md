# 文档入口

最高目标：**让 MostBox 成为能脱离创始人长期存在的公共协议。** 当前围绕独立实现、基础设施接替、可靠性与维护交接推进；客户端与商店安排见[开发与发行路线](roadmap.md)。这些是目标，已有证据与缺口以[验证状态](validation-status.md)为准。

| 内容                                   | 文档                                                                 |
| -------------------------------------- | -------------------------------------------------------------------- |
| 公共协议目标、原则和分阶段计划         | [长期方案与推进计划](decentralization-plan.md)                       |
| 1.0.0 前不兼容、1.0.0 起冻结的版本策略 | [协议兼容与冻结策略](decentralization-plan.md#协议兼容与冻结策略)    |
| 群规则、全量文字同步、分页与附件清理   | [群聊模型](chat-model.md)                                            |
| 创始人与官方服务依赖清单               | [依赖清单](founder-dependencies.md)                                  |
| 自建 DHT 引导节点与盲中继（运营者）    | [自建引导节点与中继](self-hosting.md)                                |
| 更新清单签名与发版签名步骤             | [更新清单签名](release-signing.md)                                   |
| 征集独立实现者（对外说明）             | [征集独立实现者](call-for-implementers.md)                           |
| 连接路径逐连接记录（设计稿）           | [连接路径](connection-path-design.md)                                |
| 换设备与恢复（用户说明）               | [换设备与恢复](account-recovery.md)                                  |
| 节点退出演练（第三方手动重放清单）     | [节点退出演练重放清单](node-exit-replay.md)                          |
| 数据自管与换节点（设计稿）             | [数据自管设计](data-custody-design.md)                               |
| 账号日志托管副本（提案）               | [托管副本提案](escrow-proposal.md)                                   |
| 客户端范围、发行版本和下一步           | [开发与发行路线](roadmap.md)                                         |
| 现行 v2 协议、测试向量与独立实现入口   | [协议规范](protocol/README.md)                                       |
| 最小独立实现与一致性测试（设计稿）     | [独立实现设计](independent-implementation-design.md)                 |
| 第三方节点的一致性测试工具             | [一致性测试](conformance.md)                                         |
| 独立实现、退出演练和维护交接验收       | [公共协议独立性验收](acceptance.md#公共协议独立性验收)               |
| 开发命令、部署和发版                   | [项目 README](../README.zh-CN.md)、[移动端 README](../app/README.md) |
| 聊天、文件和三节点接力回归             | [验收指南](acceptance.md)                                            |
| Android 真机与后台验收                 | [Android 验收](mobile-android-alpha.md)                              |
| iOS 构建、真机与恢复验收               | [iOS 验收](mobile-ios-feasibility.md)                                |
| 已有验证结论、证据位置与限制           | [验证状态](validation-status.md)                                     |
| HTTP/WebSocket 聊天契约                | [原生聊天协议](native-chat-protocol.md)                              |
| 文件独立签名的设计理由                 | [CID drive 设计理由](cid-drive-protocol.md)                          |
| 身份标签与成员资料契约                 | [聊天身份标签](chat-mentions-and-identity-design.md)                 |
| 第三方邀请接入                         | [ST 邀请集成](st-chat-join-integration.md)                           |
| 产品风险边界                           | [P2P 风险红线](p2p-risk-boundaries.md)                               |
| 生产事故记录                           | [2026-12-17 节点接口超时](incidents/2026-12-17-node-stall.md)        |

阶段流水账、旧 V0.5.0 封版资料和过期商店表单已删除；历史可通过 Git 查询。当前验证摘要保留真实失败和未覆盖项，避免把历史单次通过当作当前版本保证。
