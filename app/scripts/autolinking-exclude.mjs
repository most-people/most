import fs from 'node:fs'
import path from 'node:path'

// 只在构建期间写回 package.json，构建结束后还原原文件。
// expo-modules-autolinking 从 package.json 的 expo.autolinking 读取排除项，
// 因此按发行版排除原生模块只能在这一层做。
export const NOTIFICATIONS_PACKAGES = ['expo-notifications']

export function resolveAutolinkingExclude(profile) {
  if (!profile || !profile.features) {
    throw new Error(
      'Product profile is required to resolve autolinking exclusions'
    )
  }
  const features = profile.features
  if (features.chat || features.backgroundSeeding) return []
  return [...NOTIFICATIONS_PACKAGES]
}

export function applyAutolinkingExclude(packageJsonText, exclude) {
  const parsed = JSON.parse(packageJsonText)
  const next = { ...parsed }

  if (exclude.length === 0) {
    if (!parsed.expo || !('autolinking' in parsed.expo)) {
      return `${JSON.stringify(next, null, 2)}\n`
    }
    const expo = { ...parsed.expo }
    delete expo.autolinking
    if (Object.keys(expo).length === 0) delete next.expo
    else next.expo = expo
    return `${JSON.stringify(next, null, 2)}\n`
  }

  next.expo = { ...(parsed.expo || {}), autolinking: { exclude } }
  return `${JSON.stringify(next, null, 2)}\n`
}

export async function withAutolinkingExclude(projectDir, exclude, action) {
  const packageJsonPath = path.join(projectDir, 'package.json')
  const original = fs.readFileSync(packageJsonPath, 'utf8')
  const patched = applyAutolinkingExclude(original, exclude)
  if (patched === original) return action()

  fs.writeFileSync(packageJsonPath, patched)
  clearAutolinkingCache(projectDir)
  try {
    return await action()
  } finally {
    fs.writeFileSync(packageJsonPath, original)
    clearAutolinkingCache(projectDir)
  }
}

export function clearAutolinkingCache(projectDir) {
  for (const relative of [
    path.join('android', 'build', 'generated', 'autolinking'),
    path.join('android', 'app', 'build', 'generated', 'autolinking'),
  ]) {
    fs.rmSync(path.join(projectDir, relative), {
      recursive: true,
      force: true,
    })
  }
}
