import { useEffect, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useI18n } from '../../i18n'
import { MostButton, MostTextInput } from '../../ui/components'
import { useMostBoxTheme } from '../../ui/theme'
import type { MostBoxMobileClient } from '../../mobileCore/types'
import { normalizeRelayPublicKey } from '../../remoteNode/relay'

type RelaySectionProps = {
  client: MostBoxMobileClient
}

/**
 * Blind relay of the built-in node (docs/decentralization-plan.md 3.4).
 * Empty means no relay; there is no built-in default. Takes effect after the
 * app restarts.
 */
export function RelaySection({ client }: RelaySectionProps) {
  const { t } = useI18n()
  const theme = useMostBoxTheme()
  const [text, setText] = useState('')
  const [saved, setSaved] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    void client.getRelayPublicKey?.().then(key => {
      if (cancelled) return
      setText(key)
      setSaved(key)
    })
    return () => {
      cancelled = true
    }
  }, [client])

  const save = async () => {
    if (!client.setRelayPublicKey || busy) return
    const input = text.trim()
    const key = normalizeRelayPublicKey(input)
    setMessage('')
    setError('')
    if (input && !key) {
      setError(t('node.relay.invalid'))
      return
    }
    setBusy(true)
    try {
      await client.setRelayPublicKey(key)
      setText(key)
      setSaved(key)
      setMessage(t('node.bootstrap.saved'))
    } catch {
      setError(t('node.relay.failed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <View style={styles.wrap}>
      <Text style={[styles.title, { color: theme.colors.text }]}>
        {t('node.relay.title')}
      </Text>
      <Text style={[styles.note, { color: theme.colors.textSecondary }]}>
        {t('node.relay.desc')}
      </Text>
      <MostTextInput
        autoCapitalize="none"
        autoCorrect={false}
        editable={!busy}
        onChangeText={value => {
          setText(value)
          setMessage('')
          setError('')
        }}
        placeholder={t('node.relay.placeholder')}
        value={text}
      />
      <MostButton
        disabled={busy || text.trim() === saved}
        onPress={() => void save()}
      >
        {t('node.bootstrap.save')}
      </MostButton>
      {message ? (
        <Text style={[styles.note, { color: theme.colors.textSecondary }]}>
          {message}
        </Text>
      ) : null}
      {error ? (
        <Text style={[styles.note, { color: theme.colors.danger }]}>
          {error}
        </Text>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { gap: 12, marginTop: 12 },
  title: { fontSize: 15, fontWeight: '700' },
  note: { fontSize: 13, lineHeight: 18 },
})
