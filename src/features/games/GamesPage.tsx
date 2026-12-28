// Games: random-match Gomoku (docs/protocol/v2/gomoku.md). The node plays
// the network game; while it looks for an opponent the page runs a local
// practice game against the AI with the same rules module.
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useNavigate } from '@tanstack/react-router'
import {
  Flag,
  Grid3x3,
  LoaderCircle,
  LogOut,
  MessageCircle,
  RotateCcw,
  Share2,
  ShieldOff,
  SkipForward,
  X,
} from 'lucide-react'
import AppShell from '~/components/AppShell'
import { AppTop } from '~/components/AppTop'
import { ChatComposer } from '~/components/ChatUi'
import { NodeCheckPending } from '~/components/NodeCheckPending'
import { MailTextActions } from '~/components/MailTextActions'
import { ModalOverlay } from '~/components/ui'
import { REPORT_EMAIL } from '~server/src/core/reportEmail.js'
import {
  buildConnectHref,
  useRequireLogin,
  useRequireNode,
} from '~/lib/accessRedirect'
import { getApiErrorMessage } from '~/lib/apiError'
import { useI18n, type MessageKey } from '~/lib/i18n'
import { api } from '~server/src/utils/api'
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
} from '~server/src/core/gomoku.js'

/** Opponent messages quoted in a report email. */
const REPORTED_MESSAGES = 20

type Color = 'black' | 'white'
type Mode = 'normal' | 'opening' | 'blocked'
type MatchStatus = 'idle' | 'searching' | 'matched' | 'ended'

type GomokuGameState = {
  cells: number[]
  turn: Color | null
  myColor: Color
  lastMove: number | null
  moves: number
  winLine: number[] | null
  result: 'win' | 'lose' | 'draw' | null
}

type GomokuMessage = {
  from: 'me' | 'opponent'
  seq: number
  text: string
  at: number
}

type GomokuState = {
  status: MatchStatus
  mode: Mode
  endReason: 'left' | 'disconnected' | 'invalid' | 'blocked' | null
  lobbyPeers: number
  messages: GomokuMessage[]
  game: GomokuGameState | null
}

type GomokuResponse = { gomoku: GomokuState }
type PracticeGame = ReturnType<typeof createGame>

const MODES: Mode[] = ['normal', 'opening', 'blocked']
const POLL_MS = 1000
const AI_DELAY_MS = 450
const MAX_TEXT_LENGTH = 1000
const COLUMNS = 'ABCDEFGHIJKLMNO'
/** Star points: the four 3-3 points and tengen. */
const STAR_POINTS = new Set([48, 56, 112, 168, 176])

const colorOf = (value: number | null): Color | null =>
  value === BLACK ? 'black' : value === WHITE ? 'white' : null

function cellName(cell: number) {
  const row = Math.floor(cell / BOARD_SIZE)
  return `${COLUMNS[cell % BOARD_SIZE]}${BOARD_SIZE - row}`
}

function newPracticeGame(mode: Mode): PracticeGame {
  return createGame(createSetup(mode, n => Math.floor(Math.random() * n)))
}

type GomokuBoardProps = {
  cells: number[]
  lastMove: number | null
  winLine: number[] | null
  playable: boolean
  onPlay: (cell: number) => void
}

