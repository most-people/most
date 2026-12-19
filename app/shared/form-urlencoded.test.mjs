import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { parseFormUrlencoded, parseMostLinkQuery } from './form-urlencoded.mjs'

// The oracle is the WHATWG parser behind URL#searchParams. Node's
// URLSearchParams(string) is not used: on v26 it decodes "é%FF" as "��".
// URL parsing drops a trailing space and URL#searchParams keeps a leading "?",
// so the pieces avoid raw spaces and the leading "?" is removed first.
function oracle(query) {
  const input = query.startsWith('?') ? query.slice(1) : query
  return [...new URL(`https://x/?${input}`).searchParams]
}

const PIECES = [
  '%',
  '%2',
  '%zz',
  '%FF',
  '%C3',
  '%A9',
  '%E2%82',
  '%ED%A0%80',
  '%F0%9F%98%80',
  '%F4%90',
  '%c0%af',
  '%EF%BB%BF',
  '%25',
  '%3D',
  '%26',
  '%20',
  '+',
  '&',
  '=',
  '?',
  'a',
  'é',
  '😀',
  '\ud800',
  '\udc00',
]

describe('application/x-www-form-urlencoded', () => {
  it('matches the WHATWG parser on random queries', () => {
    let seed = 20261210
    const random = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648
      return seed / 2147483648
    }
    for (let i = 0; i < 20000; i += 1) {
      let query = ''
      const length = Math.floor(random() * 10)
      for (let j = 0; j < length; j += 1) {
        query += PIECES[Math.floor(random() * PIECES.length)]
      }
      assert.deepEqual(parseFormUrlencoded(query), oracle(query), query)
    }
  })

  it('keeps a bad % and replaces invalid UTF-8', () => {
    assert.deepEqual(parseFormUrlencoded('filename=a%zzb%'), [
      ['filename', 'a%zzb%'],
    ])
    assert.deepEqual(parseFormUrlencoded('filename=%FFx%C3%A9'), [
      ['filename', '�xé'],
    ])
  })

  it('reads the filename of a most:// link query', () => {
    assert.deepEqual(parseMostLinkQuery('&'), {
      fileName: '',
      unsupportedParam: null,
    })
    assert.deepEqual(parseMostLinkQuery('filename=+x+&filename=y'), {
      fileName: 'x',
      unsupportedParam: null,
    })
    assert.deepEqual(parseMostLinkQuery('=x'), {
      fileName: '',
      unsupportedParam: '',
    })
    assert.deepEqual(parseMostLinkQuery('filename=x&foo'), {
      fileName: '',
      unsupportedParam: 'foo',
    })
  })
})
