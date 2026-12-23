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

/**
 * 退出登录：让节点删除这个账号的同步子密钥并停止为它同步。
 * 须在清除本地身份前调用（请求要用身份签名）。
 */
export async function unregisterAccountSync() {
  await api.delete('/api/user/sync', { timeout: 3000 }).json()
}

export function fetchAccountSyncStatus() {
  return api.get<AccountSyncStatus>('/api/user/sync').json()
}
