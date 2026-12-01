import nacl from 'tweetnacl'
import { decodeBase64, encodeBase64, getBytes } from 'ethers'

// 与网页端 server/src/utils/mostWallet.js 的 mostEncode / mostDecode 同一格式：
// mp://1.<base64 nonce>.<base64 secretbox>，密钥为聊天种子的前 32 字节。
// 手机与网页导出的备份文件可以互相恢复。
const BACKUP_PREFIX = 'mp://1'

export function encryptBackupText(text: string, chatSeed: string) {
  const nonce = nacl.randomBytes(nacl.secretbox.nonceLength)
  const key = getBytes(chatSeed).slice(0, nacl.secretbox.keyLength)
  const encrypted = nacl.secretbox(new TextEncoder().encode(text), nonce, key)
  return [BACKUP_PREFIX, encodeBase64(nonce), encodeBase64(encrypted)].join('.')
}

/** Returns null when the content is not a backup or the seed is wrong. */
export function decryptBackupText(content: string, chatSeed: string) {
  try {
    const [prefix, nonce64, encrypted64] = String(content || '')
      .trim()
      .split('.')
    if (prefix !== BACKUP_PREFIX || !nonce64 || !encrypted64) return null
    const key = getBytes(chatSeed).slice(0, nacl.secretbox.keyLength)
    const decrypted = nacl.secretbox.open(
      decodeBase64(encrypted64),
      decodeBase64(nonce64),
      key
    )
    return decrypted ? new TextDecoder().decode(decrypted) : null
  } catch {
    return null
  }
}
