import { Avatar, Style } from '@dicebear/core'
import planetsDefinition from '@dicebear/styles/planets.json' with { type: 'json' }

// Style avatars are stored as `<style>:<seed>` and drawn locally, so
// profiles carry no image bytes and no third-party URL. All styles are CC0.
const addressStyle = new Style(planetsDefinition)

// The chosen styles are large (up to 180 KB each), so each loads on first
// use in its own chunk. Until it has loaded, its avatars show the address
// avatar; subscribeAvatarStyles tells the page to draw them again.
const styleLoaders = {
  lorelei: () =>
    import('@dicebear/styles/lorelei.json', { with: { type: 'json' } }),
  jonna: () =>
    import('@dicebear/styles/jonna.json', { with: { type: 'json' } }),
  'jonna-kids': () =>
    import('@dicebear/styles/jonna-kids.json', { with: { type: 'json' } }),
  waves: () =>
    import('@dicebear/styles/waves.json', { with: { type: 'json' } }),
  landscape: () =>
    import('@dicebear/styles/landscape.json', { with: { type: 'json' } }),
}

export const avatarStyles = Object.keys(styleLoaders)

// Lorelei is black line art on a transparent canvas, unreadable on the dark
// theme, so it gets a white background. Mirrors app/src/ui/styleAvatar.ts.
const styleOptions = {
  lorelei: { backgroundColor: '#ffffff' },
}

const styles = new Map()
const loadingStyles = new Map()
const styleListeners = new Set()

export function loadAvatarStyle(style) {
  if (styles.has(style)) return Promise.resolve()
  if (!Object.hasOwn(styleLoaders, style)) {
    return Promise.reject(new Error(`Unknown avatar style: ${style}`))
  }
  let loading = loadingStyles.get(style)
  if (!loading) {
    loading = styleLoaders[style]()
      .then(module => {
        styles.set(style, new Style(module.default))
        for (const listener of styleListeners) listener()
      })
      .finally(() => loadingStyles.delete(style))
    loadingStyles.set(style, loading)
  }
  return loading
}

/** Calls `listener` each time a style finishes loading. */
export function subscribeAvatarStyles(listener) {
  styleListeners.add(listener)
  return () => styleListeners.delete(listener)
}

/** Changes whenever a style finishes loading. */
export function getLoadedAvatarStyleCount() {
  return styles.size
}
// The seed is free text so users can edit it: an address, a random hex
// string from the dice button, or anything else within the charset.
const RANDOM_AVATAR_PATTERN = /^([a-z-]+):([0-9A-Za-z_-]{1,64})$/

function createStyleAvatar(style, seed) {
  const instance = styles.get(style)
  if (!instance) {
    loadAvatarStyle(style).catch(() => {})
    return ''
  }
  return new Avatar(instance, { ...styleOptions[style], seed }).toDataUri()
}

function parseRandomAvatar(avatar) {
  if (typeof avatar !== 'string') return null
  const match = RANDOM_AVATAR_PATTERN.exec(avatar.trim())
  if (!match || !Object.hasOwn(styleLoaders, match[1])) return null
  return { style: match[1], seed: match[2] }
}

export function getStyleAvatarSeed(avatar) {
  return parseRandomAvatar(avatar)?.seed || ''
}

export function getRandomAvatarStyle(avatar) {
  return parseRandomAvatar(avatar)?.style || ''
}

export function isRandomAvatarValue(avatar) {
  return Boolean(parseRandomAvatar(avatar))
}

export function createStyleAvatarValue(style, seed) {
  const value = `${style}:${String(seed || '')}`
  if (!parseRandomAvatar(value)) {
    throw new Error(`Invalid avatar style or seed: ${value}`)
  }
  return value
}

export function createRandomAvatarValue(style = avatarStyles[0]) {
  const bytes = crypto.getRandomValues(new Uint8Array(8))
  const seed = Array.from(bytes, byte =>
    byte.toString(16).padStart(2, '0')
  ).join('')
  return createStyleAvatarValue(style, seed)
}

// The seed is the lowercase address, as message authors are written
// (docs/protocol/v2/chat.md §6.3): one account, one picture everywhere.
export function createAddressAvatar(address) {
  return new Avatar(addressStyle, {
    seed: 'most.box@' + String(address).toLowerCase(),
  }).toDataUri()
}

// The built-in pictures (0.8.5 and earlier) are gone; profiles and member
// records that still name one get the address avatar instead of a 404.
const RETIRED_DEFAULT_AVATAR_PATTERN = /^\/avatars\/default\/[^/]+\.svg$/

export function generateAvatar(address, avatar) {
  const random = parseRandomAvatar(avatar)
  if (random) {
    const drawn = createStyleAvatar(random.style, random.seed)
    if (drawn) return drawn
    return address ? createAddressAvatar(address) : '/avatar.png'
  }
  const retired =
    typeof avatar === 'string' &&
    RETIRED_DEFAULT_AVATAR_PATTERN.test(avatar.trim())
  if (avatar && !retired) return avatar
  if (!address) return '/avatar.png'
  return createAddressAvatar(address)
}
