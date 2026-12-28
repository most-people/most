// Games: random-match Gomoku (docs/protocol/v2/gomoku.md). The built-in
// node plays the network game; while it looks for an opponent the screen
// runs a local practice game against the AI with the same rules module as
// the node and the web page.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import {
  Flag,
  LogOut,
  MessageCircle,
  RotateCcw,
  Send,
  ShieldOff,
  SkipForward,
} from 'lucide-react-native'
import { useI18n, type MessageKey } from '../../i18n'
import type {
  GomokuColor,
  GomokuListener,
  GomokuMessage,
  GomokuMode,
  GomokuState,
} from '../../mobileCore/types'
import { MailTextSheet } from '../../support/MailTextReview'
import type { MailText } from '../../support/useMailText'
import { useMostBoxTheme, type MostBoxTheme } from '../../ui/theme'
import { getGlassSurfaceStyle } from '../../ui/components'
import { useFeedback } from '../../ui/feedback'
import {
  BLACK,
  BLOCKED,
  BOARD_SIZE,
  EMPTY,
  WHITE,
  chooseAiMove,
  createGame,
  createSetup,
  gameResult,
  playMove,
} from '../../../../server/src/core/gomoku.js'

type PracticeGame = ReturnType<typeof createGame>

export type GamesClient = {
  getGomoku: () => Promise<GomokuState>
  startGomoku: (mode: GomokuMode) => Promise<GomokuState>
  nextGomoku: (mode?: GomokuMode) => Promise<GomokuState>
  leaveGomoku: () => Promise<GomokuState>
  sendGomokuMessage: (text: string) => Promise<GomokuState>
  playGomokuMove: (cell: number) => Promise<GomokuState>
  blockGomoku: () => Promise<GomokuState>
  subscribeGomoku: (listener: GomokuListener) => () => void
}

type GamesScreenProps = {
  /** Why games cannot be played here, or null when they can. */
  blockedReason: MessageKey | null
  client: GamesClient
}

const MODES: GomokuMode[] = ['normal', 'opening', 'blocked']
const AI_DELAY_MS = 450
const MAX_TEXT_LENGTH = 1000
/** Messages shown under the board; the node keeps more. */
const SHOWN_MESSAGES = 50
/** Closer to the end of the page than this counts as reading the chat. */
const CHAT_END_SLACK = 24
/** Opponent messages quoted in a report email. */
const REPORTED_MESSAGES = 20
/** Star points: the four 3-3 points and tengen. */
const STAR_POINTS = new Set([48, 56, 112, 168, 176])

const colorOf = (value: number | null): GomokuColor | null =>
  value === BLACK ? 'black' : value === WHITE ? 'white' : null

function newPracticeGame(mode: GomokuMode): PracticeGame {
  return createGame(
    createSetup(mode, (n: number) => Math.floor(Math.random() * n))
  )
}

function errorKey(error: unknown): MessageKey {
  const code = (error as { code?: unknown } | null)?.code
  return code === 'RATE_LIMITED'
    ? 'games.error.rateLimited'
    : 'games.error.action'
}

type BoardProps = {
  cells: number[]
  lastMove: number | null
  winLine: number[] | null
  playable: boolean
  onPlay: (cell: number) => void
  styles: ReturnType<typeof createStyles>
}

