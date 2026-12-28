import assert from 'node:assert/strict'
import test from 'node:test'
import { inspectReceiveLink } from './receiveFlow'
import {
  buildWebShareLink,
  extractReceiveLink,
  parseIncomingWebShareLink,
} from './shareLink'

const CID = 'bafkreigh2akiscaildcq5c2xshgoh4w7yvf4iwbubv5i5p7h6syw6yxz3m'

test('web share links keep the CID and file name', () => {
  for (const name of ['report.pdf', '婚礼 (精修) #1.zip', "it's 100%!.txt"]) {
    const link = buildWebShareLink(
      `most://${CID}?filename=${encodeURIComponent(name)}`
    )
    assert.ok(link.startsWith(`https://most.box/cid/${CID}?filename=`))
    assert.doesNotMatch(link, /[\s!'()*]/)
    const intent = inspectReceiveLink(link, 'direct')
    assert.equal(intent.cid, CID)
    assert.equal(intent.fileName, name)
  }
  assert.equal(
    buildWebShareLink(`most://${CID}`),
    `https://most.box/cid/${CID}`
  )
})

test('finds the link in a whole forwarded message', () => {
  const link = `https://most.box/cid/${CID}?filename=a.zip`
  assert.equal(extractReceiveLink(`发给你：a.zip\n打开：${link}`), link)
  assert.equal(extractReceiveLink(`${link}\n谢谢`), link)
  assert.equal(extractReceiveLink(`看这个${link}。`), link)
  assert.equal(
    extractReceiveLink(`文件 most://${CID}?filename=a.zip`),
    `most://${CID}?filename=a.zip`
  )
  assert.equal(extractReceiveLink(` ${CID} `), CID)
  assert.equal(
    extractReceiveLink(`most://${CID}?filename=a b.txt`),
    `most://${CID}?filename=a b.txt`
  )
})

test('ignores the parameters chat apps add to a web link', () => {
  const link = `https://most.box/cid/${CID}?filename=a.zip`
  const forwarded = `${link}&from=singlemessage&isappinstalled=0#wechat`
  assert.equal(extractReceiveLink(forwarded), link)
  assert.equal(extractReceiveLink(`看这个 ${forwarded}`), link)
  assert.equal(parseIncomingWebShareLink(forwarded)?.fileName, 'a.zip')
  assert.equal(
    extractReceiveLink(`https://most.box/cid/${CID}?from=timeline`),
    `https://most.box/cid/${CID}`
  )
})

test('only a message that is just a web share link counts as a file', () => {
  const link = `https://most.box/cid/${CID}?filename=a.zip`
  assert.deepEqual(parseIncomingWebShareLink(link), {
    cid: CID,
    fileName: 'a.zip',
    link: `most://${CID}?filename=a.zip`,
  })
  assert.equal(parseIncomingWebShareLink(`看 ${link}`), null)
  assert.equal(parseIncomingWebShareLink('https://most.box/chat/x'), null)
  assert.equal(
    parseIncomingWebShareLink(`https://example.com/cid/${CID}`),
    null
  )
})
