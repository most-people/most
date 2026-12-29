import { Avatar, Style } from '@dicebear/core'
import jonnaKidsDefinition from '@dicebear/styles/jonna-kids.json'
import jonnaDefinition from '@dicebear/styles/jonna.json'
import landscapeDefinition from '@dicebear/styles/landscape.json'
import loreleiDefinition from '@dicebear/styles/lorelei.json'
import planetsDefinition from '@dicebear/styles/planets.json'
import wavesDefinition from '@dicebear/styles/waves.json'

// Style avatars are `<style>:<seed>` values drawn locally. The style list
// mirrors server/src/utils/avatar.js and docs/protocol/v2/chat.md §6.3.
const styleDefinitions = {
  lorelei: loreleiDefinition,
  jonna: jonnaDefinition,
  'jonna-kids': jonnaKidsDefinition,
  waves: wavesDefinition,
  landscape: landscapeDefinition,
}

export const avatarStyles = Object.keys(styleDefinitions)

// Lorelei is black line art on a transparent canvas, unreadable on the dark
// theme, so it gets a white background. Mirrors server/src/utils/avatar.js.
const styleOptions: Partial<
  Record<keyof typeof styleDefinitions, { backgroundColor: string }>
> = {
  lorelei: { backgroundColor: '#ffffff' },
}

const STYLE_AVATAR_PATTERN = /^([a-z-]+):([0-9A-Za-z_-]{1,64})$/
const styles = new Map<string, Style>()

export function styleAvatarXml(avatar?: string): string | null {
  const match = STYLE_AVATAR_PATTERN.exec(String(avatar || '').trim())
  if (!match || !Object.hasOwn(styleDefinitions, match[1])) return null
  const name = match[1] as keyof typeof styleDefinitions
  let style = styles.get(name)
  if (!style) {
    style = new Style(styleDefinitions[name])
    styles.set(name, style)
  }
  return new Avatar(style, { ...styleOptions[name], seed: match[2] }).toString()
}

let accountStyle: Style | null = null

/**
 * The planet avatar shown for an account address before a profile avatar is
 * set. The seed is the lowercase address, as message authors are written.
 */
export function accountAvatarXml(address: string): string {
  accountStyle ??= new Style(planetsDefinition)
  return new Avatar(accountStyle, {
    seed: 'most.box@' + address.toLowerCase(),
  }).toString()
}
