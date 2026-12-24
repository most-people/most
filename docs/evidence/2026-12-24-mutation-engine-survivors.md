# 引擎路径变异测试第 6 次：存活变异体分类

运行：`npx stryker run scripts/mutation/stryker.engine.json --concurrency 6`。被测代码为 `c0dbf82`，测试为本次提交的工作区（`holdingRecovery.test.js` 22 项；`engine.test.js` 改用 `assertSameBytes` 比较大块字节）。
时间 2026-12-24 16:24–17:42，Windows 11，Node v26.13.0。原始报告 `docs/evidence/2026-12-24-mutation-engine.json.gz`。行号是 `c0dbf82` 的 `server/src/index.js`。

结果：245 个变异体，187 杀死 + 2 超时，56 存活，得分 77.14%。

历次运行：

| 次   | 测试                           | 结果                    |
| ---- | ------------------------------ | ----------------------- |
| 2    | `holdingRecovery` 前 10 项     | 53.47%（129 + 2 / 245） |
| 3、4 | —                              | 本机内存不足中止        |
| 5    | `c0dbf82` 的 17 项             | 69.80%（169 + 2 / 245） |
| 6    | 本次 22 项 + `assertSameBytes` | 77.14%（187 + 2 / 245） |

第 3、4 次以及第 6 次的前两次尝试都因内存耗尽中止。原因已查明：CID 比较变异体（1824 `if (false)`）放过错误字节后，`engine.test.js` 里 `assert.deepStrictEqual` 比较 128 KiB 到 8 MiB 的 Buffer 失败，Node 要生成逐字节 diff，单个进程就吃掉超过 25 GB。现改用 `Buffer.equals`，同一变异体下最低仍有 26 GB 空闲，变异体照样被杀死。

“等价”指在这段代码的所有调用方下行为不变，测试无法区分；“未覆盖”指可以区分，只是还没有测试。

## CID 比较（1818–1833）：100% 杀死，达标

判断 `downloadedCidString !== cidString` 的变异体全部杀死。存活 2 个都在警告日志的模板字符串里（1829 `source.keyHex.slice` → `source.keyHex`、模板清空），只影响日志文本，等价。

## 写入自己的 drive 并复核（2116–2137），8 个，均等价

- 2117、2127 `{ wait: false }` → `{}` 或 `wait: true`（4 个）：读的是本机刚写入或已有的 entry，等不等待结果相同。
- 2119 `false`、2121 `true`（2 个）：已有完整副本时也重写一遍。写入的是同一 CID 的同一字节，对外不可见。
- 2119、2129 去掉 `value?.` 的可选链（2 个）：entry 为 null 时 `?.` 已短路整条链，entry 存在时 `value` 总存在。

本次新增测试杀死了复核的 `&&` → `||`（entry 在、块不可读时必须报错）。

## 本机是否可用（4204–4214），5 个，未覆盖

4205 `find` 条件恒真、4206 去掉“无 holding 返回 false”或改成返回 true、4209 去掉 `seedState` 分支的可选链或条件恒真。

要区分这些，需要以下两种状态之一：

- 发布记录在但 holding 不在；
- 有 discovery 但没有 `seedState`。

发布与下载都会同时写 holding；`#joinCidTopicInternal` 也总是先写 `seedState`，再加 discovery。所以在禁网测试里构造不出这两种状态，生产中也只在极短的中间态出现。本次新增测试已杀死同段的 4206 `if (true)` 与 4209 `if (false)` / 块清空：join 失败后 `seedState` 为 error，即使 discovery 还在也报不可用。

## 读取本地 CID 内容（4227–4303），25 个

- 探测超时开关（4244 四个、4245 错误码）：`withTimeout` 本身对非正数和 NaN 直接返回原 promise，开关恒真或 `>= 0` 结果相同；超时错误被本函数的 `catch` 吞掉、返回 null，错误码对外不可见。等价。
- 超时提示文本（4262、4269）：同上，被 `catch` 吞掉。等价。
- drive 打开参数（4251–4253、4295–4297 共 6 个）：`server/client` 只影响网络宣告，`openTimeoutMs` 只在打开卡住时生效。禁网时不可观察，等价。
- `{ wait: false }`（4261 两个）：读本机 entry，等价。
- 重试循环（4258 `<=` 与 `-=`）：只有 `attempt === 0` 时才重开 drive，第二次失败必然返回 null，多一轮或计数倒退都走不到别的分支。等价。
- 无 blob 判断（4264 四个）：entry 缺失时后面的 `drive.has` 也返回 false，同样返回 null；entry 存在时 `value` 总存在。等价。
- 回退记录的可选链（4278 `holding.size`、4286 `holding.fileName`、4288 `holding.kind`）：
  - 4286、4288 所在的回退分支，只有 holding 存在时才会进入；
  - 4278 要求“有发布记录、无 holding、字节为 0、记录大小为 0”同时成立，但发布总会写 holding。
  - 结论：等价。
- 4294 `attempt === 0` 恒真：
  - 变异后，第二次又遇到“会话已关闭”时会再重开一次，然后跳出循环，返回 `undefined` 而不是 `null`；
  - `listPublishedFilesWithAvailability` 用 `localContent !== null` 判断可用，所以此时会把这个文件误报成本机可用；
  - 需要构造“会话连续两次都关闭”的测试。**未覆盖，可补。**

本次新增测试已杀死同段的：

- 其他读错误不重开 drive（4294 的 `||` 和条件恒真各一）；
- 只有 holding、没有发布记录的目录用 holding 名称（4284 两个、4286 两个）。

## 恢复做种（5808–5923），16 个，均等价

- 5809 重复启动保护（4 个）：恢复只在 `start()` 里调用一次，`stop()` 会清空任务，所以不会并发两次。
- 5817 `<=`：多一轮空批次，不发事件。
- 5834 `public: false`：恢复只遍历 holding，`allowHoldingFallback` 已覆盖无记录的情况。
- 5863 `setSeedState` 参数清空：`#joinCidTopicInternal` 失败时已自行把状态写成 error，`seedError` 与原来相同。
- 5882 批间等待条件（5 个）：这些变异只让最后一批之后多等 25 ms，或在这些长度下与原条件等值。任务结束时间对外不可见。本次新增的批次间隔测试已杀死“完全不等待”的三个变异体（条件为 false、`>=`、块清空）。
- 日志与收尾（5861、5889、5890、5892）：日志文本；`.catch` 清空后仍然吞掉错误；`.finally` 清空只影响下一次恢复，而下一次恢复要先 `stop()`，`stop()` 会重置任务。

## 小结

- 56 个存活中 50 个等价，已逐条列入 `scripts/mutation/equivalent-mutants.json`（与 CID 部分的 45 个一起）。6 个未覆盖：本机是否可用 5 个，所需状态在禁网测试中构造不出；会话连续关闭 1 个。
- 按 `AGENTS.md` 的计分方式（2026-12-24 创始人确定：扣除已列明的等价变异），引擎部分 189/195（96.9%），三条路径合计 502/508（98.82%），达标。重算命令见 `docs/validation-status.md`。
