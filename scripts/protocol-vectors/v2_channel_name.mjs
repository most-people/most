// Channel names in any script (v2/channel-keys.md §4). IDs come from the URL
// parser built into Node.js, not from tr46, which the clients use.
//
// node scripts/protocol-vectors/v2_channel_name.mjs docs/protocol/vectors/v2/channel-name.json
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { domainToASCII, domainToUnicode } from 'node:url'

const NAMES = [
  'General',
  'a',
  'room-1',
  '摄影',
  '攝影',
  '摄影爱好者',
  '我的Chat群',
  'ＡＢＣ',
  '北京市朝阳区摄影爱好者周末交流群',
  '日本語チャンネル',
  'ﾁｬﾝﾈﾙ',
  '한국어',
  'Café',
  'Cafe\u0301',
  'Straße',
  'STRAẞE',
  'İstanbul',
  'Tiếng-Việt',
  'Привет-мир',
  'ΟΔΟΣ',
  'ภาษาไทย',
  'हिन्दी',
  'العربية',
  'עברית',
  '𠮷野家',
  '🎮',
  'क्\u200dष',
  'xn--p3t50i',
  'z'.repeat(63),
]

const INVALID_NAMES = [
  '',
  'chatjoin_support',
  '-room',
  'room-',
  'ab--cd',
  'has space',
  'has.dot',
  '摄影 爱好者',
  '摄_影',
  '-摄影',
  '摄影-',
  '摄影.爱好者',
  '摄影。爱好者',
  '\u0301摄影',
  'a\u200cb',
  'שלוםabc',
  'xn--',
  'xn--abc-',
  'xn--99999999',
  'z'.repeat(64),
  '摄影爱好者'.repeat(8),
]

const publicKey = id =>
  createHash('sha256')
    .update('most/v2/channel/public\0')
    .update(id)
    .digest('hex')

const vectors = {
  description:
    'Public channel names (v2/channel-keys.md §4): id is what a client joins with, name is what it shows for that id, key is H("channel/public", id). Clients reject invalidNames. IDs were computed with the URL parser of Node.js.',
  names: NAMES.map(input => {
    const id = domainToASCII(input)
    return { input, id, name: domainToUnicode(id), key: publicKey(id) }
  }),
  invalidNames: INVALID_NAMES,
}
for (const { input, id } of vectors.names) {
  if (!id || id.length > 63) throw new Error(`No valid ID for ${input}`)
}
fs.writeFileSync(process.argv[2], `${JSON.stringify(vectors, null, 2)}\n`)
