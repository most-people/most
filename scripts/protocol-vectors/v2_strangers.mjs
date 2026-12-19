// Stranger chat vectors, most-strangers/1 (docs/protocol/v2/strangers.md).
// Standalone: uses node:crypto only and does not import the implementation.
//   node scripts/protocol-vectors/v2_strangers.mjs docs/protocol/vectors/v2/strangers.json
import { createHash } from 'node:crypto'
import fs from 'node:fs'

const out = process.argv[2]
if (!out) {
  console.error('usage: v2_strangers.mjs <output.json>')
  process.exit(1)
}

const label = purpose =>
  Buffer.concat([Buffer.from(`most/v2/${purpose}`, 'ascii'), Buffer.from([0])])
const H = (purpose, ...parts) => {
  const hash = createHash('sha256').update(label(purpose))
  for (const part of parts) hash.update(part)
  return hash.digest('hex')
}

// Key order type, version, nonce, seq, text (§4); written by hand on purpose.
const frame = fields => {
  const ordered = { type: fields.type, version: 1 }
  for (const key of ['nonce', 'seq', 'text']) {
    if (fields[key] !== undefined) ordered[key] = fields[key]
  }
  return JSON.stringify(ordered)
}

const NONCE = '00112233445566778899aabbccddeeff'
const bytes = text => Buffer.byteLength(text, 'utf8')
const longest = '😀'.repeat(1000)
const controls = '\u0001'.repeat(1000)

const vectors = {
  description:
    'Stranger chat most-strangers/1 (v2/strangers.md), computed with a standalone node:crypto script (scripts/protocol-vectors/v2_strangers.mjs) that does not import the implementation. Frames are the protomux string payloads.',
  lobbyTopic: H('strangers/lobby'),
  frames: {
    propose: frame({ type: 'propose', nonce: NONCE }),
    accept: frame({ type: 'accept', nonce: NONCE }),
    decline: frame({ type: 'decline', nonce: NONCE }),
    msg: frame({ type: 'msg', seq: 1, text: '你好 👋 "hi"' }),
    bye: frame({ type: 'bye' }),
  },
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
