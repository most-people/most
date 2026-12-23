// Local word filter for chat between strangers (random-match Gomoku,
// docs/protocol/v2/gomoku.md §6). Not part of any protocol: each side masks
// what it sends and what it shows. Shared by the daemon, the mobile core and
// the pages, so this file has no imports.
//
// The lists are deliberately short and conservative: they catch the common
// sexual, hateful and abusive words and the usual "add me on WeChat" bait,
// and try not to hit ordinary words. They will miss things; the report and
// block actions are the fallback.

export const MASK_CHAR = '＊'

// Latin words, matched against whole words after normalisation (full-width
// to half-width, lower case). `prefix` words also match longer words that
// start with them (fucking, bitches); `exact` words match only themselves.
const EN_PREFIX = [
  'fuck',
  'fuk',
  'motherfuck',
  'shit',
  'bitch',
  'cunt',
  'whore',
  'slut',
  'nigger',
  'nigga',
  'faggot',
  'retard',
  'asshole',
  'bastard',
  'porn',
  'onlyfans',
  'wank',
  'jerkoff',
  'blowjob',
  'handjob',
  'dickhead',
  'cocksucker',
]

const EN_EXACT = [
  'dick',
  'dicks',
  'cock',
  'cocks',
  'pussy',
  'pussies',
  'fag',
  'fags',
  'rape',
  'raped',
  'rapist',
  'nude',
  'nudes',
  'kys',
  'cnm',
  'tmd',
  'nmsl',
  'vx',
]

// Chinese (simplified and traditional), matched as substrings after
// separators (spaces, punctuation, symbols) are removed, so "傻 逼" and
// "傻.逼" are caught too. Avoid short fragments that occur in ordinary
// sentences (妈的 is in 妈妈的, 你妈 in 你妈妈).
const ZH = [
  // abuse
  '傻逼',
  '傻比',
  '傻b',
  '煞笔',
  '沙比',
  '傻屄',
  '屄',
  '肏',
  '操你',
  '草你',
  '艹你',
  '日你',
  '草泥马',
  '他妈的',
  '你妈的',
  '去你妈',
  '你妈逼',
  '婊子',
  '贱人',
  '贱货',
  '智障',
  '脑残',
  '去死',
  '幹你娘',
  '操你媽',
  '他媽的',
  '你媽的',
  '去你媽',
  '賤人',
  '賤貨',
  '腦殘',
  // sexual
  '鸡巴',
  '雞巴',
  '阴茎',
  '陰莖',
  '阴道',
  '陰道',
  '做爱',
  '做愛',
  '约炮',
  '約炮',
  '援交',
  '裸聊',
  '裸照',
  '色情',
  '黄片',
  '黃片',
  '卖淫',
  '賣淫',
  '嫖娼',
  '强奸',
  '強姦',
  '轮奸',
  '輪姦',
  // illegal goods and services
  '毒品',
  '冰毒',
  '赌博',
  '賭博',
  '博彩',
  // contact bait
  '加微信',
  '加我微信',
  '加vx',
  '加qq',
  '加我qq',
]

// Whitespace, punctuation, symbols and zero-width characters (U+200B–U+200D,
// U+FEFF), written as escapes so no invisible character sits in the source.
const SEPARATOR = new RegExp('^[\\s\\p{P}\\p{S}\\u200b-\\u200d\\ufeff]$', 'u')
const WORD_CHAR = /^[a-z0-9]$/

function normalizeChar(ch) {
  const code = ch.codePointAt(0)
  let out = ch
  if (code >= 0xff01 && code <= 0xff5e) {
    out = String.fromCodePoint(code - 0xfee0)
  } else if (code === 0x3000) {
    out = ' '
  }
  const lower = out.toLowerCase()
  return [...lower].length === 1 ? lower : out
}

function matchesWord(word) {
  return (
    EN_EXACT.includes(word) || EN_PREFIX.some(term => word.startsWith(term))
  )
}

// The first index of `term` (an array of characters) in `chars` from `from`.
function indexOfChars(chars, term, from) {
  outer: for (let i = from; i + term.length <= chars.length; i += 1) {
    for (let j = 0; j < term.length; j += 1) {
      if (chars[i + j] !== term[j]) continue outer
    }
    return i
  }
  return -1
}

const ZH_TERMS = ZH.map(term => [...term])

/**
 * Masks objectionable words with ＊, one per character, so the length stays
 * the same. Returns the masked text and whether anything was masked.
 */
export function maskObjectionable(input) {
  const original = [...String(input ?? '')]
  const norm = original.map(normalizeChar)
  const mask = new Array(original.length).fill(false)

  // Chinese terms: substring search with separators removed.
  const kept = []
  const compact = []
  norm.forEach((ch, i) => {
    if (!SEPARATOR.test(ch)) {
      kept.push(i)
      compact.push(ch)
    }
  })
  for (const term of ZH_TERMS) {
    let at = indexOfChars(compact, term, 0)
    while (at >= 0) {
      for (let k = at; k < at + term.length; k += 1) mask[kept[k]] = true
      at = indexOfChars(compact, term, at + 1)
    }
  }

  // Latin words: runs of [a-z0-9].
  const words = []
  let start = -1
  for (let i = 0; i <= norm.length; i += 1) {
    const isWord = i < norm.length && WORD_CHAR.test(norm[i])
    if (isWord && start < 0) start = i
    if (!isWord && start >= 0) {
      words.push({ start, end: i, text: norm.slice(start, i).join('') })
      start = -1
    }
  }
  for (const word of words) {
    if (matchesWord(word.text)) {
      for (let k = word.start; k < word.end; k += 1) mask[k] = true
    }
  }

  // Spelled out letter by letter: "f u c k", "f.u.c.k".
  let run = []
  const flushRun = () => {
    if (run.length >= 2) {
      const letters = run.map(word => word.text).join('')
      for (let s = 0; s < letters.length; s += 1) {
        for (let e = letters.length; e > s + 1; e -= 1) {
          const piece = letters.slice(s, e)
          const hit =
            EN_PREFIX.some(term => piece === term) || EN_EXACT.includes(piece)
          if (hit) {
            for (let k = s; k < e; k += 1) mask[run[k].start] = true
          }
        }
      }
    }
    run = []
  }
  for (let w = 0; w < words.length; w += 1) {
    const word = words[w]
    const previous = run[run.length - 1]
    const onlySeparatorsBetween =
      previous &&
      norm.slice(previous.end, word.start).every(ch => SEPARATOR.test(ch))
    if (word.text.length === 1 && (!previous || onlySeparatorsBetween)) {
      run.push(word)
    } else {
      flushRun()
      if (word.text.length === 1) run.push(word)
    }
  }
  flushRun()

  let masked = false
  const text = original
    .map((ch, i) => {
      if (!mask[i]) return ch
      masked = true
      return MASK_CHAR
    })
    .join('')
  return { text, masked }
}
