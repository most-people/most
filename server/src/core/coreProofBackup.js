// 备份中的 writer core 证明（docs/data-custody-design.md §4.3、§4.5 乙）。
// 无外部依赖，桌面引擎与移动核心共用。证明与 manifest 保持 Hypercore
// `core.proof()` / `core.manifest` 的对象结构，二进制字段写成 `{ hex }`，
// 不依赖 Hypercore 内部线上编码。升级 hypercore 时须重跑
// server/tests/integration/userBackup.test.js。

const HEX_REGEX = /^(?:[0-9a-f]{2})*$/

function toHex(bytes) {
  let out = ''
  for (const byte of bytes) out += byte.toString(16).padStart(2, '0')
  return out
}

function fromHex(hex) {
  if (!HEX_REGEX.test(hex)) throw new Error('Invalid hex')
  const bytes = new Uint8Array(hex.length / 2)
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  }
  return bytes
}

function toPortable(value) {
  if (value instanceof Uint8Array) return { hex: toHex(value) }
  if (Array.isArray(value)) return value.map(toPortable)
  if (value && typeof value === 'object') {
    const out = {}
    for (const [key, item] of Object.entries(value)) {
      if (item !== undefined) out[key] = toPortable(item)
    }
    return out
  }
  return value
}

function fromPortable(value) {
  if (Array.isArray(value)) return value.map(fromPortable)
  if (value && typeof value === 'object') {
    const keys = Object.keys(value)
    if (keys.length === 1 && typeof value.hex === 'string') {
      return fromHex(value.hex)
    }
    const out = {}
    for (const [key, item] of Object.entries(value)) {
      out[key] = fromPortable(item)
    }
    return out
  }
  return value
}

/**
 * 长度为 `length` 的 core 中，第 `index` 块到它所在满子树根的路径节点数
 * （不含块自身），即该子树的深度；与 Hypercore `MerkleTree.maxMissingNodes`
 * 对同一块的结果相同。
 */
export function merklePathLength(index, length) {
  let offset = 0
  let remaining = length
  while (remaining > 0) {
    let size = 1
    while (size * 2 <= remaining) size *= 2
    if (index < offset + size) return Math.log2(size)
    offset += size
    remaining -= size
  }
  return 0
}

/**
 * 导出一个 writer core 中本机连续持有的块：第一块附带从 0 到当前长度的
 * 签名 upgrade 证明，其余块附带 Merkle 路径，导入时须按顺序应用。恢复方只凭 core key 与 manifest 即可校验并重建副本，
 * 再按原 core 复制给他人。
 * @returns {Promise<{ key: string, manifest: object, proofs: object[] } | null>}
 */
export async function exportCoreProofs(core) {
  await core.ready()
  if (!core.manifest || core.length === 0) return null
  const length = core.length
  const proofs = []
  for (let index = 0; index < length; index++) {
    if (!(await core.has(index))) break
    // 只有第一块带签名的 upgrade（其中已含第一块的路径）；导入方应用它之后
    // 已知整棵树的根，其余各块带上到所在根的完整 Merkle 路径即可校验。
    // `nodes` 是导入方缺少的路径节点数，写 0 会让第 2 块起缺节点被拒。
    const proof = await core.proof({
      block: {
        index,
        nodes: index === 0 ? 0 : merklePathLength(index, length),
      },
      ...(index === 0 ? { upgrade: { start: 0, length } } : {}),
    })
    proofs.push(
      toPortable({
        fork: proof.fork,
        block: proof.block,
        hash: proof.hash,
        seek: proof.seek,
        upgrade: proof.upgrade,
      })
    )
  }
  if (proofs.length === 0) return null
  return {
    key: toHex(core.key),
    manifest: toPortable(core.manifest),
    proofs,
  }
}

/**
 * 把 exportCoreProofs 的结果写入按同一 key 打开的 core。每块由 Hypercore
 * 按 core key、manifest 与签名校验；无法解析或校验失败的证明计入 rejected。
 */
export async function importCoreProofs(core, record) {
  const result = { applied: 0, rejected: 0 }
  const proofs = Array.isArray(record?.proofs) ? record.proofs : []
  let manifest
  try {
    manifest = fromPortable(record?.manifest)
    if (!manifest || typeof manifest !== 'object') throw new Error('manifest')
  } catch {
    result.rejected = proofs.length
    return result
  }
  await core.ready()
  for (const value of proofs) {
    try {
      const proof = fromPortable(value)
      proof.manifest = manifest
      if ((await core.applyProof(proof)) === false) result.rejected += 1
      else result.applied += 1
    } catch {
      result.rejected += 1
    }
  }
  return result
}
