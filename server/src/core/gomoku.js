// Gomoku rules, the three opening modes and the practice AI
// (docs/protocol/v2/gomoku.md §5). Pure functions with no imports: the
// daemon validates network moves with them and the web page uses them for
// the board and the practice AI.

export const BOARD_SIZE = 15
export const CELL_COUNT = BOARD_SIZE * BOARD_SIZE
export const EMPTY = 0
export const BLACK = 1
export const WHITE = 2
export const BLOCKED = 3
/** Tengen, the center point; never blocked. */
export const CENTER = 112
export const WIN_LENGTH = 5
export const GOMOKU_MODES = Object.freeze(['normal', 'opening', 'blocked'])
/** After this many attempts with a three in a row, use an empty board. */
export const SETUP_MAX_ATTEMPTS = 16

const DIRECTIONS = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
]

export function isGomokuMode(value) {
  return GOMOKU_MODES.includes(value)
}

export function opponentOf(color) {
  return color === BLACK ? WHITE : BLACK
}

export function isCell(value) {
  return Number.isInteger(value) && value >= 0 && value < CELL_COUNT
}

const rowOf = cell => Math.floor(cell / BOARD_SIZE)
const colOf = cell => cell % BOARD_SIZE

/** Cells whose row and column both lie in [low, high], ascending. */
function region(low, high) {
  const cells = []
  for (let cell = 0; cell < CELL_COUNT; cell += 1) {
    const row = rowOf(cell)
    const col = colOf(cell)
    if (row >= low && row <= high && col >= low && col <= high) cells.push(cell)
  }
  return cells
}

/** The longest same-color line through `cell` (cells in board order). */
export function lineThrough(cells, cell) {
  const color = cells[cell]
  if (color !== BLACK && color !== WHITE) return [cell]
  let best = [cell]
  for (const [dr, dc] of DIRECTIONS) {
    const line = [cell]
    for (const sign of [-1, 1]) {
      let r = rowOf(cell) + dr * sign
      let c = colOf(cell) + dc * sign
      while (
        r >= 0 &&
        r < BOARD_SIZE &&
        c >= 0 &&
        c < BOARD_SIZE &&
        cells[r * BOARD_SIZE + c] === color
      ) {
        line.push(r * BOARD_SIZE + c)
        r += dr * sign
        c += dc * sign
      }
    }
    if (line.length > best.length) best = line
  }
  return best.sort((a, b) => a - b)
}

function hasThree(cells) {
  for (let cell = 0; cell < CELL_COUNT; cell += 1) {
    if (cells[cell] !== EMPTY && cells[cell] !== BLOCKED) {
      if (lineThrough(cells, cell).length >= 3) return true
    }
  }
  return false
}

/**
 * The opening board for a mode (§5.2). `draw(n)` returns an integer in
 * [0, n); the network game feeds it from the shared seed, the practice game
 * from Math.random. Every draw happens in the order written here.
 */
export function createSetup(mode, draw) {
  const empty = () => new Array(CELL_COUNT).fill(EMPTY)
  const take = list => list.splice(draw(list.length), 1)[0]
  if (mode === 'opening') {
    for (let attempt = 0; attempt < SETUP_MAX_ATTEMPTS; attempt += 1) {
      const cells = empty()
      const open = region(3, 11)
      const pairs = 2 + draw(2)
      for (let i = 0; i < pairs; i += 1) {
        cells[take(open)] = BLACK
        cells[take(open)] = WHITE
      }
      if (!hasThree(cells)) return cells
    }
    return empty()
  }
  if (mode === 'blocked') {
    const cells = empty()
    const open = region(2, 12).filter(cell => cell !== CENTER)
    const count = 6 + draw(5)
    for (let i = 0; i < count; i += 1) cells[take(open)] = BLOCKED
    return cells
  }
  return empty()
}

/**
 * @typedef {object} GomokuGame
 * @property {number[]} cells 225 cells: EMPTY, BLACK, WHITE or BLOCKED
 * @property {number | null} turn BLACK or WHITE to move; null when over
 * @property {number | null} lastMove
 * @property {number} moves stones played so far
 * @property {number | null} winner BLACK or WHITE; null for none or a draw
 * @property {number[] | null} winLine the winning cells
 */

