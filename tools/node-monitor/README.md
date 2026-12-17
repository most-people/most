# 节点可用性监控

Cloudflare Worker，按 Cron（默认每 30 分钟）从外部探测一个节点地址，异常时用 Cloudflare Email Routing 发邮件报警。异常持续期间每次检测都会发信，恢复后不再发信。

判定规则：连续探测 3 次，间隔 5 秒，每次最多等 10 秒；状态码或响应内容不符、或耗时超过 3 秒（客户端探测超时）都算失败，失败过半即报警。

探测远程节点时不需要邀请码：不带邀请码请求 `/api/remote/capabilities`，节点进程会返回 `403` 和 `INVALID_INVITE`。期望这个响应即可证明请求经网关到达了节点进程，并且主线程能及时响应；网关错误（502/504）、挑战页或超时都会被判为失败。

## 配置

所有部署相关的值都用 secret 配置，不写进仓库：

| 名称            | 说明                                                  |
| --------------- | ----------------------------------------------------- |
| `TARGET_URL`    | 探测地址，如 `https://<网关>/api/remote/capabilities` |
| `TARGET_NAME`   | 邮件中显示的名称                                      |
| `EXPECT_STATUS` | 期望状态码，探测远程节点时为 `403`                    |
| `EXPECT_BODY`   | 期望响应包含的文本，探测远程节点时为 `INVALID_INVITE` |
| `ALERT_FROM`    | 发件地址，须在已启用 Email Routing 的域名下           |
| `ALERT_TO`      | 收件地址，须先在 Email Routing 中添加并完成验证       |
| `TRIGGER_TOKEN` | 手动触发令牌                                          |

## 部署

```bash
cd tools/node-monitor
npx wrangler email routing addresses create <收件地址>   # 收件人点验证链接
npx wrangler deploy
npx wrangler secret put TARGET_URL                       # 其余 secret 同理
```

## 手动检测

```bash
curl "https://<worker 地址>/?token=<TRIGGER_TOKEN>"          # 只检测，异常才发信
curl "https://<worker 地址>/?token=<TRIGGER_TOKEN>&mail=1"   # 正常也发一封测试邮件
```

令牌错误时返回 404。运行日志：`npx wrangler tail`，或 Cloudflare 控制台的 Worker 日志。

## 测试

```bash
node --test tools/node-monitor/check.test.js
```
