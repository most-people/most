/**
 * 应用配置
 */

// 文件大小限制
export const MAX_FILE_SIZE = 10 * 1024 * 1024 * 1024 // 10 GB

// 网络超时（毫秒）
export const CONNECTION_TIMEOUT = 120000
export const DOWNLOAD_TIMEOUT = 60000

// P2P 设置
export const GLOBAL_SHARED_SEED_STRING = 'most-box-global-shared-seed-v1'
export const MAX_PEERS = 64
// Parallel connection attempts per swarm (Hyperswarm default 3). Announces
// of peers that went offline stay in the DHT for a while, and an attempt to
// one behind NAT takes ~17 s to fail; with 3 slots a live peer waits behind
// them (2026-12-07, real network).
export const MAX_PARALLEL_CONNECTS = 16
export const SWARM_KEEP_ALIVE_INTERVAL = 5000
export const SWARM_RANDOM_PUNCH_INTERVAL = 20000

// 驱动器超时（毫秒）
export const DRIVE_ENTRY_TIMEOUT = 60000
export const STREAM_READ_TIMEOUT = 10000

// 文件写入块大小（字节）
export const FILE_WRITE_CHUNK_SIZE = 64 * 1024

// 下载轮询间隔（毫秒）
export const DOWNLOAD_POLL_INTERVAL_MIN = 500
export const DOWNLOAD_POLL_INTERVAL_MAX = 2000
export const DRIVE_UPDATE_INTERVAL = 2000
// Re-run the DHT lookup for a topic this often while a download has no source.
export const TOPIC_LOOKUP_INTERVAL = 5000
// 刚加入频道且没有任何频道连接时的重新查找时刻（ms，相对加入时刻）。双方几乎同时
// 加入时，各自的查找可能早于对方公告落地；没有重试就要等 Hyperswarm 默认的十分钟。
export const CHANNEL_JOIN_REFRESH_DELAYS = [5000, 15000, 30000, 60000]

// 启动时恢复做种 topic 的后台批处理
export const HOLDING_REJOIN_BATCH_SIZE = 16
export const HOLDING_REJOIN_BATCH_DELAY = 25

// 进度更新节流间隔（毫秒）
export const PROGRESS_THROTTLE = 500

// 默认读取限制
export const DEFAULT_READ_LIMIT = 10000

// DHT 引导节点，用于 Hyperswarm/HyperDHT
// 使用与 Keet.io/HyperDHT 相同的引导节点以保证兼容性
// 格式：[suggested-IP@]<host>:<port> 以避免 DNS 调用
export const SWARM_BOOTSTRAP = [
  '88.99.3.86@node1.hyperdht.org:49737',
  '142.93.90.113@node2.hyperdht.org:49737',
  '138.68.147.8@node3.hyperdht.org:49737',
]

export const CHANNEL_NAME_MIN_LENGTH = 3
export const CHANNEL_NAME_MAX_LENGTH = 30
export const CHANNEL_NAME_REGEX = /^[a-z0-9_-]+$/
export const CHANNEL_NAME_PREFIX = 'most-box-room-'
export const CHANNEL_MESSAGE_LIMIT = 100
export const MAX_MESSAGE_LENGTH = 10000
