import profiles from '../../product-profiles.json'

export type ProductId = 'most' | 'inkbox'

export type ProductFeatures = {
  chat: boolean
  voice: boolean
  remoteNode: boolean
  backgroundSeeding: boolean
  /** 内置节点可配置盲中继；大陆商店版待合规评估（长期方案 3.7）。 */
  relay: boolean
  /** 快传入口（chat.md §8.4）；墨盒 2026-12-30 起打开。 */
  quickSend: boolean
  /** 快传可发文字（chat.md §8.4）；关掉后只传文件，供备案需要时使用。 */
  quickSendText: boolean
  /** 游戏入口（随机匹配五子棋，gomoku.md）；与陌生人对弈和聊天，墨盒不开。 */
  games: boolean
  /** 安装包自带源码；墨盒不带：源码含该发行版没有的聊天等功能。 */
  sourceCode: boolean
}

export type ProductProfile = {
  id: ProductId
  displayName: string
  appName: string
  scheme: string
  androidPackage: string
  iosBundleIdentifier: string
  legalUrls: {
    privacy: string
    terms: string
    support: string
  }
  /** Raised when the policy changes: people are asked to accept it again. */
  privacyPolicyVersion: string
  reportEmail: string
  /** 中国大陆 APP 备案号，仅备案通过的发行版填写。 */
  appFilingNumber?: string
  features: ProductFeatures
}

const profileMap = profiles as Record<ProductId, ProductProfile>

export function resolveProductId(value: unknown): ProductId {
  const normalized = String(value || '')
    .trim()
    .toLowerCase()
  if (
    normalized === 'inkbox' ||
    normalized === 'mohe' ||
    normalized === '墨盒'
  ) {
    return 'inkbox'
  }
  return 'most'
}

export function getProductProfile(value?: unknown): ProductProfile {
  return profileMap[resolveProductId(value ?? readProductEnvironment())]
}

function readProductEnvironment() {
  // Expo inlines EXPO_PUBLIC_* variables at bundle time. MOST_PRODUCT is used
  // by native synchronization scripts and CI, so support both spellings.
  if (typeof process !== 'undefined') {
    return process.env.EXPO_PUBLIC_MOST_PRODUCT || process.env.MOST_PRODUCT
  }
  return undefined
}

/** A web page has no node of its own: every product needs a remote one there. */
export function withPlatformFeatures(
  profile: ProductProfile,
  platform?: string
): ProductProfile {
  if (platform !== 'web') return profile
  return { ...profile, features: { ...profile.features, remoteNode: true } }
}

// Expo inlines EXPO_OS at bundle time.
export const PRODUCT_PROFILE = withPlatformFeatures(
  getProductProfile(),
  process.env.EXPO_OS
)
