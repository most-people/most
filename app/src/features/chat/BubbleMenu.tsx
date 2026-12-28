import { useState, type ReactNode } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useI18n } from '../../i18n'
import {
  getBubbleMenuPosition,
  type Rect,
  type Size,
} from './bubbleMenuPosition'

const MENU_COLOR = '#4c4c4c'

type BubbleMenuProps = {
  /** The bubble, relative to the view this menu fills. */
  bubble: Rect
  items: Array<{
    key: string
    label: string
    icon: (color: string) => ReactNode
    onPress: () => void
  }>
  onClose: () => void
}

/** The menu of one message, beside its bubble; fills the message list. */
export function BubbleMenu({ bubble, items, onClose }: BubbleMenuProps) {
  const { t } = useI18n()
  const [list, setList] = useState<Size | null>(null)
  const [menu, setMenu] = useState<Size | null>(null)
  // Measured first, shown once its place is known.
  const position =
    list && menu ? getBubbleMenuPosition(bubble, list, menu) : null

  return (
    <View
      style={[StyleSheet.absoluteFill, styles.layer]}
      onLayout={event => setList(event.nativeEvent.layout)}
      accessibilityViewIsModal
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('common.close')}
        onPress={onClose}
        style={StyleSheet.absoluteFill}
      />
      <View
        onLayout={event => setMenu(event.nativeEvent.layout)}
        style={[
          styles.menu,
          position
            ? { left: position.left, top: position.top }
            : styles.measuring,
        ]}
      >
        {items.map(item => (
          <Pressable
            key={item.key}
            accessibilityRole="button"
            accessibilityLabel={item.label}
            onPress={() => {
              onClose()
              item.onPress()
            }}
            style={({ pressed }) => [
              styles.item,
              pressed ? styles.pressed : null,
            ]}
          >
            {item.icon('#ffffff')}
            <Text maxFontSizeMultiplier={1.4} style={styles.label}>
              {item.label}
            </Text>
          </Pressable>
        ))}
      </View>
      {position?.arrow ? (
        <View
          pointerEvents="none"
          style={[
            styles.arrow,
            {
              left: position.left + position.arrowLeft - 6,
              top:
                position.arrow === 'down'
                  ? position.top + menu!.height - 6
                  : position.top - 6,
            },
          ]}
        />
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  // Above the composer, which comes later in the same view.
  layer: { zIndex: 1 },
  menu: {
    position: 'absolute',
    flexDirection: 'row',
    padding: 4,
    borderRadius: 8,
    backgroundColor: MENU_COLOR,
  },
  measuring: { left: 0, top: 0, opacity: 0 },
  item: {
    minWidth: 64,
    minHeight: 56,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 8,
    borderRadius: 6,
  },
  pressed: { backgroundColor: 'rgba(255,255,255,0.15)' },
  label: { color: '#ffffff', fontSize: 12 },
  arrow: {
    position: 'absolute',
    width: 12,
    height: 12,
    backgroundColor: MENU_COLOR,
    transform: [{ rotate: '45deg' }],
  },
})
