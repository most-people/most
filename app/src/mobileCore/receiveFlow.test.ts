import assert from 'node:assert/strict'
import test from 'node:test'
import { inspectReceiveLink } from './receiveFlow'

const CID = 'bafkreigh2akiscaildcq5c2xshgoh4w7yvf4iwbubv5i5p7h6syw6yxz3m'

test('receive inspection creates an intent only after parsing', () => {
  const intent = inspectReceiveLink(`  most://${CID}?filename=report.pdf  `)
  assert.equal(intent.cid, CID)
  assert.equal(intent.fileName, 'report.pdf')
  assert.equal(intent.link, `most://${CID}?filename=report.pdf`)
})

test('store build receives executables under an inert .1 name', () => {
  assert.deepEqual(
    inspectReceiveLink(`most://${CID}?filename=setup.apk`, 'store'),
    {
      cid: CID,
      fileName: 'setup.apk.1',
      link: `most://${CID}?filename=setup.apk.1`,
    }
  )
})

test('direct build receives executables unchanged', () => {
  const intent = inspectReceiveLink(
    `most://${CID}?filename=setup.apk`,
    'direct'
  )
  assert.equal(intent.fileName, 'setup.apk')
  assert.equal(intent.link, `most://${CID}?filename=setup.apk`)
})
