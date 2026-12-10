import { it } from 'node:test'
import assert from 'node:assert/strict'
import merkleTreeModule from 'hypercore/lib/merkle-tree.js'
import { merklePathLength } from '../../src/core/coreProofBackup.js'

const { MerkleTree } = merkleTreeModule

it('merklePathLength matches Hypercore maxMissingNodes for every block', () => {
  for (let length = 1; length <= 130; length++) {
    for (let index = 0; index < length; index++) {
      assert.equal(
        merklePathLength(index, length),
        MerkleTree.maxMissingNodes(2 * index, length),
        `index ${index}, length ${length}`
      )
    }
  }
})
