// v2/account-address.json: the desktop derives the vector address from each
// chat seed (signatures.md §7.2).
import { it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { chatAccountFromSeed } from '../../src/utils/chatIdentity.js'

const { cases } = JSON.parse(
  fs.readFileSync(
    new URL(
      '../../../docs/protocol/vectors/v2/account-address.json',
      import.meta.url
    ),
    'utf8'
  )
)

it('derives the vector account address from each chat seed', () => {
  assert.ok(cases.length > 0)
  for (const vector of cases) {
    assert.equal(chatAccountFromSeed(vector.chatSeed).address, vector.address)
  }
})
