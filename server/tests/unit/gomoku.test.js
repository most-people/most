// Gomoku rules, opening modes and practice AI (docs/protocol/v2/gomoku.md §5).
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  BLACK,
  BLOCKED,
  BOARD_SIZE,
  CELL_COUNT,
  CENTER,
  EMPTY,
  GOMOKU_MODES,
  WHITE,
  chooseAiMove,
  createGame,
  createSetup,
  gameResult,
  isGomokuMode,
  lineThrough,
  playMove,
} from '../../src/core/gomoku.js'

const at = (row, col) => row * BOARD_SIZE + col
const empty = () => new Array(CELL_COUNT).fill(EMPTY)

/** A seeded random in [0, 1) so failures can be replayed. */
function seededRandom(seed) {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 2 ** 32
  }
}

const drawFrom = random => n => Math.floor(random() * n)

function play(game, cells) {
  for (const cell of cells) {
    game = playMove(game, cell)
    assert.ok(game, `move ${cell} should be legal`)
  }
  return game
}

function longestRun(cells) {
  let best = 0
  cells.forEach((value, cell) => {
    if (value === BLACK || value === WHITE) {
      best = Math.max(best, lineThrough(cells, cell).length)
    }
  })
  return best
}

describe('gomoku rules', () => {
  it('starts with black and alternates turns', () => {
    let game = createGame(empty())
    assert.equal(game.turn, BLACK)
    game = playMove(game, CENTER)
    assert.equal(game.cells[CENTER], BLACK)
    assert.equal(game.turn, WHITE)
    assert.equal(game.lastMove, CENTER)
    assert.equal(game.moves, 1)
  })

  it('refuses occupied, blocked and off-board cells', () => {
    const cells = empty()
    cells[0] = BLOCKED
    let game = playMove(createGame(cells), CENTER)
    assert.equal(playMove(game, CENTER), null)
    assert.equal(playMove(game, 0), null)
    assert.equal(playMove(game, -1), null)
    assert.equal(playMove(game, CELL_COUNT), null)
    assert.equal(playMove(game, 1.5), null)
  })

  it('wins on five in a row in every direction', () => {
    const lines = [
      [0, 1],
      [1, 0],
      [1, 1],
      [1, -1],
    ]
    for (const [dr, dc] of lines) {
      const black = [0, 1, 2, 3, 4].map(i => at(5 + dr * i, 7 + dc * i))
      // White plays far away on row 0 or 14.
      const white = [0, 2, 4, 6].map(i => at(dr === 1 ? 0 : 14, i))
      const order = []
      for (let i = 0; i < 4; i++) order.push(black[i], white[i])
      let game = play(createGame(empty()), order)
      assert.equal(game.turn, BLACK)
      game = playMove(game, black[4])
      assert.equal(game.turn, null)
      assert.equal(game.winner, BLACK)
      assert.equal(gameResult(game), 'black')
      assert.deepEqual(
        game.winLine,
        [...black].sort((a, b) => a - b)
      )
      assert.equal(playMove(game, at(10, 10)), null)
    }
  })

  it('counts six or more in a row as a win (no overline rule)', () => {
    const order = [
      at(7, 0),
      at(0, 0),
      at(7, 1),
      at(0, 2),
      at(7, 2),
      at(0, 4),
      at(7, 4),
      at(0, 6),
      at(7, 5),
      at(0, 8),
    ]
    let game = play(createGame(empty()), order)
    assert.equal(game.turn, BLACK)
    game = playMove(game, at(7, 3))
    assert.equal(gameResult(game), 'black')
    assert.equal(game.winLine.length, 6)
  })

  it('does not count a line broken by a blocked cell', () => {
    const cells = empty()
    cells[at(7, 2)] = BLOCKED
    const order = [
      at(7, 0),
      at(0, 0),
      at(7, 1),
      at(0, 2),
      at(7, 3),
      at(0, 4),
      at(7, 4),
      at(0, 6),
    ]
    let game = play(createGame(cells), order)
    game = playMove(game, at(7, 5))
    assert.equal(game.turn, WHITE)
    assert.equal(gameResult(game), null)
  })

  it('ends in a draw when the board fills without five', () => {
    // Pairs of columns, shifted one column every row, never make five.
    const cells = new Array(CELL_COUNT)
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        cells[at(r, c)] = Math.floor((c + 2 * r) / 2) % 2 ? 1 : 2
      }
    }
    assert.ok(longestRun(cells) < 5)
    const last = at(14, 14)
    const color = cells[last]
    cells[last] = EMPTY
    const game = { ...createGame(cells), turn: color }
    const next = playMove(game, last)
    assert.equal(next.turn, null)
    assert.equal(next.winner, null)
    assert.equal(gameResult(next), 'draw')
  })
})

