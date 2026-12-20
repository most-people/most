// 商店版可执行文件加 `.1` 的规则在 backend/storeFileName.mjs，界面与移动核心共用。
import {
  INERT_FILE_SUFFIX,
  isExecutableFileName as isExecutable,
  resolveDistribution as resolve,
  storeReceivedFileName,
} from '../../backend/storeFileName.mjs'

export { INERT_FILE_SUFFIX }

export type Distribution = 'direct' | 'store'

export function resolveDistribution(value: unknown): Distribution {
  return resolve(value) as Distribution
}

function readDistributionEnvironment() {
  // Expo inlines EXPO_PUBLIC_* variables at bundle time.
  if (typeof process !== 'undefined') {
    return process.env.EXPO_PUBLIC_MOST_DISTRIBUTION
  }
  return undefined
}

export const DISTRIBUTION = resolveDistribution(readDistributionEnvironment())

export function isExecutableFileName(fileName: string): boolean {
  return isExecutable(fileName)
}

export function getReceivedFileName(
  fileName: string,
  distribution: Distribution = DISTRIBUTION
): string {
  return storeReceivedFileName(fileName, distribution)
}
