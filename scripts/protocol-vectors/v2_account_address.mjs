// Account address vectors (docs/protocol/v2/signatures.md §7.2): chatSeed →
// BIP39 phrase (seed as entropy) → HD wallet m/44'/60'/0'/0/0 → address.
//
//   node scripts/protocol-vectors/v2_account_address.mjs docs/protocol/vectors/v2/account-address.json
//
// Uses only the upstream ethers library; chat seeds come from
// v2/chat-identity.json, which is computed independently in Python.
import fs from 'node:fs'
import { HDNodeWallet, Mnemonic, getBytes, version } from 'ethers'

const ethersVersion = version
const { cases } = JSON.parse(
  fs.readFileSync(
    new URL(
      '../../docs/protocol/vectors/v2/chat-identity.json',
      import.meta.url
    ),
    'utf8'
  )
)

const output = {
  description:
    "Chat account address from chatSeed (v2/signatures.md §7.2): phrase = BIP39 English mnemonic with chatSeed as entropy; account = HD wallet at m/44'/60'/0'/0/0; address in EIP-55 form. Computed with upstream ethers " +
    ethersVersion +
    '; chat seeds from v2/chat-identity.json.',
  path: "m/44'/60'/0'/0/0",
  cases: cases.map(({ username, chatSeed }) => {
    const phrase = Mnemonic.entropyToPhrase(getBytes(chatSeed))
    const wallet = HDNodeWallet.fromPhrase(phrase)
    return { username, chatSeed, phrase, address: wallet.address }
  }),
}
fs.writeFileSync(process.argv[2], JSON.stringify(output, null, 2) + '\n')
