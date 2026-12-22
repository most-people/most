// Random-match Gomoku vectors, most-gomoku/1 (docs/protocol/v2/gomoku.md).
// Standalone: uses node:crypto only and does not import the implementation;
// the opening generator below is written again from the spec (§5).
//   node scripts/protocol-vectors/v2_gomoku.mjs docs/protocol/vectors/v2/gomoku.json
import { createHash } from 'node:crypto'
import fs from 'node:fs'

const out = process.argv[2]
if (!out) {
  console.error('usage: v2_gomoku.mjs <output.json>')
  process.exit(1)
}

const label = purpose =>
  Buffer.concat([Buffer.from(`most/v2/${purpose}`, 'ascii'), Buffer.from([0])])
const H = (purpose, ...parts) => {
  const hash = createHash('sha256').update(label(purpose))
  for (const part of parts) hash.update(part)
  return hash.digest()
}

// Key order type, version, nonce, salt, mode, seq, cell, text (§4); by hand.
const frame = fields => {
  const ordered = { type: fields.type, version: 1 }
  for (const key of ['nonce', 'salt', 'mode', 'seq', 'cell', 'text']) {
    if (fields[key] !== undefined) ordered[key] = fields[key]
  }
  return JSON.stringify(ordered)
}

// §5.1 and §5.2.
const seedOf = (mode, initiatorNonce, responderNonce) =>
  H(
    'gomoku/setup',
    Buffer.from(mode, 'utf8'),
    Buffer.from([0]),
    Buffer.from(initiatorNonce, 'hex'),
    Buffer.from(responderNonce, 'hex')
  )

function drawFrom(seed) {
  let block = 0
  const words = []
  return n => {
    const limit = 2 ** 32 - (2 ** 32 % n)
    for (;;) {
      if (!words.length) {
        const counter = Buffer.alloc(4)
        counter.writeUInt32BE(block++)
        const digest = H('gomoku/draw', seed, counter)
        for (let i = 0; i < 32; i += 4) words.push(digest.readUInt32BE(i))
      }
      const word = words.shift()
      if (word < limit) return word % n
    }
  }
}

const N = 15
const EMPTY = 0
const BLACK = 1
const WHITE = 2
const BLOCKED = 3

const square = (low, high) => {
  const cells = []
  for (let cell = 0; cell < N * N; cell++) {
    const r = Math.floor(cell / N)
    const c = cell % N
    if (r >= low && r <= high && c >= low && c <= high) cells.push(cell)
  }
  return cells
}

function anyThree(cells) {
  for (let cell = 0; cell < N * N; cell++) {
    const color = cells[cell]
    if (color !== BLACK && color !== WHITE) continue
    const r = Math.floor(cell / N)
    const c = cell % N
    for (const [dr, dc] of [
      [0, 1],
      [1, 0],
      [1, 1],
      [1, -1],
    ]) {
      // Count forward only from the first stone of each run.
      const pr = r - dr
      const pc = c - dc
      if (
        pr >= 0 &&
        pr < N &&
        pc >= 0 &&
        pc < N &&
        cells[pr * N + pc] === color
      )
        continue
      let run = 1
      let rr = r + dr
      let cc = c + dc
      while (
        rr >= 0 &&
        rr < N &&
        cc >= 0 &&
        cc < N &&
        cells[rr * N + cc] === color
      ) {
        run++
        rr += dr
        cc += dc
      }
      if (run >= 3) return true
    }
  }
  return false
}

function setup(mode, seed) {
  const draw = drawFrom(seed)
  const take = list => list.splice(draw(list.length), 1)[0]
  if (mode === 'opening') {
    for (let attempt = 0; attempt < 16; attempt++) {
      const cells = new Array(N * N).fill(EMPTY)
      const open = square(3, 11)
      const pairs = 2 + draw(2)
      for (let i = 0; i < pairs; i++) {
        cells[take(open)] = BLACK
        cells[take(open)] = WHITE
      }
      if (!anyThree(cells)) return { cells, attempts: attempt + 1 }
    }
    return { cells: new Array(N * N).fill(EMPTY), attempts: 16 }
  }
  const cells = new Array(N * N).fill(EMPTY)
  if (mode === 'blocked') {
    const open = square(2, 12).filter(cell => cell !== 112)
    const count = 6 + draw(5)
    for (let i = 0; i < count; i++) cells[take(open)] = BLOCKED
  }
  return { cells, attempts: 1 }
}

