# 征集独立实现者

MostBox 想成为一个不依赖创始人也能长期存在的公共协议：群里聊天，文件像磁力链接一样传播，节点谁都能接手。要证明这一点，需要**没有参与参考实现的人**只读公开文档，写出能和现有节点互通的节点。我们正在征集这样的实现者。

发布渠道和对外联系由负责人出面；本文是可直接引用的说明，发布时请写明目标提交号。

## 要做什么

依据公开规范实现一个最小兼容节点，用一致性测试工具和参考节点互通，提交报告。

- **目标版本**：协议 v2，以发布征集时公布的提交 `<提交号>` 为准（规范、向量和工具都取这一提交）。1.0.0 之前协议不承诺长期兼容，自 1.0.0 起冻结当时的现行协议；目标版本变更时会另行公布。
- **最小范围**（缺一项不算兼容）：频道持有证明、签名文本同步（`dc1` 设备证书、`sig1`、按作者与 id 去重排序、拒收无效签名）、`most://` 解析、UnixFS CID v1、`most-cid-drive/3` 的 want 证明与应答、整文件下载后重算 CID、校验通过才保存并做种。完整清单见[最小独立实现设计](independent-implementation-design.md)第 2 节。不需要界面、语音、Web3 或账号同步。
- **可以用**：公开上游库（Hyperswarm、HyperDHT、Hypercore、Hyperdrive、UnixFS importer 等），语言不限；请列明来源和版本。
- **不可以用**：导入、复制或调用本仓库 `server/`、`app/` 的生产代码；只包装 HTTP 接口或换界面不算独立实现。

## 从哪里开始

1. 读[协议规范](protocol/README.md#独立实现入口)，用[测试向量](protocol/vectors/README.md)核对字节。
2. 按[一致性测试工具使用说明](conformance.md)运行 `npm run conformance`，7 个用例：`chat-auth`、`chat-reject`、`chat-receive`、`chat-send`、`file-download-relay`、`file-seed`、`file-bad-peer`。
3. 遇到规范说不清、只能看源码或问作者的地方，**这正是我们最需要的反馈**：请逐条记下，哪怕最后自己猜对了。

## 怎么提交

在 GitHub 用「互通报告」模板开 Issue，附上：

- 工具生成的 `report.json` 与 `events.jsonl`；
- 实现的源码地址、提交号、语言与上游库版本；
- 规范缺口清单：缺什么、你怎么理解、依据是哪段文字或哪个向量；
- 是否参与过本仓库开发（参与过的仍欢迎提交，但不计为第三方独立实现）。

不需要创始人批准，也不需要签任何协议；实现的许可证由你决定。维护者会公开回复每条规范缺口，修正规范和向量后请你重放。

## 结果如何使用

- 报告和规范缺口会记录在[验证状态](validation-status.md)，并按[公共协议独立性验收](acceptance.md#公共协议独立性验收) P1 判断。工具全部通过只说明所列用例互通，不等于完成整体验收。
- 是否合入参考仓库与第三方实现资格分开处理，详见[贡献指南](../CONTRIBUTING.md#独立实现与协议维护)。
- 本征集不涉及报酬、代币或任何付费承诺。

---

## Call for independent implementers (English summary)

MostBox aims to be a public protocol that outlives its founder: group chat, files that spread like magnet links, and nodes anyone can take over. To prove that, we need people who did **not** work on the reference implementation to build a compatible node from the public documents alone.

- **Target**: protocol v2 at commit `<commit>` (spec, vectors and tool from that commit). Minimum scope: channel possession proof, signed text sync, `most://` parsing, UnixFS CID v1, `most-cid-drive/3`, re-hash after download, seed only verified content. See section 2 of the [minimum implementation design](independent-implementation-design.md).
- **Allowed**: any language, public upstream libraries (Hyperswarm, HyperDHT, Hypercore, Hyperdrive, UnixFS importer…), listed with versions. **Not allowed**: importing, copying or calling this repository's `server/` or `app/` code.
- **Run** the conformance tool (`npm run conformance`, [guide](conformance.md), 7 cases) against your node.
- **Submit** a GitHub issue with the "Interop report" template: `report.json`, `events.jsonl`, source and commit, libraries, and every place where the spec was unclear. Spec gaps are the most valuable part of a report.
- No approval or agreement needed; no payment is offered. Results are recorded in the validation status and judged under acceptance P1; passing the tool alone is not full acceptance.
