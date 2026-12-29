import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import path from 'node:path'
import b4a from 'b4a'
import nacl from 'tweetnacl'

import { ACCOUNT_HELLO_TYPE, AccountSyncLog } from '../core/accountSyncLog.js'
import { readMetadataFile, writeMetadataFile } from './metadataFile.js'
import { CHANNEL_JOIN_REFRESH_DELAYS } from '../config.js'

export { ACCOUNT_HELLO_TYPE }

export function getAccountSyncMetadataPath(dataPath) {
  return path.join(dataPath, 'account-sync.json')
}

/**
 * Desktop binding of the shared account log (server/src/core/accountSyncLog.js):
 * state lives in `account-sync.json` (mode 0600, it holds sync keys) and
 * merged changes are emitted as `change` events.
 */
export class AccountSync extends EventEmitter {
  #log

  constructor({ store, dataPath, swarm, chatSwarm, now = Date.now }) {
    super()
    const filePath = getAccountSyncMetadataPath(dataPath)
    this.#log = new AccountSyncLog({
      store,
      swarm,
      chatSwarm,
      b4a,
      secretbox: nacl.secretbox,
      now,
      refreshDelays: CHANNEL_JOIN_REFRESH_DELAYS,
      load: () =>
        readMetadataFile(filePath, {
          label: 'account sync',
          fallback: () => null,
        }),
      save: state => {
        writeMetadataFile(filePath, JSON.stringify(state))
        try {
          fs.chmodSync(filePath, 0o600)
        } catch {}
      },
      onChange: event => this.emit('change', event),
    })
  }

  start() {
    return this.#log.start()
  }

  async stop() {
    await this.#log.stop()
    this.removeAllListeners()
  }

  has(address) {
    return this.#log.has(address)
  }

  hasAccounts() {
    return this.#log.hasAccounts()
  }

  addresses() {
    return this.#log.addresses()
  }

  deviceIdFor(address) {
    return this.#log.deviceIdFor(address)
  }

  getPublished(address) {
    return this.#log.getPublished(address)
  }

  setPublished(address, published) {
    this.#log.setPublished(address, published)
  }

  keepsAllFiles(address) {
    return this.#log.keepsAllFiles(address)
  }

  setKeepAllFiles(address, enabled) {
    this.#log.setKeepAllFiles(address, enabled)
  }

  register(address, syncKey) {
    return this.#log.register(address, syncKey)
  }

  unregister(address) {
    return this.#log.unregister(address)
  }

  status(address) {
    return this.#log.status(address)
  }

  list(address, options) {
    return this.#log.list(address, options)
  }

  current(address, kind, id) {
    return this.#log.current(address, kind, id)
  }

  append(address, entry) {
    return this.#log.append(address, entry)
  }

  attachStream(stream) {
    this.#log.attachStream(stream)
  }

  handleMessage(stream, message) {
    return this.#log.handleMessage(stream, message)
  }
}