function Board({
  cells,
  lastMove,
  winLine,
  playable,
  onPlay,
  styles,
}: BoardProps) {
  const { t } = useI18n()
  const winSet = useMemo(() => new Set(winLine ?? []), [winLine])
  // One flex row per board row: equal flex shares keep every point square
  // even when the width is not a multiple of 15 pixels.
  const rows = Array.from({ length: BOARD_SIZE }, (_, row) =>
    cells.slice(row * BOARD_SIZE, (row + 1) * BOARD_SIZE)
  )
  return (
    <View accessibilityLabel={t('games.board')} style={styles.board}>
      {rows.map((rowCells, row) => (
        <View key={row} style={styles.boardRow}>
          {rowCells.map((value, col) => {
            const cell = row * BOARD_SIZE + col
            const color = colorOf(value)
            const canPlay = playable && value === EMPTY
            return (
              <Pressable
                key={cell}
                accessibilityRole="button"
                disabled={!canPlay}
                onPress={() => onPlay(cell)}
                style={styles.point}
              >
                <View
                  style={[
                    styles.lineH,
                    col === 0 ? styles.lineStart : null,
                    col === BOARD_SIZE - 1 ? styles.lineEnd : null,
                  ]}
                />
                <View
                  style={[
                    styles.lineV,
                    row === 0 ? styles.lineTop : null,
                    row === BOARD_SIZE - 1 ? styles.lineBottom : null,
                  ]}
                />
                {STAR_POINTS.has(cell) && value === EMPTY ? (
                  <View style={styles.star} />
                ) : null}
                {value === BLOCKED ? <View style={styles.blocked} /> : null}
                {color ? (
                  <View
                    style={[
                      styles.stone,
                      color === 'black' ? styles.stoneBlack : styles.stoneWhite,
                      winSet.has(cell) ? styles.stoneWin : null,
                    ]}
                  >
                    {cell === lastMove ? <View style={styles.last} /> : null}
                  </View>
                ) : null}
              </Pressable>
            )
          })}
        </View>
      ))}
    </View>
  )
}

