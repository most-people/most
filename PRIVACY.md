# Privacy Policy

Last updated: December 28, 2026

MostBox is an open-source, peer-to-peer application. This policy describes the
data flows implemented by the software in this repository. It does not make
peer-to-peer activity private or anonymous.

## Local data

MostBox stores node configuration, local identity material, published-file
metadata, seeding holdings, downloaded content, channel state, and user
preferences on the user's device. MostBox does not operate a central account
database for the P2P file-sharing flow.

A node can have an optional administration password, set by its operator as an
environment variable. The node keeps signed-in sessions in memory only, and
does not write the password to its logs. The browser keeps the session until
the tab is closed. The names of files held by a node are shown only to its
administrator; a file's own account also sees its publishing and downloads.

The mobile app starts with a guest identity: a random key made and kept on the
device, not derived from any device identifier. When a guest signs in to an
account, their groups and file list move into that account on the device and on
the nodes the guest used, and the guest's key is deleted. Messages the guest
sent keep the guest's address and name, so members of those groups can see both
the guest and the account.

Users are responsible for protecting their device, local data directory,
credentials, recovery material, shared CIDs, and channel identifiers.

## Peer-to-peer network

When a user enables P2P features, MostBox connects to Hyperswarm bootstrap
infrastructure and other peers. Network participants and infrastructure
providers may observe information needed to establish a connection, including
IP addresses, timing, topics, and traffic volume.

Games (random-match Gomoku, `docs/protocol/v2/gomoku.md`) connect a user
directly to a random player. Each game uses a new temporary key that is not
linked to the account or device, but the other player can see the user's IP
address. Moves and chat go only between the two devices; no game server exists
and nothing about a game is written to disk. Chat is filtered on the device
(offensive words become `＊` before sending and after receiving). A report is an
email the user sends, with the mode, the time, and the other player's recent
messages.

In channels, a user can block or report a person from their profile. The block
list is kept only on that device, and the blocked person is not told. A report
is a text the user reviews and then copies or sends by email. It contains the
channel name (a long one, such as a random ID, is cut short), the reported person's name
and address, the reason, the messages the user selected, and an optional note.
MostBox receives nothing unless the user sends it.

"Something wrong? Tell us" prepares a text to copy or to open as an email in the
user's own mail app. It is
filled in with the app version, the system or browser description and, after a
failed transfer, the step, error type and file size. File names, links, and
account details are not filled in, and nothing is sent unless the user sends it.

MostBox does not use a relay by default. A desktop or daemon operator can set
`relayPublicKey` in the node configuration to a relay of their choice, and a
user of the MostBox mobile app can enter one for the app's built-in node under
Node → Diagnostics. When a
device is behind a NAT that randomizes ports, or hole punching between two
peers fails, the connection is then routed through that relay. The relay
forwards the bytes of the peers' encrypted connection and cannot read files or
messages, but its operator can see both peers' IP addresses and public keys,
connection timing, and traffic volume. The relay software in this repository
(`scripts/blind-relay.js`) logs only session counts, but anyone can run a relay
and change that software. MostBox keeps no list of approved relays; use only a
relay whose operator you trust.

Files published or seeded by a user are transferred to peers that know the
corresponding `most://` link or CID. Anyone who knows a link can find the peers
currently seeding it through the DHT and learn their IP addresses within
seconds by connecting to them. Channel messages and presence information
are replicated to peers participating in the corresponding channel. CIDs,
`most://` links, and channel identifiers act as capabilities and should be
shared accordingly.

Since version 0.8.0 a file's DHT topic is a one-way hash of its CID, and a
seed hands out the drive key for a file only to a peer that proves it knows
the CID. What remains visible:

| Who                                    | What they can see                                                                                                                                                                                                                                       |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Any DHT node                           | File topics (which cannot be turned back into a CID); the IP address, port, and file-swarm public key of each peer announcing a topic; the number of announcers                                                                                         |
| Anyone who knows a CID or link         | All of the above, plus which topic belongs to that CID: they **can still list the IP addresses of every online seeder and downloader of that file**                                                                                                     |
| A peer connected to the node for files | The discovery keys of every core the node has open (file drives, channel writer cores, account sync cores). A discovery key cannot be turned into the core key and does not allow reading content, but it can link the same core across different nodes |
| A relay                                | Both peers' public keys, connection timing, and traffic volume (see above)                                                                                                                                                                              |

