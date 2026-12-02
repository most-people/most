# 更新清单签名

对应[创始人依赖清单](founder-dependencies.md) R4。桌面版启动时读取 `releases/latest.json` 判断是否有新版本；清单只有带有效签名才会被采用，避免下载域名或存储桶被他人控制后，向用户推送伪造的“新版本”。

## 机制

- 签名算法 Ed25519，签名对象是 `latest.json` 的**原始字节**（不做 JSON 规范化，重新格式化即失效）。
- 分离签名放在清单旁边：`releases/latest.json.sig`，内容是 64 字节签名的十六进制（128 个字符）。
- 桌面版在 `electron/releaseKeys.js` 内置可接受的公钥列表，任一公钥验签通过即可；列表为空、签名缺失或无效时不提示更新，只在日志里记一条。
- 私钥由负责人离线保管（2026-12-02 决定），不进入仓库、CI 或任何服务器。CI 只上传签名，不能生成签名。
- 自行构建分发的第三方把公钥换成自己的，并用 `MOSTBOX_RELEASE_MANIFEST_URL` 指向自己的清单。

## 首次：生成密钥

```bash
node scripts/release-signing.mjs keygen --out <离线目录>/mostbox-release-key.pem
```

命令打印公钥（64 位十六进制）。把它加入 `electron/releaseKeys.js` 的 `RELEASE_PUBLIC_KEYS` 并提交；含该公钥的版本发布之后，用户的客户端才会接受签名。私钥文件不会覆盖已有文件，请另做离线备份。

## 每次发版

1. Release workflow 照常完成，`releases/latest.json` 已更新。此时签名还是上一版的，桌面客户端不会提示新版本。
2. 下载清单并核对版本号、文件名、大小和 CID（可用 MostBox 计算 GitHub Release 资产的 CID 对照）：

   ```bash
   curl -o latest.json https://download.most.box/releases/latest.json
   node scripts/release-signing.mjs sign --manifest latest.json --key <离线目录>/mostbox-release-key.pem
   ```

   命令打印签名，并写出 `latest.json.sig`。

3. 在 GitHub Actions 手动运行 **Publish Release Manifest Signature**，把签名填入 `signature`（或 `gh workflow run sign-release-manifest.yml -f signature=<签名>`）。工作流先用仓库里的公钥对线上清单验签，通过后上传 `latest.json.sig`，再从公开地址复核。
4. 本机复核：`node scripts/release-signing.mjs verify --manifest https://download.most.box/releases/latest.json --sig https://download.most.box/releases/latest.json.sig`。

## 换钥与丢钥

- **换钥**：先把新公钥加入列表并发布一版（旧钥签名），等用户升级后再用新钥签名，之后的版本移除旧公钥。
- **私钥丢失或泄露**：已安装的客户端只认内置公钥，无法远程更换。泄露时应立即停止上传签名（客户端不再提示更新），发布移除该公钥的新版本，并通过官网、仓库和群公告请用户手动下载。

## 不覆盖的范围

- 签名只保护清单内容（版本、下载地址、大小、CID）。用户点击“立即下载”后由浏览器下载安装包，应用不校验安装包本身；需要时可用 MostBox 计算安装包 CID 与清单对照。
- 网页下载页（`src/lib/downloadOptions.ts`）读取同一清单但不验签。
- 桌面安装包本身仍未做 Windows / macOS 代码签名。
