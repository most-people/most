import { api } from '~server/src/utils/api'

export interface AccountSyncStatus {
  registered: boolean
  deviceId?: string
  writerCores?: number
  devices?: number
  entries?: number
  keepAllFiles?: boolean
  missingFiles?: number
}

/**
 * 登录即同步：当前节点就是这个账号的一台设备，持有同步子密钥，
 * 与同账号的其他设备互相复制加密的账号日志。没有开关。
 */
export async function registerAccountSync(syncKey: string) {
  await api.put('/api/user/sync', { json: { syncKey } }).json()
}

/** 这台设备是否保存账号文件列表里的全部文件（按 CID 下载并做种）。 */
export async function setKeepAllFiles(syncKey: string, keepAllFiles: boolean) {
  await api.put('/api/user/sync', { json: { syncKey, keepAllFiles } }).json()
}

export function fetchAccountSyncStatus() {
  return api.get<AccountSyncStatus>('/api/user/sync').json()
}
