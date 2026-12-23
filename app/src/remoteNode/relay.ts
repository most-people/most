// 内置节点的盲中继公钥（长期方案 3.4）。规则与桌面节点配置
// server/src/node/config.js normalizeRelayPublicKey 相同：64 位十六进制，
// 转为小写；空字符串表示不使用中继，代码中不内置任何默认中继。
export function normalizeRelayPublicKey(value: unknown): string {
  if (typeof value !== 'string') return ''
  const key = value.trim()
  return /^[0-9a-f]{64}$/i.test(key) ? key.toLowerCase() : ''
}