describe('gomoku opening modes', () => {
  it('knows its three modes', () => {
    assert.deepEqual(GOMOKU_MODES, ['normal', 'opening', 'blocked'])
    assert.equal(isGomokuMode('opening'), true)
    assert.equal(isGomokuMode('fast'), false)
  })

  it('normal mode is an empty board and draws nothing', () => {
    const setup = createSetup('normal', () => {
      throw new Error('no draw')
    })
    assert.deepEqual(setup, empty())
  })

  it('opening mode places 2–3 pairs in the center with no three in a row', () => {
    const random = seededRandom(1)
    const counts = new Set()
    for (let run = 0; run < 500; run++) {
      const cells = createSetup('opening', drawFrom(random))
      const black = cells.filter(v => v === BLACK).length
      const white = cells.filter(v => v === WHITE).length
      assert.equal(black, white)
      counts.add(black)
      assert.equal(cells.includes(BLOCKED), false)
      assert.ok(longestRun(cells) < 3)
      cells.forEach((value, cell) => {
        if (value === EMPTY) return
        const row = Math.floor(cell / BOARD_SIZE)
        const col = cell % BOARD_SIZE
        assert.ok(row >= 3 && row <= 11 && col >= 3 && col <= 11)
      })
    }
    assert.deepEqual([...counts].sort(), [2, 3])
  })

  it('opening mode falls back to an empty board after 16 attempts', () => {
    // Black always takes the first open point and white the last, so black
    // gets (3,3), (3,4), (3,5): three in a row on every attempt.
    let calls = 0
    let takes = 0
    const cells = createSetup('opening', n => {
      calls++
      if (n === 2) return 1
      return takes++ % 2 === 0 ? 0 : n - 1
    })
    assert.deepEqual(cells, empty())
    assert.equal(calls, 16 * 7)
  })

  it('blocked mode blocks 6–10 points near the center, never tengen', () => {
    const random = seededRandom(2)
    const counts = new Set()
    for (let run = 0; run < 500; run++) {
      const cells = createSetup('blocked', drawFrom(random))
      const blocked = cells.flatMap((v, cell) => (v === BLOCKED ? [cell] : []))
      counts.add(blocked.length)
      assert.ok(blocked.length >= 6 && blocked.length <= 10)
      assert.equal(cells[CENTER], EMPTY)
      assert.equal(cells.includes(BLACK) || cells.includes(WHITE), false)
      for (const cell of blocked) {
        const row = Math.floor(cell / BOARD_SIZE)
        const col = cell % BOARD_SIZE
        assert.ok(row >= 2 && row <= 12 && col >= 2 && col <= 12)
      }
    }
    assert.equal(counts.size, 5)
  })

  it('is a pure function of the draws', () => {
    for (const mode of GOMOKU_MODES) {
      const one = createSetup(mode, drawFrom(seededRandom(7)))
      const two = createSetup(mode, drawFrom(seededRandom(7)))
      assert.deepEqual(one, two)
    }
  })
})

describe('gomoku practice AI', () => {
  it('opens on tengen and always plays a legal move', () => {
    assert.equal(chooseAiMove(createGame(empty())), CENTER)
    const random = seededRandom(3)
    for (const mode of GOMOKU_MODES) {
      let game = createGame(createSetup(mode, drawFrom(random)))
      while (game.turn) {
        const cell = chooseAiMove(game, random)
        const next = playMove(game, cell)
        assert.ok(next, `AI move ${cell} must be legal`)
        game = next
      }
      assert.ok(gameResult(game))
    }
    assert.equal(chooseAiMove({ ...createGame(empty()), turn: null }), null)
  })

  it('completes its own five', () => {
    // Black has four on row 7 with one end open; white to move elsewhere.
    let game = play(createGame(empty()), [
      at(7, 3),
      at(0, 0),
      at(7, 4),
      at(0, 2),
      at(7, 5),
      at(0, 4),
      at(7, 6),
      at(1, 7),
    ])
    assert.equal(game.turn, BLACK)
    const cell = chooseAiMove(game, () => 0)
    assert.ok(cell === at(7, 2) || cell === at(7, 7))
    game = playMove(game, cell)
    assert.equal(gameResult(game), 'black')
  })

  it('blocks an open four', () => {
    // Black has an open four on row 7; white (the AI) must block an end.
    const game = play(createGame(empty()), [
      at(7, 3),
      at(12, 12),
      at(7, 4),
      at(12, 10),
      at(7, 5),
      at(12, 8),
      at(7, 6),
    ])
    assert.equal(game.turn, WHITE)
    const cell = chooseAiMove(game, () => 0)
    assert.ok(cell === at(7, 2) || cell === at(7, 7))
  })

  it('blocks an open three', () => {
    const game = play(createGame(empty()), [
      at(7, 5),
      at(0, 0),
      at(7, 6),
      at(0, 14),
      at(7, 7),
    ])
    assert.equal(game.turn, WHITE)
    const cell = chooseAiMove(game, () => 0)
    assert.ok(cell === at(7, 4) || cell === at(7, 8), `played ${cell}`)
  })
})
