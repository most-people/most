import { useEffect, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useI18n } from '../../i18n'
import { MostButton, MostTextInput } from '../../ui/components'
import { useMostBoxTheme } from '../../ui/theme'
import type { MostBoxMobileClient } from '../../mobileCore/types'
import { parseBootstrapInput } from '../../remoteNode/bootstrap'

type BootstrapSectionProps = {
  client: MostBoxMobileClient
}

/**
 * DHT bootstrap nodes of the built-in node (docs/founder-dependencies.md R1).
 * Empty uses the upstream default; a group can point at bootstrap nodes it
 * runs itself. Takes effect after the app restarts.
 */
export function BootstrapSection({ client }: BootstrapSectionProps) {
  const { t } = useI18n()
  const theme = useMostBoxTheme()
  const [text, setText] = useState('')
  const [saved, setSaved] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    void client.getBootstrap?.().then(list => {
      if (cancelled) return
      setText(list.join('\n'))
      setSaved(list.join('\n'))
    })
    return () => {
      cancelled = true
    }
  }, [client])

  const save = async () => {
    if (!client.setBootstrap || busy) return
    const { valid, invalid } = parseBootstrapInput(text)
    setMessage('')
    setError('')
    if (invalid.length > 0) {
      setError(t('node.bootstrap.invalid', { entries: invalid.join(', ') }))
      return
    }
    setBusy(true)
    try {
      await client.setBootstrap(valid)
      setText(valid.join('\n'))
      setSaved(valid.join('\n'))
      setMessage(t('node.bootstrap.saved'))
    } catch {
      setError(t('node.bootstrap.failed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <View style={styles.wrap}>
      <Text style={[styles.title, { color: theme.colors.text }]}>
        {t('node.bootstrap.title')}
      </Text>
      <Text style={[styles.note, { color: theme.colors.textSecondary }]}>
        {t('node.bootstrap.desc')}
      </Text>
      <MostTextInput
        autoCapitalize="none"
        autoCorrect={false}
        editable={!busy}
        multiline
        onChangeText={value => {
          setText(value)
          setMessage('')
          setError('')
        }}
        placeholder={t('node.bootstrap.placeholder')}
        value={text}
      />
      <MostButton
        disabled={busy || text.trim() === saved.trim()}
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