function GomokuBoard({
  cells,
  lastMove,
  winLine,
  playable,
  onPlay,
}: GomokuBoardProps) {
  const { t } = useI18n()
  const winSet = useMemo(() => new Set(winLine ?? []), [winLine])
  return (
    <div className="gomoku-board" role="grid" aria-label={t('games.board')}>
      {cells.map((value, cell) => {
        const color = colorOf(value)
        const canPlay = playable && value === EMPTY
        const labelKey: MessageKey = winSet.has(cell)
          ? 'games.cell.win'
          : value === BLOCKED
            ? 'games.cell.blocked'
            : color
              ? `games.cell.${color}`
              : 'games.cell.empty'
        const className = [
          'gomoku-point',
          STAR_POINTS.has(cell) ? 'is-star' : '',
          value === BLOCKED ? 'is-blocked' : '',
          canPlay ? 'is-playable' : '',
          cell === lastMove ? 'is-last' : '',
          winSet.has(cell) ? 'is-win' : '',
        ]
          .filter(Boolean)
          .join(' ')
        return (
          <button
            key={cell}
            type="button"
            role="gridcell"
            className={className}
            disabled={!canPlay}
            aria-label={t(labelKey, { cell: cellName(cell) })}
            onClick={() => onPlay(cell)}
          >
            {color && <span className={`gomoku-stone is-${color}`} />}
          </button>
        )
      })}
    </div>
  )
}

type PlayersBarProps = {
  myColor: Color
  turn: Color | null
  opponentLabel: string
}

function PlayersBar({ myColor, turn, opponentLabel }: PlayersBarProps) {
  const { t } = useI18n()
  const sides: Color[] = ['black', 'white']
  return (
    <div className="gomoku-players">
      {sides.map(color => (
        <div
          key={color}
          className={`gomoku-player${turn === color ? ' is-turn' : ''}`}
        >
          <span className={`gomoku-stone is-${color}`} />
          <span className="gomoku-player-name">
            {color === myColor ? t('games.player.me') : opponentLabel}
          </span>
        </div>
      ))}
    </div>
  )
}

type ModeSwitchProps = {
  mode: Mode
  disabled: boolean
  onChange: (mode: Mode) => void
}

function ModeSwitch({ mode, disabled, onChange }: ModeSwitchProps) {
  const { t } = useI18n()
  return (
    <div
      className="games-modes"
      role="radiogroup"
      aria-label={t('games.mode.label')}
      title={disabled ? t('games.mode.locked') : undefined}
    >
      {MODES.map(item => (
        <button
          key={item}
          type="button"
          role="radio"
          aria-checked={item === mode}
          className={`games-mode${item === mode ? ' is-active' : ''}`}
          disabled={disabled}
          onClick={() => item !== mode && onChange(item)}
        >
          {t(`games.mode.${item}`)}
        </button>
      ))}
    </div>
  )
}

type UnreadMessages = {
  count: number
  latest: string
  show: () => void
}

/**
 * Opponent messages that arrived while `list` was off screen (on a narrow
 * page it is below the board) or the tab was hidden. They are read once the
 * list is on a visible page; until then the tab title carries the count.
 */
function useUnreadMessages(
  messages: GomokuMessage[],
  list: HTMLOListElement | null
): UnreadMessages {
  const [seenSeq, setSeenSeq] = useState(0)
  const [listVisible, setListVisible] = useState(false)
  const [pageVisible, setPageVisible] = useState(!document.hidden)

  useEffect(() => {
    const update = () => setPageVisible(!document.hidden)
    document.addEventListener('visibilitychange', update)
    return () => document.removeEventListener('visibilitychange', update)
  }, [])

  useEffect(() => {
    if (!list) return
    const observer = new IntersectionObserver(
      ([entry]) => setListVisible(entry.isIntersecting),
      { threshold: 0.5 }
    )
    observer.observe(list)
    return () => {
      observer.disconnect()
      setListVisible(false)
    }
  }, [list])

  const received = messages.filter(message => message.from === 'opponent')
  const lastSeq = received.at(-1)?.seq ?? 0
  // Sequence numbers start over with each opponent, so an empty list resets.
  useEffect(() => {
    if (lastSeq === 0 || (listVisible && pageVisible)) setSeenSeq(lastSeq)
  }, [lastSeq, listVisible, pageVisible])

  const count = received.filter(message => message.seq > seenSeq).length
  useEffect(() => {
    if (count === 0) return
    const title = document.title
    document.title = `(${count}) ${title}`
    return () => {
      document.title = title
    }
  }, [count])

  return {
    count,
    latest: received.at(-1)?.text ?? '',
    show: () => list?.scrollIntoView({ behavior: 'smooth', block: 'center' }),
  }
}