export function GamesScreen({ blockedReason, client }: GamesScreenProps) {
  const { t } = useI18n()
  const { alert, toast } = useFeedback()
  const theme = useMostBoxTheme()
  const styles = useMemo(() => createStyles(theme), [theme])
  const frameRef = useRef<View>(null)
  const [top, setTop] = useState(0)
  const [state, setState] = useState<GomokuState | null>(null)
  // The mode picked before entering the lobby; the node's mode after that.
  const [pickedMode, setPickedMode] = useState<GomokuMode>('normal')
  const [practice, setPractice] = useState<PracticeGame | null>(null)
  const [draft, setDraft] = useState('')
  const [reportText, setReportText] = useState<MailText | null>(null)
  const [busy, setBusy] = useState(false)
  const [sending, setSending] = useState(false)
  // The chat is below the board: opponent messages count as unread until
  // the page is scrolled to its end.
  const [seenSeq, setSeenSeq] = useState(0)
  const scrollRef = useRef<ScrollView>(null)
  const scrollBox = useRef({ offset: 0, viewport: 0, content: 0 })

  const fail = useCallback(
    (error: unknown) => toast(t(errorKey(error)), 'error'),
    [t, toast]
  )

  // Kept in a ref so a language change does not re-run the effect below,
  // which would leave the game.
  const failRef = useRef(fail)
  failRef.current = fail

  // Follow the node's pushes; leaving the screen leaves the game (§4.5).
  useEffect(() => {
    if (blockedReason) return
    let active = true
    let unsubscribe = () => {}
    try {
      unsubscribe = client.subscribeGomoku(next => {
        if (active) setState(next)
      })
    } catch (error) {
      failRef.current(error)
      return
    }
    client
      .getGomoku()
      .then(next => {
        if (active) setState(next)
      })
      .catch(error => failRef.current(error))
    return () => {
      active = false
      unsubscribe()
      client.leaveGomoku().catch(() => {})
    }
  }, [blockedReason, client])

  const received = (state?.messages ?? []).filter(
    message => message.from === 'opponent'
  )
  const lastSeq = received.at(-1)?.seq ?? 0
  const lastSeqRef = useRef(lastSeq)
  lastSeqRef.current = lastSeq
  const unread = received.filter(message => message.seq > seenSeq).length

  // Sequence numbers start over with each opponent.
  useEffect(() => {
    if (lastSeq === 0) setSeenSeq(0)
  }, [lastSeq])

  const measureChat = (change: Partial<typeof scrollBox.current>) => {
    const before = scrollBox.current
    const box = { ...before, ...change }
    scrollBox.current = box
    const atEnd = (b: typeof box) =>
      b.offset + b.viewport >= b.content - CHAT_END_SLACK
    if (atEnd(box)) setSeenSeq(lastSeqRef.current)
    // Someone who scrolled down to the chat stays with the newest message.
    else if (box.content > before.content && before.offset > 0 && atEnd(before))
      scrollRef.current?.scrollToEnd({ animated: true })
  }

  const status = state?.status ?? 'idle'
  const mode: GomokuMode =
    status === 'idle' ? pickedMode : (state?.mode ?? 'normal')

  // The practice game lives only while searching and follows the mode.
  useEffect(() => {
    setPractice(status === 'searching' ? newPracticeGame(mode) : null)
  }, [status, mode])

  // The AI plays white.
  useEffect(() => {
    if (practice?.turn !== WHITE) return
    const timer = setTimeout(() => {
      setPractice(current => {
        if (current?.turn !== WHITE) return current
        const cell = chooseAiMove(current)
        return cell === null ? current : playMove(current, cell) || current
      })
    }, AI_DELAY_MS)
    return () => clearTimeout(timer)
  }, [practice])

  const act = async (action: () => Promise<GomokuState>) => {
    setBusy(true)
    try {
      setState(await action())
    } catch (error) {
      fail(error)
    } finally {
      setBusy(false)
    }
  }

  const online = status !== 'searching' ? state?.game : null
  const gameInProgress = status === 'matched' && Boolean(online?.turn)

  const changeMode = (next: GomokuMode) => {
    if (next === mode) return
    setPickedMode(next)
    if (status === 'searching') void act(() => client.startGomoku(next))
    else if (status !== 'idle') void act(() => client.nextGomoku(next))
  }

  const send = async () => {
    const text = draft.trim()
    if (!text || sending) return
    setSending(true)
    try {
      setState(await client.sendGomokuMessage(text))
      setDraft('')
    } catch (error) {
      fail(error)
    } finally {
      setSending(false)
    }
  }

  // Report by email (gomoku.md §6): the opponent is anonymous, so the email
  // quotes what they said; there is no account or key to name.
  const report = () => {
    const said = (state?.messages ?? [])
      .filter(message => message.from === 'opponent')
      .slice(-REPORTED_MESSAGES)
    setReportText({
      subject: 'MostBox report: Gomoku',
      body: [
        `Game: Gomoku (${state?.mode ?? mode})`,
        `Time: ${new Date().toISOString()}`,
        'Opponent: anonymous random match',
        '',
        'Opponent messages (as shown, after the word filter):',
        ...(said.length
          ? said.map(
              message =>
                `[${new Date(message.at).toISOString()}] ${message.text}`
            )
          : ['(none)']),
        '',
        'Reason:',
      ].join('\n'),
    })
  }

  const confirmBlock = () => {
    alert(t('games.block.title'), t('games.block.hint'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('games.block'),
        style: 'destructive',
        onPress: () => {
          setBusy(true)
          client
            .blockGomoku()
            .then(next => {
              setState(next)
              toast(t('games.block.done'), 'success')
            })
            .catch(fail)
            .finally(() => setBusy(false))
        },
      },
    ])
  }

  const showMessageMenu = (message: GomokuMessage) => {
    if (message.from !== 'opponent') return
    alert(t('games.chat.options'), undefined, [
      { text: t('games.report'), onPress: report },
      { text: t('games.block'), style: 'destructive', onPress: confirmBlock },
      { text: t('common.cancel'), style: 'cancel' },
    ])
  }

  if (blockedReason) {
    return (
      <View style={styles.center}>
        <Text style={styles.hint}>{t(blockedReason)}</Text>
      </View>
    )
  }

  const modeSwitch = (
    <View accessibilityRole="radiogroup" style={styles.modes}>
      {MODES.map(item => {
        const selected = item === mode
        const disabled = busy || gameInProgress
        return (
          <Pressable
            key={item}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected, disabled }}
            disabled={disabled}
            onPress={() => changeMode(item)}
            style={[
              styles.mode,
              selected ? styles.modeActive : null,
              disabled && !selected ? styles.disabled : null,
            ]}
          >
            <Text
              style={[styles.modeText, selected ? styles.modeTextActive : null]}
            >
              {t(`games.mode.${item}`)}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )

  if (status === 'idle') {
    return (
      <ScrollView contentContainerStyle={styles.intro}>
        <Text accessibilityRole="header" style={styles.title}>
          {t('games.gomoku.name')}
        </Text>
        <Text style={styles.subtitle}>{t('games.gomoku.subtitle')}</Text>
        {modeSwitch}
        <Text style={styles.hint}>{t(`games.mode.${mode}.desc`)}</Text>
        <Text style={styles.hint}>{t('games.mode.mixed')}</Text>
        <Pressable
          accessibilityRole="button"
          disabled={busy || !state}
          onPress={() => void act(() => client.startGomoku(mode))}
          style={({ pressed }) => [
            styles.primary,
            pressed || busy || !state ? styles.disabled : null,
          ]}
        >
          <Text style={styles.primaryText}>{t('games.start')}</Text>
        </Pressable>
        <Text style={styles.notice}>{t('games.notice')}</Text>
      </ScrollView>
    )
  }

  // Board, players and turn line for whichever game is on screen.
  let board: Omit<BoardProps, 'styles'> | null = null
  let myColor: GomokuColor = 'black'
  let turn: GomokuColor | null = null
  let opponentLabel = t('games.player.opponent')
  let turnText = ''
  let practiceOver = false
  if (online) {
    board = {
      cells: online.cells,
      lastMove: online.lastMove,
      winLine: online.winLine,
      playable: status === 'matched' && online.turn === online.myColor && !busy,
      onPlay: cell => void act(() => client.playGomokuMove(cell)),
    }
    myColor = online.myColor
    turn = online.turn
    if (online.result) turnText = t(`games.result.${online.result}`)
    else if (status === 'matched') {
      turnText =
        online.turn === online.myColor
          ? t('games.turn.mine')
          : t('games.turn.opponent')
    }
  } else if (practice) {
    const result = gameResult(practice)
    practiceOver = Boolean(result)
    board = {
      cells: practice.cells,
      lastMove: practice.lastMove,
      winLine: practice.winLine,
      playable: practice.turn === BLACK,
      onPlay: cell =>
        setPractice(current =>
          current ? playMove(current, cell) || current : current
        ),
    }
    turn = colorOf(practice.turn)
    opponentLabel = t('games.player.ai')
    if (result) {
      turnText =
        result === 'draw'
          ? t('games.result.draw')
          : result === 'black'
            ? t('games.result.win')
            : t('games.result.lose')
    } else {
      turnText =
        practice.turn === BLACK ? t('games.turn.mine') : t('games.turn.ai')
    }
  }

  let statusText = t('games.status.matched')
  if (status === 'searching') statusText = t('games.status.searching')
  if (status === 'ended') {
    statusText =
      state?.endReason === 'left'
        ? t('games.status.left')
        : state?.endReason === 'blocked'
          ? t('games.status.blocked')
          : state?.endReason === 'invalid'
            ? t('games.status.invalid')
            : t('games.status.disconnected')
  }
  const messages = (state?.messages ?? []).slice(-SHOWN_MESSAGES)

  return (
    <View
      ref={frameRef}
      onLayout={() =>
        frameRef.current?.measureInWindow((_x, y) => setTop(Math.max(0, y)))
      }
      style={styles.page}
    >
      {reportText ? (
        <MailTextSheet
          title={t('games.report')}
          text={reportText}
          onClose={() => setReportText(null)}
        />
      ) : null}
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={top}
        style={styles.page}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.play}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={(_width, content) => measureChat({ content })}
          onLayout={event =>
            measureChat({ viewport: event.nativeEvent.layout.height })
          }
          onScroll={event =>
            measureChat({ offset: event.nativeEvent.contentOffset.y })
          }
          scrollEventThrottle={100}
        >
          {modeSwitch}
          <View style={styles.statusRow}>
            {status === 'searching' ? (
              <ActivityIndicator color={theme.colors.textSecondary} />
            ) : null}
            <Text style={styles.statusText}>{statusText}</Text>
            {online ? (
              <Text style={styles.meta}>
                {t(`games.color.${online.myColor}`)}
              </Text>
            ) : null}
            {status === 'searching' && (state?.lobbyPeers ?? 0) > 0 ? (
              <Text style={styles.meta}>
                {t('games.status.lobby', { count: state?.lobbyPeers ?? 0 })}
              </Text>
            ) : null}
          </View>
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void act(() => client.nextGomoku())}
              style={[styles.smallButton, busy ? styles.disabled : null]}
            >
              <SkipForward color={theme.colors.text} size={16} />
              <Text style={styles.smallButtonText}>{t('games.next')}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void act(() => client.leaveGomoku())}
              style={[styles.smallButton, busy ? styles.disabled : null]}
            >
              <LogOut color={theme.colors.text} size={16} />
              <Text style={styles.smallButtonText}>{t('games.leave')}</Text>
            </Pressable>
          </View>
          {online ? (
            <View style={styles.actions}>
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={report}
                style={[styles.smallButton, busy ? styles.disabled : null]}
              >
                <Flag color={theme.colors.text} size={16} />
                <Text style={styles.smallButtonText}>{t('games.report')}</Text>
              </Pressable>
              {state?.endReason !== 'blocked' ? (
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={confirmBlock}
                  style={[styles.smallButton, busy ? styles.disabled : null]}
                >
                  <ShieldOff color={theme.colors.text} size={16} />
                  <Text style={styles.smallButtonText}>{t('games.block')}</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
          {status === 'searching' ? (
            <Text style={styles.hint}>{t('games.practice.title')}</Text>
          ) : null}
          <View style={styles.players}>
            {(['black', 'white'] as const).map(color => (
              <View
                key={color}
                style={[
                  styles.player,
                  turn === color ? styles.playerTurn : null,
                ]}
              >
                <View
                  style={[
                    styles.dot,
                    color === 'black' ? styles.stoneBlack : styles.stoneWhite,
                  ]}
                />
                <Text style={styles.playerName}>
                  {color === myColor ? t('games.player.me') : opponentLabel}
                </Text>
              </View>
            ))}
          </View>
          {board ? <Board {...board} styles={styles} /> : null}
          <View style={styles.turnRow}>
            <Text style={styles.statusText}>{turnText}</Text>
            {practiceOver ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => setPractice(newPracticeGame(mode))}
                style={styles.smallButton}
              >
                <RotateCcw color={theme.colors.text} size={14} />
                <Text style={styles.smallButtonText}>
                  {t('games.practice.again')}
                </Text>
              </Pressable>
            ) : null}
          </View>

          <View style={styles.chat}>
            {status === 'searching' ? (
              <Text style={styles.hint}>{t('games.chat.waiting')}</Text>
            ) : messages.length === 0 ? (
              <Text style={styles.hint}>{t('games.chat.empty')}</Text>
            ) : (
              messages.map(message => (
                <Pressable
                  key={`${message.from}-${message.seq}`}
                  accessibilityHint={
                    message.from === 'opponent'
                      ? t('games.chat.optionsHint')
                      : undefined
                  }
                  delayLongPress={350}
                  onLongPress={() => showMessageMenu(message)}
                  style={[
                    styles.message,
                    message.from === 'me' ? styles.messageMine : null,
                  ]}
                >
                  <Text style={styles.meta}>
                    {message.from === 'me'
                      ? t('games.player.me')
                      : t('games.player.opponent')}
                  </Text>
                  <Text
                    selectable={message.from === 'me'}
                    style={styles.messageText}
                  >
                    {message.text}
                  </Text>
                </Pressable>
              ))
            )}
          </View>
        </ScrollView>
        {unread > 0 ? (
          <Pressable
            accessibilityLiveRegion="polite"
            accessibilityRole="button"
            onPress={() => {
              setSeenSeq(lastSeq)
              scrollRef.current?.scrollToEnd({ animated: true })
            }}
            style={styles.unread}
          >
            <MessageCircle color={theme.colors.onAccent} size={16} />
            <Text numberOfLines={1} style={styles.unreadText}>
              {t('games.chat.new', { text: received.at(-1)?.text ?? '' })}
            </Text>
            {unread > 1 ? (
              <Text style={styles.unreadCount}>{unread}</Text>
            ) : null}
          </Pressable>
        ) : null}

        <View style={styles.composer}>
          <TextInput
            editable={status === 'matched'}
            maxLength={MAX_TEXT_LENGTH}
            multiline
            onChangeText={setDraft}
            placeholder={t('games.chat.placeholder')}
            placeholderTextColor={theme.colors.textMuted}
            style={[
              styles.input,
              status !== 'matched' ? styles.disabled : null,
            ]}
            value={draft}
          />
          <Pressable
            accessibilityLabel={t('games.chat.send')}
            accessibilityRole="button"
            disabled={status !== 'matched' || sending || !draft.trim()}
            onPress={() => void send()}
            style={[
              styles.sendButton,
              status !== 'matched' || !draft.trim() ? styles.disabled : null,
            ]}
          >
            {sending ? (
              <ActivityIndicator color={theme.colors.onAccent} />
            ) : (
              <Send color={theme.colors.onAccent} size={18} />
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </View>
  )
}

const BOARD_WOOD = '#dcb46c'
const BOARD_LINE = '#5b4320'

function createStyles(theme: MostBoxTheme) {
  const { colors, radii } = theme
  return StyleSheet.create({
    page: { flex: 1 },
    center: { alignItems: 'center', padding: 24 },
    intro: { alignItems: 'center', gap: 16, padding: 24 },
    title: { color: colors.text, fontSize: 24, fontWeight: '700' },
    subtitle: {
      color: colors.textSecondary,
      fontSize: 15,
      lineHeight: 22,
      textAlign: 'center',
    },
    hint: {
      color: colors.textSecondary,
      fontSize: 13,
      lineHeight: 19,
      textAlign: 'center',
    },
    notice: { color: colors.textMuted, fontSize: 12, textAlign: 'center' },
    primary: {
      backgroundColor: colors.accent,
      borderRadius: radii.full,
      paddingHorizontal: 32,
      paddingVertical: 12,
    },
    primaryText: { color: colors.onAccent, fontSize: 16, fontWeight: '600' },
    disabled: { opacity: 0.5 },
    modes: { alignSelf: 'center', flexDirection: 'row', gap: 8 },
    mode: {
      borderColor: colors.border,
      borderRadius: radii.full,
      borderWidth: 1,
      paddingHorizontal: 14,
      paddingVertical: 7,
    },
    modeActive: { backgroundColor: colors.accent, borderColor: colors.accent },
    modeText: { color: colors.text, fontSize: 14 },
    modeTextActive: { color: colors.onAccent, fontWeight: '600' },
    play: { gap: 12, padding: 16, paddingBottom: 24 },
    statusRow: {
      alignItems: 'center',
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      justifyContent: 'center',
    },
    statusText: { color: colors.text, fontSize: 15, fontWeight: '600' },
    meta: { color: colors.textMuted, fontSize: 12 },
    players: { flexDirection: 'row', gap: 8, justifyContent: 'center' },
    player: {
      alignItems: 'center',
      borderColor: 'transparent',
      borderRadius: radii.full,
      borderWidth: 2,
      flexDirection: 'row',
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 4,
    },
    playerTurn: { borderColor: colors.accent },
    playerName: { color: colors.text, fontSize: 14 },
    dot: { borderRadius: 7, height: 14, width: 14 },
    board: {
      aspectRatio: 1,
      backgroundColor: BOARD_WOOD,
      borderRadius: radii.small,
      width: '100%',
    },
    boardRow: { flex: 1, flexDirection: 'row' },
    point: { alignItems: 'center', flex: 1, justifyContent: 'center' },
    lineH: {
      backgroundColor: BOARD_LINE,
      height: StyleSheet.hairlineWidth * 2,
      left: 0,
      position: 'absolute',
      right: 0,
    },
    lineV: {
      backgroundColor: BOARD_LINE,
      bottom: 0,
      position: 'absolute',
      top: 0,
      width: StyleSheet.hairlineWidth * 2,
    },
    lineStart: { left: '50%' },
    lineEnd: { right: '50%' },
    lineTop: { top: '50%' },
    lineBottom: { bottom: '50%' },
    star: {
      backgroundColor: BOARD_LINE,
      borderRadius: 3,
      height: 6,
      width: 6,
    },
    blocked: {
      backgroundColor: 'rgba(60, 40, 20, 0.55)',
      borderRadius: 2,
      height: '70%',
      width: '70%',
    },
    stone: {
      alignItems: 'center',
      borderRadius: 999,
      height: '86%',
      justifyContent: 'center',
      width: '86%',
    },
    stoneBlack: { backgroundColor: '#1d1d1f' },
    stoneWhite: {
      backgroundColor: '#fafafa',
      borderColor: '#9a9a9a',
      borderWidth: StyleSheet.hairlineWidth,
    },
    stoneWin: { borderColor: colors.danger, borderWidth: 2 },
    last: {
      backgroundColor: colors.danger,
      borderRadius: 3,
      height: 6,
      width: 6,
    },
    turnRow: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 12,
      justifyContent: 'center',
      minHeight: 32,
    },
    smallButton: {
      alignItems: 'center',
      borderColor: colors.border,
      borderRadius: radii.full,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 6,
      paddingHorizontal: 14,
      paddingVertical: 7,
    },
    smallButtonText: { color: colors.text, fontSize: 14 },
    chat: { gap: 8 },
    message: {
      ...getGlassSurfaceStyle(theme, 'subtle'),
      alignSelf: 'flex-start',
      gap: 2,
      maxWidth: '86%',
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    messageMine: {
      alignSelf: 'flex-end',
      backgroundColor: colors.accentSoft,
    },
    messageText: { color: colors.text, fontSize: 15, lineHeight: 21 },
    unread: {
      alignItems: 'center',
      alignSelf: 'center',
      backgroundColor: colors.accent,
      borderRadius: radii.full,
      flexDirection: 'row',
      gap: 8,
      marginVertical: 8,
      maxWidth: '86%',
      paddingHorizontal: 16,
      paddingVertical: 10,
    },
    unreadText: { color: colors.onAccent, flexShrink: 1, fontSize: 14 },
    unreadCount: { color: colors.onAccent, fontSize: 14, fontWeight: '700' },
    actions: { flexDirection: 'row', gap: 12, justifyContent: 'center' },
    composer: {
      alignItems: 'flex-end',
      borderTopColor: colors.border,
      borderTopWidth: StyleSheet.hairlineWidth,
      flexDirection: 'row',
      gap: 8,
      padding: 10,
    },
    input: {
      backgroundColor: colors.glassSubtle,
      borderColor: colors.border,
      borderRadius: radii.medium,
      borderWidth: 1,
      color: colors.text,
      flex: 1,
      fontSize: 15,
      maxHeight: 120,
      minHeight: 40,
      paddingHorizontal: 12,
      paddingVertical: 9,
    },
    sendButton: {
      alignItems: 'center',
      backgroundColor: colors.accent,
      borderRadius: radii.full,
      height: 40,
      justifyContent: 'center',
      width: 40,
    },
  })
}