/**
 * A new game: black moves first.
 * @param {number[]} cells
 * @returns {GomokuGame}
 */
export function createGame(cells) {
  return {
    cells: [...cells],
    turn: BLACK,
    lastMove: null,
    moves: 0,
    winner: null,
    winLine: null,
  }
}

/**
 * Plays `cell` for the side to move. Returns the next game, or null when the
 * move is illegal. Five or more in a row wins; a full board is a draw.
 * @param {GomokuGame} game
 * @param {number} cell
 * @returns {GomokuGame | null}
 */
export function playMove(game, cell) {
  if (!game.turn || !isCell(cell) || game.cells[cell] !== EMPTY) return null
  const mover = game.turn
  const cells = [...game.cells]
  cells[cell] = mover
  const line = lineThrough(cells, cell)
  const won = line.length >= WIN_LENGTH
  const full = !cells.includes(EMPTY)
  return {
    cells,
    turn: won || full ? null : opponentOf(mover),
    lastMove: cell,
    moves: game.moves + 1,
    winner: won ? mover : null,
    winLine: won ? line : null,
  }
}

/** 'black', 'white' or 'draw' once the game is over; null before. */
export function gameResult(game) {
  if (game.turn) return null
  if (game.winner === BLACK) return 'black'
  if (game.winner === WHITE) return 'white'
  return 'draw'
}

// Pattern scores for the practice AI: [stones in a row][open ends].
const PATTERN_SCORES = [
  [0, 0, 0],
  [0, 1, 10],
  [0, 10, 100],
  [0, 100, 1000],
  [0, 1000, 10000],
]
const FIVE_SCORE = 1_000_000

/** How good placing `color` on `cell` would be for that color. */
function patternScore(cells, cell, color) {
  let total = 0
  for (const [dr, dc] of DIRECTIONS) {
    let count = 1
    let openEnds = 0
    for (const sign of [-1, 1]) {
      let r = rowOf(cell) + dr * sign
      let c = colOf(cell) + dc * sign
      while (
        r >= 0 &&
        r < BOARD_SIZE &&
        c >= 0 &&
        c < BOARD_SIZE &&
        cells[r * BOARD_SIZE + c] === color
      ) {
        count += 1
        r += dr * sign
        c += dc * sign
      }
      if (
        r >= 0 &&
        r < BOARD_SIZE &&
        c >= 0 &&
        c < BOARD_SIZE &&
        cells[r * BOARD_SIZE + c] === EMPTY
      ) {
        openEnds += 1
      }
    }
    total += count >= WIN_LENGTH ? FIVE_SCORE : PATTERN_SCORES[count][openEnds]
  }
  return total
}

/** Empty cells within two steps of a stone; the center on an empty board. */
function candidates(cells) {
  const near = []
  for (let cell = 0; cell < CELL_COUNT; cell += 1) {
    if (cells[cell] !== EMPTY) continue
    let found = false
    for (let dr = -2; dr <= 2 && !found; dr += 1) {
      for (let dc = -2; dc <= 2 && !found; dc += 1) {
        const r = rowOf(cell) + dr
        const c = colOf(cell) + dc
        if (r < 0 || r >= BOARD_SIZE || c < 0 || c >= BOARD_SIZE) continue
        const value = cells[r * BOARD_SIZE + c]
        if (value === BLACK || value === WHITE) found = true
      }
    }
    if (found) near.push(cell)
  }
  if (near.length) return near
  if (cells[CENTER] === EMPTY) return [CENTER]
  return cells.flatMap((value, cell) => (value === EMPTY ? [cell] : []))
}

/**
 * A practice opponent: scores each nearby point by the line it would make
 * for itself and the line it would stop for the other side, with a little
 * noise so games differ. Wins when it can and blocks an open four or five.
 */
export function chooseAiMove(game, random = Math.random) {
  const color = game.turn
  if (!color) return null
  const other = opponentOf(color)
  let best = null
  let bestScore = -Infinity
  for (const cell of candidates(game.cells)) {
    const attack = patternScore(game.cells, cell, color)
    const defense = patternScore(game.cells, cell, other)
    const score = attack * 1.1 + defense + random() * 5
    if (score > bestScore) {
      bestScore = score
      best = cell
    }
  }
  return best
}