type GameMessagesProps = {
  messages: GomokuMessage[]
  onList: (list: HTMLOListElement | null) => void
}

function GameMessages({ messages, onList }: GameMessagesProps) {
  const { t } = useI18n()
  const listRef = useRef<HTMLOListElement | null>(null)
  const setList = useCallback(
    (list: HTMLOListElement | null) => {
      listRef.current = list
      onList(list)
    },
    [onList]
  )
  useEffect(() => {
    const list = listRef.current
    if (list) list.scrollTop = list.scrollHeight
  }, [messages.length])
  return (
    <ol className="games-messages" ref={setList}>
      {messages.length === 0 && (
        <li className="games-messages-empty">{t('games.chat.empty')}</li>
      )}
      {messages.map(message => (
        <li
          key={`${message.from}-${message.seq}`}
          className={`games-message games-message-${message.from}`}
        >
          <span className="games-message-author">
            {message.from === 'me'
              ? t('games.player.me')
              : t('games.player.opponent')}
          </span>
          <span className="games-message-text">{message.text}</span>
        </li>
      ))}
    </ol>
  )
}

function GomokuPanel() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const [state, setState] = useState<GomokuState | null>(null)
  // The mode picked before entering the lobby; the node's mode after that.
  const [pickedMode, setPickedMode] = useState<Mode>('normal')
  const [practice, setPractice] = useState<PracticeGame | null>(null)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  // Taken when the report is opened: the chat goes on while the user reads it.
  const [reportText, setReportText] = useState('')
  const [messageList, setMessageList] = useState<HTMLOListElement | null>(null)
  const unread = useUnreadMessages(state?.messages ?? [], messageList)

  useEffect(() => {
    let cancelled = false
    let timer: ReturnType<typeof setTimeout>
    const poll = async () => {
      try {
        const result = await api.get('api/games/gomoku').json<GomokuResponse>()
        if (!cancelled) {
          setState(result.gomoku)
          setError('')
        }
      } catch (pollError) {
        if (!cancelled) {
          setError(await getApiErrorMessage(pollError, t('games.error.load')))
        }
      }
      if (!cancelled) timer = setTimeout(poll, POLL_MS)
    }
    void poll()
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [t])

  const status = state?.status ?? 'idle'
  const mode: Mode = status === 'idle' ? pickedMode : (state?.mode ?? 'normal')

  // The practice game lives only while searching and follows the mode; a
  // match replaces it.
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

  const act = useCallback(
    async (path: 'start' | 'next' | 'leave' | 'block', nextMode?: Mode) => {
      setBusy(true)
      try {
        const result = await api
          .post(
            `api/games/gomoku/${path}`,
            nextMode ? { json: { mode: nextMode } } : undefined
          )
          .json<GomokuResponse>()
        setState(result.gomoku)
        setError('')
      } catch (actionError) {
        setError(await getApiErrorMessage(actionError, t('games.error.action')))
      } finally {
        setBusy(false)
      }
    },
    [t]
  )

  const online = status !== 'searching' ? state?.game : null
  const gameInProgress = status === 'matched' && Boolean(online?.turn)

  const changeMode = (nextMode: Mode) => {
    setPickedMode(nextMode)
    if (status === 'searching') void act('start', nextMode)
    else if (status !== 'idle') void act('next', nextMode)
  }

  const playOnline = async (cell: number) => {
    setBusy(true)
    try {
      const result = await api
        .post('api/games/gomoku/moves', { json: { cell } })
        .json<GomokuResponse>()
      setState(result.gomoku)
      setError('')
    } catch (moveError) {
      setError(await getApiErrorMessage(moveError, t('games.error.action')))
    } finally {
      setBusy(false)
    }
  }

  const send = async () => {
    const text = draft.trim()
    if (!text || sending) return
    setSending(true)
    try {
      await api.post('api/games/gomoku/messages', { json: { text } })
      setDraft('')
      const result = await api.get('api/games/gomoku').json<GomokuResponse>()
      setState(result.gomoku)
      setError('')
    } catch (sendError) {
      // The node refuses to send faster than the opponent accepts (§4.4).
      const status = (sendError as { response?: Response }).response?.status
      setError(
        status === 429
          ? t('games.error.rateLimited')
          : await getApiErrorMessage(sendError, t('games.error.action'))
      )
    } finally {
      setSending(false)
    }
  }

  // Report by email: the opponent is anonymous, so the email quotes what
  // they said; there is no account or key to name (gomoku.md §6).
  const openReport = () => {
    const said = (state?.messages ?? [])
      .filter(message => message.from === 'opponent')
      .slice(-REPORTED_MESSAGES)
    setReportText(
      [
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
      ].join('\n')
    )
  }

  const block = () => {
    if (window.confirm(t('games.block.confirm'))) void act('block')
  }

  const modeSwitch = (
    <ModeSwitch
      mode={mode}
      disabled={busy || gameInProgress}
      onChange={changeMode}
    />
  )

  if (status === 'idle') {
    return (
      <section className="games-intro">
        <h3 className="games-intro-title">{t('games.gomoku.name')}</h3>
        <p className="games-intro-subtitle">{t('games.gomoku.subtitle')}</p>
        {modeSwitch}
        <p className="games-mode-desc">{t(`games.mode.${mode}.desc`)}</p>
        <p className="games-mode-desc">{t('games.mode.mixed')}</p>
        <button
          className="btn btn-primary"
          disabled={busy || !state}
          onClick={() => void act('start', mode)}
        >
          {t('games.start')}
        </button>
        <p className="games-notice">{t('games.notice')}</p>
        {error && <p className="games-error">{error}</p>}
      </section>
    )
  }

  // Board, players and turn line for whichever game is on screen.
  let board: GomokuBoardProps | null = null
  let players: PlayersBarProps | null = null
  let turnText = ''
  let practiceOver = false
  if (online) {
    board = {
      cells: online.cells,
      lastMove: online.lastMove,
      winLine: online.winLine,
      playable: status === 'matched' && online.turn === online.myColor && !busy,
      onPlay: cell => void playOnline(cell),
    }
    players = {
      myColor: online.myColor,
      turn: online.turn,
      opponentLabel: t('games.player.opponent'),
    }
    if (online.result) {
      turnText = t(`games.result.${online.result}`)
    } else if (status === 'matched') {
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
    players = {
      myColor: 'black',
      turn: colorOf(practice.turn),
      opponentLabel: t('games.player.ai'),
    }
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

  return (
    <section className="games-play">
      <div className="games-toolbar">
        {modeSwitch}
        <div className="games-status">
          {status === 'searching' && (
            <LoaderCircle size={16} className="games-spin" />
          )}
          <span>{statusText}</span>
          {online && (
            <span className="games-status-meta">
              {t(`games.color.${online.myColor}`)}
            </span>
          )}
          {status === 'searching' && (state?.lobbyPeers ?? 0) > 0 && (
            <span className="games-status-meta">
              {t('games.status.lobby', { count: state?.lobbyPeers ?? 0 })}
            </span>
          )}
        </div>
      </div>

      <div className="games-layout">
        <div className="games-board-column">
          {status === 'searching' && (
            <p className="games-practice-title">{t('games.practice.title')}</p>
          )}
          {players && <PlayersBar {...players} />}
          {board && <GomokuBoard {...board} />}
          <div className="games-turn">
            <span>{turnText}</span>
            {practiceOver && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setPractice(newPracticeGame(mode))}
              >
                <RotateCcw size={14} />
                <span>{t('games.practice.again')}</span>
              </button>
            )}
          </div>
        </div>

        <div className="games-chat-column">
          {status === 'searching' ? (
            <p className="games-chat-waiting">{t('games.chat.waiting')}</p>
          ) : (
            <GameMessages
              messages={state?.messages ?? []}
              onList={setMessageList}
            />
          )}
          <ChatComposer
            message={draft}
            placeholder={t('games.chat.placeholder')}
            maxLength={MAX_TEXT_LENGTH}
            disabled={status !== 'matched'}
            isSendingMessage={sending}
            showAttachments={false}
            onMessageChange={setDraft}
            onSend={() => void send()}
          />
        </div>
      </div>

      <div className="games-actions">
        <button
          className="btn"
          disabled={busy}
          onClick={() => void act('next')}
        >
          <SkipForward size={16} />
          <span>{t('games.next')}</span>
        </button>
        <button
          className="btn"
          disabled={busy}
          onClick={() => void act('leave')}
        >
          <LogOut size={16} />
          <span>{t('games.leave')}</span>
        </button>
        {online && (
          <button type="button" className="btn" onClick={openReport}>
            <Flag size={16} />
            <span>{t('games.report')}</span>
          </button>
        )}
        {online && state?.endReason !== 'blocked' && (
          <button className="btn" disabled={busy} onClick={block}>
            <ShieldOff size={16} />
            <span>{t('games.block')}</span>
          </button>
        )}
        <button
          type="button"
          className="btn games-invite-action"
          onClick={() => void navigate({ href: buildConnectHref() })}
        >
          <Share2 size={16} />
          <span>{t('games.invite')}</span>
        </button>
      </div>
      {reportText && (
        <ModalOverlay onClose={() => setReportText('')}>
          <div className="modal-header">
            <h3>{t('games.report')}</h3>
            <button
              type="button"
              className="btn btn-icon"
              onClick={() => setReportText('')}
              aria-label={t('common.close')}
            >
              <X size={18} />
            </button>
          </div>
          <p className="report-hint">
            {t('report.review.hint', { email: REPORT_EMAIL })}
          </p>
          <MailTextActions subject="MostBox report: Gomoku" body={reportText} />
        </ModalOverlay>
      )}
      {error && <p className="games-error">{error}</p>}
      {unread.count > 0 && (
        <button
          type="button"
          className="btn games-unread"
          onClick={unread.show}
        >
          <MessageCircle size={16} />
          <span className="games-unread-text" role="status">
            {t('games.chat.new', { text: unread.latest })}
          </span>
          {unread.count > 1 && (
            <span className="games-unread-count">{unread.count}</span>
          )}
        </button>
      )}
    </section>
  )
}

