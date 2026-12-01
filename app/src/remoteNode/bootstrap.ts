// DHT 引导节点设置（docs/founder-dependencies.md R1）。规则与桌面节点配置
// server/src/node/config.js normalizeBootstrap 相同：`host:port` 或
// `ip@host:port`，去重；空列表表示使用上游默认引导节点。
const BOOTSTRAP_ENTRY = /^(?:[^\s@:]+@)?[^\s@:]+:\d{1,5}$/

export function normalizeBootstrap(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const entries = value
    .map(item => (typeof item === 'string' ? item.trim() : ''))
    .filter(item => BOOTSTRAP_ENTRY.test(item))
    .filter(item => {
      const port = Number(item.slice(item.lastIndexOf(':') + 1))
      return port > 0 && port <= 65535
    })
  return Array.from(new Set(entries))
}

/** One entry per line or comma; returns the valid entries and the rejected ones. */
export function parseBootstrapInput(text: string) {
  const items = text
    .split(/[\n,]/)
    .map(item => item.trim())
    .filter(Boolean)
  const valid = normalizeBootstrap(items)
  return {
    valid,
    invalid: items.filter(item => !valid.includes(item)),
  }
}
