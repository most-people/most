import { useMemo, useState } from 'react'
import { Image, StyleSheet, View } from 'react-native'
import { AvatarSvg } from '../../ui/AvatarSvg'
import { Avatar, Style } from '@dicebear/core'
import planetsDefinition from '@dicebear/styles/planets.json'
import { styleAvatarXml } from '../../ui/styleAvatar'

type ChatAvatarProps = { address: string; avatar?: string }

export function ChatAvatar({ address, avatar }: ChatAvatarProps) {
  const [failedUri, setFailedUri] = useState('')
  const fallback = useMemo(
    () =>
      new Avatar(new Style(planetsDefinition), {
        seed: 'most.box@' + address,
      }).toString(),
    [address]
  )
  const styleXml = useMemo(() => styleAvatarXml(avatar), [avatar])
  return (
    <View style={styles.avatar}>
      {styleXml ? (
        <AvatarSvg xml={styleXml} size={40} />
      ) : avatar && avatar !== failedUri ? (
        <Image
          source={{ uri: avatar }}
          style={styles.image}
          onError={() => setFailedUri(avatar)}
        />
      ) : (
        <AvatarSvg xml={fallback} size={40} />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 5,
    overflow: 'hidden',
    flexShrink: 0,
  },
  image: { width: 40, height: 40 },
})