type GameId = 'gomoku'

// Add a game here and a render branch below; the sidebar lists them all.
const GAMES: Array<{ id: GameId; icon: ReactNode; labelKey: MessageKey }> = [
  { id: 'gomoku', icon: <Grid3x3 size={16} />, labelKey: 'games.gomoku.name' },
]

function GamesPageContent() {
  const { t } = useI18n()
  const [currentGame, setCurrentGame] = useState<GameId>('gomoku')
  return (
    <AppShell
      sidebar={({ closeSidebar }) => (
        <>
          <AppTop onNavigate={closeSidebar} />
          <nav className="sidebar-nav">
            {GAMES.map(game => (
              <button
                key={game.id}
                onClick={() => {
                  setCurrentGame(game.id)
                  closeSidebar()
                }}
                className={`sidebar-nav-btn ${currentGame === game.id ? 'active' : ''}`}
              >
                {game.icon}
                <span>{t(game.labelKey)}</span>
              </button>
            ))}
          </nav>
        </>
      )}
      headerTitle={<h2 className="header-title">{t('games.title')}</h2>}
    >
      <div className="games-page">
        <div className="games-container">
          {currentGame === 'gomoku' && <GomokuPanel />}
        </div>
      </div>
    </AppShell>
  )
}

export default function GamesPage() {
  const node = useRequireNode()
  const signedIn = useRequireLogin(node === 'ready')
  if (node === 'checking') return <NodeCheckPending />
  return node === 'ready' && signedIn ? <GamesPageContent /> : null
}
