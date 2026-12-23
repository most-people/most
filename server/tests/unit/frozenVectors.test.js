import { describe, it } from 'node:test'
import assert from 'node:assert'
import { frozenChanges } from '../../../scripts/check-frozen-vectors.mjs'

describe('frozen protocol vectors', () => {
  it('accepts unchanged vectors and additions', () => {
    const base = { topic: 'ab', cases: [{ input: 'x', ok: true }] }
    assert.deepStrictEqual(frozenChanges(base, structuredClone(base)), [])
    assert.deepStrictEqual(
      frozenChanges(base, {
        topic: 'ab',
        extra: 1,
        cases: [{ input: 'x', ok: true, note: 'n' }, { input: 'y' }],
      }),
      []
    )
  })

  it('ignores description text', () => {
    assert.deepStrictEqual(
      frozenChanges({ description: 'old', a: 1 }, { description: 'new', a: 1 }),
      []
    )
  })

  it('reports changed, removed and retyped values', () => {
    assert.deepStrictEqual(frozenChanges({ a: 1 }, { a: 2 }), ['$.a: 1 -> 2'])
    assert.deepStrictEqual(frozenChanges({ a: 1, b: 2 }, { a: 1 }), [
      '$.b: removed',
    ])
    assert.deepStrictEqual(frozenChanges({ a: [1] }, { a: { 0: 1 } }), [
      '$.a: was an array',
    ])
    assert.deepStrictEqual(frozenChanges({ a: { b: 1 } }, { a: [1] }), [
      '$.a: was an object',
    ])
    assert.deepStrictEqual(frozenChanges({ a: 'x' }, { a: null }), [
      '$.a: "x" -> null',
    ])
  })

  it('allows arrays only to grow at the end', () => {
    assert.deepStrictEqual(frozenChanges([1, 2], [1]), [
      '$: had 2 items, now 1',
    ])
    assert.deepStrictEqual(frozenChanges([1, 2], [2, 1, 3]), [
      '$[0]: 1 -> 2',
      '$[1]: 2 -> 1',
    ])
    assert.deepStrictEqual(frozenChanges([1, 2], [1, 2, 3]), [])
  })

  it('checks nested description keys only as prose', () => {
    assert.deepStrictEqual(
      frozenChanges(
        { cases: [{ description: 'a', key: '01' }] },
        { cases: [{ description: 'b', key: '02' }] }
      ),
      ['$.cases[0].key: "01" -> "02"']
    )
  })
})