A node's two swarm public keys (file and chat) are derived from a secret
stored on the device and stay the same across restarts, on desktop and on
mobile. Anyone who sees those keys on the DHT or on a connection can therefore
recognise the same device over time and across networks, for example a phone
moving between home Wi-Fi and cellular. This is intentional: it lets peers
reconnect to a restarted node quickly. Deleting the app's data (or the
desktop data directory) creates new keys. An option for keys that change on
every start may be added later.

In v2 live voice rooms, authorized channel members can see who joins, leaves,
or changes microphone state. Connection setup data (SDP and ICE, which may
include IP addresses) passes through the participating nodes to the target
session. Other channel subscribers do not receive it.

Call audio goes directly between the participants' devices, encrypted by
WebRTC, and is not recorded. Participants can therefore see each other's IP
address. To find a direct path, each device asks a STUN server for its public
address, by default `stun.l.google.com` run by Google, which sees that IP
address. In the Android app a call continues in the background with a visible
notification, and the microphone is released when the call ends.

## Optional photos and voice messages

Camera and microphone access is requested only when the user chooses to take a
photo, record a voice message or join a voice room. Users can choose existing photos through the
system picker without granting access to their entire photo library. Voice message
recording in the mobile app stops when the app leaves the foreground. Recorded voice messages can
be reviewed or cancelled before sending; cancelled recordings are removed from
the app's recording cache.

Sending a photo or voice message publishes its content as a CID-addressed file
and shares its `most://` link in the selected channel. Connected channel peers,
remote nodes selected by the user, and people who know the link can obtain this
content. Published and downloaded attachments are seeded like other files;
deleting a local copy cannot remove copies already held by independent peers.

## Optional message notifications

Mobile users can enable silent notifications for new channel messages received
while the app is in the background. The setting is off by default and system
permission is requested when enabling it. Notifications identify the channel
but do not display the message text or attachment contents. They are generated
locally from messages received by the app; this feature does not register an
Expo, FCM or APNs push token. Delivery is not guaranteed when the app is closed
or suspended by the operating system. Users can disable reminders in the app
or manage notification permissions in system settings.

## Optional Most.Box services

The application contacts `download.most.box` to check for release information.
Downloading an update sends the ordinary information associated with an HTTPS
request, such as the requesting IP address and user-agent information, to the
download host and its infrastructure providers.

There is no account backup file and no MostBox cloud copy. Devices signed in
to the same account sync their groups (including join values), file list and
profile directly with each other over P2P, as a log encrypted with a sync key
derived from the account password. Other peers can see that two devices
connect, not what they exchange. A node the user signs in to stores this sync
key (it cannot sign as the account), so the operator of a remote node can read
that account's group list and file list. The application does not upload avatar
images to a MostBox service. Custom avatar URLs are fetched from the host
selected by the user, so that host receives the ordinary information associated
with an HTTPS request.
Private wallet or recovery material remains local. Users should review the
source and keep independent backups of important data.

## Third-party services

The Web3 toolbox connects only when used and may communicate with blockchain
RPC services selected or configured by the user. Those providers receive data
required to answer RPC requests and apply their own privacy policies.

GitHub, npm, Cloudflare, HyperDHT bootstrap operators, internet service
providers, and other infrastructure used to obtain or operate MostBox process
data under their own terms and policies.

## Telemetry

The application does not include a product analytics or advertising telemetry
system. Operational logs are produced locally. Network services may still keep
security and access logs according to their own configuration and legal
obligations.

## User choices

Users can stop P2P participation by closing the node or application, remove
local data using operating-system file controls, sign out of remote nodes to
remove their copy of the sync key, refrain from uploading avatars, refrain from using Web3 tools, and stop sharing capability
links. Data already received by independent peers cannot be recalled by MostBox.

## Contact

For privacy questions, open a GitHub issue that does not contain secrets or
personal data. Report security-sensitive matters through the private process in
[SECURITY.md](SECURITY.md).
