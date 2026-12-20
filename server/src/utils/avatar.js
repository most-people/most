import { Avatar, Style } from '@dicebear/core'
import landscapeDefinition from '@dicebear/styles/landscape.json' with { type: 'json' }
import loreleiDefinition from '@dicebear/styles/lorelei.json' with { type: 'json' }
import jonnaDefinition from '@dicebear/styles/jonna.json' with { type: 'json' }
import jonnaKidsDefinition from '@dicebear/styles/jonna-kids.json' with { type: 'json' }
import planetsDefinition from '@dicebear/styles/planets.json' with { type: 'json' }
import wavesDefinition from '@dicebear/styles/waves.json' with { type: 'json' }

// Style avatars are stored as `<style>:<seed>` and drawn locally, so
// profiles carry no image bytes and no third-party URL. All styles are CC0.
const addressStyle = new Style(planetsDefinition)

const styleDefinitions = {
  lorelei: loreleiDefinition,
  jonna: jonnaDefinition,
  'jonna-kids': jonnaKidsDefinition,
  waves: wavesDefinition,
  landscape: landscapeDefinition,
}

export const avatarStyles = Object.keys(styleDefinitions)

const styles = new Map()
// The seed is free text so users can edit it: an address, a random hex
// string from the dice button, or anything else within the charset.
const RANDOM_AVATAR_PATTERN = /^([a-z-]+):([0-9A-Za-z_-]{1,64})$/

function createStyleAvatar(style, seed) {
  let instance = styles.get(style)
  if (!instance) {
    instance = new Style(styleDefinitions[style])
    styles.set(style, instance)
  }
  return new Avatar(instance, { seed }).toDataUri()
}

function parseRandomAvatar(avatar) {
  if (typeof avatar !== 'string') return null
  const match = RANDOM_AVATAR_PATTERN.exec(avatar.trim())
  if (!match || !Object.hasOwn(styleDefinitions, match[1])) return null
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

export function createAddressAvatar(address) {
  return new Avatar(addressStyle, { seed: 'most.box@' + address }).toDataUri()
}

// The built-in pictures (0.8.5 and earlier) are gone; profiles and member
// records that still name one get the address avatar instead of a 404.
const RETIRED_DEFAULT_AVATAR_PATTERN = /^\/avatars\/default\/[^/]+\.svg$/

export function generateAvatar(address, avatar) {
  const random = parseRandomAvatar(avatar)
  if (random) return createStyleAvatar(random.style, random.seed)
  const retired =
    typeof avatar === 'string' &&
    RETIRED_DEFAULT_AVATAR_PATTERN.test(avatar.trim())
  if (avatar && !retired) return avatar
  if (!address) return '/avatar.png'
  return createAddressAvatar(address)
}