const NONCE = '00112233445566778899aabbccddeeff'
const SALT = 'ffeeddccbbaa99887766554433221100'
const bytes = text => Buffer.byteLength(text, 'utf8')
const longest = '😀'.repeat(1000)
const controls = '\u0001'.repeat(1000)

const setupCase = (mode, initiatorNonce, responderNonce) => {
  const seed = seedOf(mode, initiatorNonce, responderNonce)
  const first = drawFrom(seed)
  const result = setup(mode, seed)
  const stones = {}
  result.cells.forEach((value, cell) => {
    if (value !== EMPTY) stones[cell] = value
  })
  return {
    mode,
    initiatorNonce,
    responderNonce,
    seed: seed.toString('hex'),
    firstDraws: [first(2), first(81), first(80), first(5)],
    initiatorColor: seed[0] % 2 === 0 ? 'black' : 'white',
    stones,
    attempts: result.attempts,
  }
}

const vectors = {
  description:
    'Random-match Gomoku most-gomoku/1 (v2/gomoku.md), computed with a standalone node:crypto script (scripts/protocol-vectors/v2_gomoku.mjs) that does not import the implementation. Frames are the protomux string payloads. Boards are 15 x 15, cell = row * 15 + column; stones lists every non-empty cell (1 black, 2 white, 3 blocked).',
  lobbyTopics: {
    normal: H('gomoku/lobby', Buffer.from('normal')).toString('hex'),
    opening: H('gomoku/lobby', Buffer.from('opening')).toString('hex'),
    blocked: H('gomoku/lobby', Buffer.from('blocked')).toString('hex'),
  },
  frames: {
    propose: frame({ type: 'propose', nonce: NONCE, mode: 'blocked' }),
    accept: frame({ type: 'accept', nonce: NONCE, salt: SALT }),
    decline: frame({ type: 'decline', nonce: NONCE }),
    move: frame({ type: 'move', seq: 3, cell: 112 }),
    msg: frame({ type: 'msg', seq: 1, text: '你好 👋 "hi"' }),
    bye: frame({ type: 'bye' }),
  },
  setup: [
    setupCase('normal', NONCE, SALT),
    setupCase('opening', NONCE, SALT),
    setupCase('opening', SALT, NONCE),
    setupCase('opening', '0'.repeat(32), 'f'.repeat(32)),
    setupCase('blocked', NONCE, SALT),
    setupCase('blocked', '0'.repeat(32), '0'.repeat(32)),
  ],
  limits: { maxFrameBytes: 4096, maxTextCodePoints: 1000 },
  text: [
    {
      note: 'leading and trailing white space is trimmed',
      input: '  hi\n',
      output: 'hi',
    },
    { note: 'only white space is not a message', input: ' \t\n', output: null },
    {
      note: '1000 code points of 4 UTF-8 bytes each still fit in one frame',
      repeat: '😀',
      count: 1000,
      output: 'same',
      frameBytes: bytes(frame({ type: 'msg', seq: 1, text: longest })),
    },
    {
      note: 'more than 1000 code points is refused',
      repeat: '😀',
      count: 1001,
      output: null,
    },
    {
      note: 'within 1000 code points but the encoded frame is over 4096 bytes (each control character becomes \\u0001): the sender refuses it',
      repeat: '\u0001',
      count: 1000,
      output: 'same',
      frameBytes: bytes(frame({ type: 'msg', seq: 1, text: controls })),
      sendable: false,
    },
  ],
}

fs.writeFileSync(out, `${JSON.stringify(vectors, null, 2)}\n`)
console.log(`wrote ${out}`)
