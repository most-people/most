export const zhCNDocsMessages = {
  'docs.meta.title': '开发者文档 · Most.Box',
  'docs.meta.desc': 'MostBox Node Daemon OpenAPI 交互式接口参考。',
  'docs.hero.kicker': '开发者文档',
  'docs.hero.title': '连接 MostBox 节点',
  'docs.hero.desc': '通过完整的 OpenAPI 合同检查和调用 daemon。',
  'docs.tabs.openapi': 'OpenAPI 参考',
  'docs.toc.label': '本页目录',
  'docs.openapi.title': 'Node Daemon API',
  'docs.openapi.desc':
    '下面的接口参考直接使用与 /api/openapi.json 相同的 OpenAPI 3.1 合同。阅读不需要 daemon 在线，发起请求时才需要连接。',
  'docs.openapi.target': '当前请求目标',
  'docs.openapi.auth.title': '请求鉴权',
  'docs.openapi.auth.signature':
    '用户接口会使用当前已登录的 MostBox 身份，为每个 method 与 path 自动生成动态签名。',
  'docs.openapi.auth.invite':
    '连接远程节点时会复用已配置的 x-mostbox-invite；远程管理接口仍会被 daemon 拒绝。',
  'docs.openapi.warning':
    '写操作会改变本机状态。带高风险标记的请求在真正发送前还会再次确认。',
  'docs.openapi.loading': '正在加载 API 参考…',
  'docs.openapi.confirm.title': '确认发送高风险请求',
  'docs.openapi.confirm.message':
    '将发送 {method} {path}。此操作可能无法撤销。',
  'docs.openapi.confirm.action': '发送请求',
} as const

export const zhTWDocsMessages = {
  'docs.meta.title': '開發者文件 · Most.Box',
  'docs.meta.desc': 'MostBox Node Daemon OpenAPI 互動式介面參考。',
  'docs.hero.kicker': '開發者文件',
  'docs.hero.title': '連接 MostBox 節點',
  'docs.hero.desc': '透過完整的 OpenAPI 合約檢查和呼叫 daemon。',
  'docs.tabs.openapi': 'OpenAPI 參考',
  'docs.toc.label': '本頁目錄',
  'docs.openapi.title': 'Node Daemon API',
  'docs.openapi.desc':
    '下方介面參考直接使用與 /api/openapi.json 相同的 OpenAPI 3.1 合約。閱讀不需要 daemon 上線，發起請求時才需要連接。',
  'docs.openapi.target': '目前請求目標',
  'docs.openapi.auth.title': '請求驗證',
  'docs.openapi.auth.signature':
    '使用者介面會使用目前已登入的 MostBox 身分，為每個 method 與 path 自動產生動態簽章。',
  'docs.openapi.auth.invite':
    '連接遠端節點時會重用已設定的 x-mostbox-invite；遠端管理介面仍會被 daemon 拒絕。',
  'docs.openapi.warning':
    '寫入操作會改變本機狀態。帶高風險標記的請求在真正傳送前還會再次確認。',
  'docs.openapi.loading': '正在載入 API 參考…',
  'docs.openapi.confirm.title': '確認傳送高風險請求',
  'docs.openapi.confirm.message':
    '將傳送 {method} {path}。此操作可能無法復原。',
  'docs.openapi.confirm.action': '傳送請求',
} satisfies Record<keyof typeof zhCNDocsMessages, string>

export const enDocsMessages = {
  'docs.meta.title': 'Developer docs · Most.Box',
  'docs.meta.desc': 'Interactive MostBox Node Daemon OpenAPI reference.',
  'docs.hero.kicker': 'Developer documentation',
  'docs.hero.title': 'Connect to a MostBox node',
  'docs.hero.desc':
    'Inspect and call the daemon through its complete OpenAPI contract.',
  'docs.tabs.openapi': 'OpenAPI reference',
  'docs.toc.label': 'On this page',
  'docs.openapi.title': 'Node Daemon API',
  'docs.openapi.desc':
    'The reference below uses the same OpenAPI 3.1 contract as /api/openapi.json. It remains readable offline; only Try it requires a daemon connection.',
  'docs.openapi.target': 'Current request target',
  'docs.openapi.auth.title': 'Request authentication',
  'docs.openapi.auth.signature':
    'User APIs use the signed-in MostBox identity to generate a fresh signature for every method and path.',
  'docs.openapi.auth.invite':
    'Configured x-mostbox-invite credentials are reused for remote nodes. The daemon still rejects remote administration APIs.',
  'docs.openapi.warning':
    'Write operations change local state. Requests marked as high risk require another confirmation before transmission.',
  'docs.openapi.loading': 'Loading API reference…',
  'docs.openapi.confirm.title': 'Confirm high-risk request',
  'docs.openapi.confirm.message':
    'Send {method} {path}? This operation may not be reversible.',
  'docs.openapi.confirm.action': 'Send request',
} satisfies Record<keyof typeof zhCNDocsMessages, string>
