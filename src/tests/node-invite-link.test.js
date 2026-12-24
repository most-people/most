import assert from 'node:assert/strict'
import test from 'node:test'
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'

async function importInviteLinkModule() {
  const result = await build({
    entryPoints: [
      fileURLToPath(new URL('../lib/nodeInviteLink.ts', import.meta.url)),
    ],
    bundle: true,
    format: 'esm',
    platform: 'node',
    write: false,
    logLevel: 'silent',
  })
  const source = result.outputFiles[0].text
  return import(
    `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`
  )
}

const { buildNodeInviteLink, nodeInviteBase, parseNodeInviteHash } =
  await importInviteLinkModule()

test('builds a link with the node and invite in the fragment', () => {
  const link = buildNodeInviteLink({
    base: 'https://node.example/',
    node: 'https://node.example',
    invite: 'example-invite',
  })
  assert.equal(
    link,
    'https://node.example/connect/#node=https%3A%2F%2Fnode.example&invite=example-invite'
  )
  // Nothing secret before the fragment: it is never sent to a server.
  assert.equal(new URL(link).search, '')
})

test('round-trips node, invite and a destination page', () => {
  const link = buildNodeInviteLink({
    base: 'https://app.most.box',
    node: 'https://node.example',
    invite: 'a&b=c #码',
    to: '/games/',
  })
  assert.deepEqual(parseNodeInviteHash(new URL(link).hash), {
    node: 'https://node.example',
    invite: 'a&b=c #码',
    to: '/games/',
  })
})

test('carries a channel link as the destination', () => {
  const link = buildNodeInviteLink({
    base: 'https://node.example',
    node: 'https://node.example',
    invite: 'code',
    to: '/chat/#9527',
  })
  assert.equal(
    link,
    'https://node.example/connect/#node=https%3A%2F%2Fnode.example&invite=code&to=%2Fchat%2F%239527'
  )
  assert.equal(parseNodeInviteHash(new URL(link).hash).to, '/chat/#9527')
})

test('leaves out an empty invite and the default destination', () => {
  const link = buildNodeInviteLink({
    base: 'http://192.168.1.5:1976',
    node: 'http://192.168.1.5:1976',
    invite: '',
    to: '/',
  })
  assert.equal(
    link,
    'http://192.168.1.5:1976/connect/#node=http%3A%2F%2F192.168.1.5%3A1976'
  )
  assert.deepEqual(parseNodeInviteHash(new URL(link).hash), {
    node: 'http://192.168.1.5:1976',
    invite: '',
    to: '/',
  })
})

test('ignores fragments that are not invite links', () => {
  assert.equal(parseNodeInviteHash(''), null)
  assert.equal(parseNodeInviteHash('#'), null)
  assert.equal(parseNodeInviteHash('#node-deployments'), null)
  assert.equal(parseNodeInviteHash('#invite=abc'), null)
  assert.equal(parseNodeInviteHash('#node=%20%20'), null)
})

test('only follows same-site destinations', () => {
  for (const to of [
    'https://evil.example/',
    '//evil.example/',
    '/\\evil.example',
    'javascript:alert(1)',
    'games/',
  ]) {
    const hash = `#node=node.example&to=${encodeURIComponent(to)}`
    assert.equal(parseNodeInviteHash(hash).to, '/', to)
  }
  assert.equal(
    parseNodeInviteHash('#node=node.example&to=%2Fchat%2F%3Fa%3D1').to,
    '/chat/?a=1'
  )
})

test('links to this site unless it is only reachable on this computer', () => {
  assert.equal(
    nodeInviteBase('https://app.most.box', 'https://node.example'),
    'https://app.most.box'
  )
  assert.equal(
    nodeInviteBase('http://192.168.1.5:1976', 'http://192.168.1.5:1976'),
    'http://192.168.1.5:1976'
  )
  for (const origin of [
    'http://localhost:2020',
    'http://127.0.0.1:1976',
    'http://[::1]:1976',
    'file://',
    'null',
  ]) {
    assert.equal(
      nodeInviteBase(origin, 'https://node.example/'),
      'https://node.example',
      origin
    )
  }
})
