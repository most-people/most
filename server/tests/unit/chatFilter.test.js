// Local word filter for chat between strangers (server/src/core/chatFilter.js).
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { MASK_CHAR, maskObjectionable } from '../../src/core/chatFilter.js'

const stars = n => MASK_CHAR.repeat(n)

describe('maskObjectionable', () => {
  it('leaves ordinary text alone', () => {
    for (const text of [
      'good game, well played',
      'nice move! 下得不错',
      'class assistant grape Scunthorpe cocktail Dickens',
      '我妈妈的手机在充电',
      '你妈妈在家吗',
      '',
    ]) {
      assert.deepEqual(maskObjectionable(text), { text, masked: false })
    }
  })

  it('masks English words and their longer forms, keeping the length', () => {
    assert.deepEqual(maskObjectionable('fuck you'), {
      text: `${stars(4)} you`,
      masked: true,
    })
    assert.equal(
      maskObjectionable('FUCKING bitches').text,
      `${stars(7)} ${stars(7)}`
    )
    assert.equal(maskObjectionable('you dick').text, `you ${stars(4)}`)
  })

  it('masks full-width and spelled-out letters', () => {
    assert.equal(maskObjectionable('ｆｕｃｋ').text, stars(4))
    assert.equal(
      maskObjectionable('f u c k off').text,
      `${stars(1)} ${stars(1)} ${stars(1)} ${stars(1)} off`
    )
    assert.equal(
      maskObjectionable('s.h.i.t').text,
      `${stars(1)}.${stars(1)}.${stars(1)}.${stars(1)}`
    )
  })

  it('masks Chinese terms, also with separators in between', () => {
    assert.equal(maskObjectionable('你个傻逼').text, `你个${stars(2)}`)
    assert.equal(maskObjectionable('傻 逼').text, `${stars(1)} ${stars(1)}`)
    assert.equal(maskObjectionable('他媽的').text, stars(3))
    assert.equal(maskObjectionable('幹你娘').text, stars(3))
    assert.equal(maskObjectionable('加我微信聊').text, `${stars(4)}聊`)
    assert.equal(maskObjectionable('傻B').text, stars(2))
  })

  it('handles emoji and mixed scripts without shifting positions', () => {
    assert.equal(maskObjectionable('😀fuck😀').text, `😀${stars(4)}😀`)
    assert.equal(maskObjectionable('傻逼fuck').text, stars(6))
  })

  it('accepts non-string input', () => {
    assert.deepEqual(maskObjectionable(undefined), { text: '', masked: false })
  })
})
