import assert from 'node:assert'
import test from 'node:test'
import {
  applyAutolinkingExclude,
  resolveAutolinkingExclude,
} from './autolinking-exclude.mjs'

const inkboxProfile = {
  features: { chat: false, voice: false, backgroundSeeding: false },
}
const mostProfile = {
  features: { chat: true, voice: true, backgroundSeeding: true },
}

test('inkbox excludes notification, voice and background modules', () => {
  assert.deepEqual(resolveAutolinkingExclude(inkboxProfile), [
    'expo-notifications',
    'expo-audio',
    'react-native-webrtc',
    'most-voice-call',
    'most-background',
  ])
})

test('features that are not declared keep their modules', () => {
  assert.deepEqual(resolveAutolinkingExclude({ features: { chat: false } }), [
    'expo-notifications',
  ])
})

test('profiles that keep chat or background seeding link the module', () => {
  assert.deepEqual(resolveAutolinkingExclude(mostProfile), [])
  assert.deepEqual(
    resolveAutolinkingExclude({
      features: { chat: true, backgroundSeeding: false },
    }),
    ['most-background']
  )
  assert.deepEqual(
    resolveAutolinkingExclude({
      features: { chat: false, backgroundSeeding: true },
    }),
    []
  )
})

test('rejects a missing profile instead of silently linking everything', () => {
  assert.throws(() => resolveAutolinkingExclude(null), /Product profile/)
  assert.throws(
    () => resolveAutolinkingExclude({ name: 'x' }),
    /Product profile/
  )
})

test('patches package.json and keeps the remaining keys', () => {
  const source = `${JSON.stringify(
    { name: 'app', version: '0.0.0', dependencies: { expo: '1.0.0' } },
    null,
    2
  )}\n`
  const patched = JSON.parse(
    applyAutolinkingExclude(source, ['expo-notifications'])
  )
  assert.deepEqual(patched.expo.autolinking.exclude, ['expo-notifications'])
  assert.equal(patched.name, 'app')
  assert.equal(patched.dependencies.expo, '1.0.0')
})

test('removes the autolinking entry when nothing is excluded', () => {
  const patched = JSON.parse(
    applyAutolinkingExclude(
      `${JSON.stringify({ name: 'app', expo: { autolinking: { exclude: ['expo-notifications'] } } }, null, 2)}\n`,
      []
    )
  )
  assert.equal(patched.expo, undefined)
  assert.equal(patched.name, 'app')
})

test('round-trips to the original text for a plain package.json', () => {
  const source = `${JSON.stringify({ name: 'app', version: '0.0.0' }, null, 2)}\n`
  assert.equal(applyAutolinkingExclude(source, []), source)
})
