import assert from 'node:assert/strict'
import test from 'node:test'
import { parseMostLink } from '../../server/src/core/mostLink.js'
import { extractReceiveLink } from '../../server/src/core/shareText.js'

const CID = 'bafkreigh2akiscaildcqabsyg3dfr6chu3fgpregiymsck7e7aqa4s52zy'
const LINK = `https://most.box/cid/${CID}`

test('a whole forwarded message opens the file it is about', () => {
  // A single-line field drops the line breaks of the pasted message.
  for (const text of [
    `发给你一个文件：报告#1?.pdf\n打开链接接收：\n${LINK}?filename=a.pdf`,
    `发给你一个文件：报告#1?.pdf打开链接接收：${LINK}?filename=a.pdf`,
    `看看 ${LINK}?filename=a.pdf 快来`,
    `${LINK}?filename=a.pdf&from=singlemessage&isappinstalled=0`,
    `文件 most://${CID}?filename=a.pdf`,
  ]) {
    assert.deepEqual(parseMostLink(extractReceiveLink(text)), {
      cid: CID,
      fileName: 'a.pdf',
    })
  }
})
