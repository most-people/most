# Changelog

All notable changes to MostBox are documented in this file.

## [Unreleased]

### Added

- Every MostBox app carries its own source code, so it stays available if the GitHub repository does not. Desktop, web, npm and Docker: About → Download source code. Mobile and app.most.box: Me → About MostBox → Save source code, which works offline in the phone app. The archive holds the version the app was built from, without git history, test evidence and store screenshots; building it still needs the packages from npm. 墨盒 does not include it.
- MostBox and 墨盒 on phones, app.most.box and mohe.most.box: the file library works like the one on the desktop. Files can be put in folders, moved, renamed and marked as favorites, folders can be renamed, and a long press selects several files to move, mark or delete. This is saved on the phone's own node and follows the account to other devices.
- MostBox and 墨盒 on phones share a whole folder with one link, without a remote node. All of its files must be on the phone; sharing again after a change replaces the old link.
- The same apps open files themselves: pictures and PDF with zoom, video, audio, Word documents (.docx) and text. Other types, and files the phone cannot decode, are still handed to another app.

### Fixed

- Sharing a folder inside another one, such as Work/2026, no longer makes receivers save its files one folder too deep (Work/2026/2026). The link of such a folder changes when it is shared again.

## [0.9.5] - 2026-12-30

0.9.4 was published only as a Docker image, so for the apps and npm this release also brings everything listed under 0.9.4.

### Added

- Mobile and app.most.box: the app opens as a guest, so chat and files work without signing in. Signing in moves the guest's groups, files and settings into the account and removes the guest; messages already sent keep the guest's name. Signing out continues as a new guest. A remote node must run 0.9.5 or later to take over a guest's data.
- 墨盒 (phones and mohe.most.box): opens as a guest, and signing in is optional, like MostBox. Signed-in devices share the file list and Quick send. Groups of the account are neither joined nor synced, as 墨盒 has no chat.

### Changed

- Mobile: connecting to a node and signing in use the same full pages as app.most.box, and switching nodes shows its progress until it is done.
- Chat pictures and voice messages are no longer downloaded by themselves; tap one to receive it. With the sender offline, the automatic download often failed and got in the way. On mobile they now arrive in the chat itself, without a confirmation and without leaving for the transfer page.
- Mobile and app.most.box: Sign out moved from the bottom of Me to the profile page, and Delete account and data moved from there to Me → About MostBox.
- Mobile: sharing or copying a file link gives the web link (`https://most.box/cid/…`) instead of `most://`, so people without the app get a page that tells them what to install. `most://` links still work everywhere.
- Mobile: Quick send looks and works like a chat: pictures show in place and open full screen, a long press copies, saves, shares or deletes, the plus button offers photos or files, and a file is received in place with its progress instead of on another page.
- Mobile: pasting a whole message finds the file link in it and goes straight to the confirmation, and an empty chat list offers to receive a file from a link.
- Web: the page behind a shared file link now leads with one button, Open in the app, and shows how to install the app if nothing opens. Technical details are folded away, Xiaomi phones are sent to their own store, iPhone users choose by account region, and inside WeChat or QQ the page asks to be opened in a browser. Extra parameters that chat apps add to the address no longer make the link invalid.

### Fixed

- With "Keep all my files on this device" on, a file deleted while others were still being downloaded no longer comes back, on this device or in the account's file list.
- app.most.box: the connect page has a Disconnect button, like most.box.
- iPhone: photos picked from the library are sent as JPEG, so they show in chats and Quick send on every device. Before, they went out as HEIC, which many Android phones and browsers cannot show. Files sent through Files stay as they are.
- iPhone: the profile page, About MostBox, group sharing, full-screen pictures and voice rooms no longer lie under the status bar, where the back button could not be tapped.
- Mobile: the transfer page no longer shows English status texts such as "Waiting for seeds" in other languages, a download that looks for another sender midway keeps its progress, and an interrupted transfer says that the sender may be offline.
- 墨盒 on iPhone: the local network prompt names 墨盒 instead of MostBox.
- Mobile: a file being received says that the sender is being looked for, instead of showing 15% while nobody is online.
- Mobile: a chat picture, voice message or synced file being received no longer blocks signing out, signing in or switching nodes while it looks for a sender who is offline. Signing out stops these downloads.
- Nodes with an administration password: the owner can sign in on the node's own computer, at `http://localhost:1976`. Before, that page asked for an invite code that only the owner could look up after signing in. The administration page now leads to the connect page when no node is connected.
- Nodes shared by several people: files of a folder link that only someone else on the node has are no longer marked as already in your library and left out of the download.
- Starting MostBox while it is already running now says so. Before, the desktop app closed without a word and the command line printed a stack trace, and the second start could delete uploads in progress.
- One account now shows the same default picture everywhere. The profile, sign-in and top bar pictures differed from the one shown in chats; they now match the chats.
- Web: a whole pasted message, or a link with parameters added by a chat app, works in Receive file, and links of file names with brackets are no longer cut off by chat apps.
- Web: copy buttons work on a node opened over plain http in the local network, and say so when copying fails.
- Desktop and nodes: with "Keep all my files on this device" on, different files that share a name are now all kept. Before, they failed every 10 minutes and were never stored on the device.
- Nodes: saving settings no longer fails with a missing folder error when the current data folder has not been created yet.
- Web: opening the site while an update is being published no longer leaves a blank page that stays for hours; reloading is enough.

## [0.9.4] - 2026-12-28

### Security

- A node no longer shows which files it holds, or its log, to people on the local network who have not signed in. Before, the node status and live events listed the file names and CIDs of every account, which was enough to download the files; names of chat attachments also contained the channel ID, which for a private channel is what lets someone join. Publishing and download events now reach only the account they belong to and the node's administrator. Nodes reachable by others should be updated.

### Added

- Nodes: an optional administration password, `MOSTBOX_ADMIN_PASSWORD` (at least 8 characters). With it, every address must sign in, including the local network and the server itself. The owner enters the password on the connect page to use and manage the node from another computer; others use an invite code, which is created on first start. The data folder cannot be changed from the web page in this mode. Without the variable nothing changes.
- Long-press a chat message (right-click on the web) to copy or forward it. Tap an avatar to open a profile with Block and Report. Blocking hides that person's messages, unread marks and notifications on this device; a report lets you choose a reason and messages, then copy the text or open an email.
- A "Something wrong? Tell us" entry for feedback.
- Mobile: a folder link lists its files first, so you can download only the ones you want, with or without a remote node. The web file page has Select all and Select none with the chosen count and size.
- Web and desktop: record a voice message of up to a minute with the microphone button next to the message input, listen to it, then send or discard it.
- Android: live voice calls in a channel, with other phones and with the web and desktop apps, also without a remote node. Calls do not ring; members open the channel to join. They continue in the background, pause for a phone call, and can use the speaker, earpiece or a headset. Audio is direct between devices, so some network pairs cannot connect, and the app then says so.
- iPhone: live voice calls in a channel, with Android phones and with the web and desktop apps. They continue while the phone is locked and can switch between the speaker and the earpiece.
- Voice calls reconnect by themselves after a dropout or a network change.
- Web and desktop chat: Load earlier messages at the top of a channel pages back through the whole history. Before, only the latest 100 messages could be read.
- Web and desktop: unsent text is kept for each chat on this device until you sign out, and system notifications for new messages can be turned on in Profile (off by default, without message text).
- Mobile: channel info lists the members and shows who is online, chats can be pinned from the chat list, and joining a channel offers a random private ID.
- Mobile: type @ in a channel to mention a member. Mentions are highlighted, and a chat with an unread mention of you is marked in the list. Phones previously showed mentions from the web and desktop apps as plain text.
- Mobile: a channel share link can be pasted into Create or join a channel, including links that carry a node; the app joins the channel on its current node.

### Changed

- Web, desktop and mobile: the interface follows the system language on first use (Simplified Chinese, Traditional Chinese, otherwise English) instead of always starting in Chinese. A language you have chosen is kept.
- Web: the page behind a shared file link now explains why the app is needed, makes the download the main button, and can open the file in an installed MostBox.
- Mobile: confirming a download opens the transfer page with its progress, and a finished file is shown there to open or save. Before, the app stayed on an empty chat page.
- Web and desktop: the sign-in page explains that new users make up their own username and password, without an email.
- Mobile: a downloaded file is kept once on the phone instead of twice. Second copies left by older versions are removed after the remaining copy has been checked.
- Nodes no longer accept the preview site pre.most.box by default; most.box still works. To use the preview site with a node, add `https://pre.most.box` to `MOSTBOX_ALLOWED_ORIGINS` and restart the node.

### Fixed

- iPhone: the app no longer sometimes starts to a blank screen.
- Android: tapping a file link after the system closed the app opens that link instead of an earlier one.
- Mobile: a channel joined through a remote node shows its name instead of a long internal ID.
- A device that is still looking for a file no longer appears as one of its seeds.
- The app says so when there is no network, instead of showing it as connected.
- Web and desktop: Save as no longer fails in Chrome and Edge when a file takes more than about 5 seconds to transfer. It now asks where to save first, writes the file as it arrives, and shows progress with a Cancel button.
- Deleting a large file frees its disk space right away on desktop, nodes and mobile; space from smaller files comes back in batches as more is deleted. Before, it took later writes or restarts, so an idle node could stay full.
- Finishing a download no longer rewrites up to a quarter of all files stored on the node.
- Mobile: if the app is killed while finishing its very first download, the leftover file is removed on the next start instead of taking up space unseen.
- Web and desktop chat no longer jumps to the latest message while you are reading older ones.
- Voice calls no longer drop a member whose clock is more than 45 seconds behind.
- Chat: Copy link in the channel settings gives a most.box link instead of the address of the open page, such as localhost, which others could not open. Links that carry an http node keep their previous address, because an https page cannot reach it.

## [0.9.3] - 2026-12-26

### Added

- Gomoku shows a new message from the opponent while the chat is off screen: a bar with the text that jumps to the chat, and on the web page also an unread count in the tab title.
- Web and desktop: a message from someone else in a channel can be reported, as on mobile. Report opens an email to the report address with the message; the ID of a private channel is left out.
- Download page: the Android APK can be downloaded directly, and 墨盒 (InkBox) links to the App Store in mainland China and the Xiaomi store. The macOS and Node.js requirements now match the current builds (macOS 13, Node.js 24).
- Windows: a Microsoft Store (AppX) package build, `npm run electron:build:store`. The Store package leaves updates to the Store.

### Changed

- macOS: the DMG apps are signed with Developer ID and notarized by Apple, so macOS no longer blocks the first launch. The apps are also smaller, without native files for other platforms.
- Docker: the node runs as an unprivileged user (UID 1000) instead of root. On the first start after an upgrade the container hands the existing `/data` files to that user.
- Gomoku no longer leaves its lobby announcement behind when a game starts or the player leaves. Those leftovers piled up with every search and could keep a live opponent queued for a minute or more; the search now also dials 32 players at once instead of 3.
- Gomoku finds an opponent sooner: the search starts from the DHT nodes the app already knows and looks again every 1.5 seconds for the first 30 seconds (every 5 before).
- Gomoku players who picked different modes can now be matched; the game uses the mode of the side that proposed it. Switching modes while searching no longer starts the search over. The lobby topic changed, so 0.9.2 and earlier are not matched with this version (draft protocol `most-gomoku/1`).
- The Docker image is about 0.32 GB instead of 1.67 GB (a download of about 100 MB instead of 570 MB) and is also published for linux/arm64.

### Fixed

- macOS: voice rooms declare microphone use, which the signed app needs to ask for permission.
- Desktop: the Report button in Gomoku did nothing, because the app refused to open email links.
- Android and iOS: signing in to another account on the same phone no longer adds the previous account's groups and files to the new account, nor syncs them to its other devices. Each account sees and syncs only its own groups, files and transfer history; the previous account's data stays on the phone and is back when it signs in again. Items made signed out stay on the phone and are synced only once an account uses them. Records already merged by earlier versions are not separated.
- A downloaded file is stored once instead of twice: the copy read from the other device is removed as soon as the file is verified. Space taken by files downloaded with earlier versions is not given back.
- Android and iOS: typing the next message while one is being sent no longer sends the first one again.

## [0.9.2] - 2026-12-24

### Added

- Gomoku chat can be reported and blocked. Report opens an email to the report address with what the opponent said; Block ends the game at once and hides their messages (matching stays anonymous, so the same person can be matched again later). Chat is also filtered: offensive words are replaced with `＊` before sending and after receiving. On the web page, in the desktop app and in the full mobile edition (HTTP API `POST /api/games/gomoku/block`, end reason `blocked`).
- Chat images and voice messages up to 2 MB arrive on their own, without a tap, on mobile and on web/desktop. They are received one at a time with the usual CID check; one that fails shows on the message with a retry.
- Web and desktop: an image or voice attachment the node already holds shows inside the message, as a thumbnail that opens the full preview or as a play bar with its length.
- Web: Copy link in the channel details on a remote node gives a link that connects a friend to that node and opens the channel in one step.
- Web: separate `/connect/` and `/login/` pages. The app asks you to pick a node, then to sign in, and returns to the page you asked for.

### Changed

- The protocol will be frozen from 1.0.0: from then on `most://` links, topic and key derivations, and signature, frame and entry formats only gain additions, new capabilities are negotiated with `features`, and older nodes keep chatting and transferring files. Draft protocols such as `most-gomoku/1` stay outside the freeze. Until 1.0.0, releases may still change the protocol incompatibly. See `docs/decentralization-plan.md`.
- The Me tab is at `/me`, and the node page is reached from Me.
- Quick send explains what it does when it is empty, and the games page lists the games in its sidebar.
- The home page title is bolder, with a light sweeping across it every 10 seconds (off when the system asks for reduced motion).

### Fixed

- Web: avatar, name and tag changes now reach your other browsers through the node; before, the profile stayed in each browser.
- Web: quick send refreshes as soon as its tab becomes visible again, instead of up to a minute later.
- Web: a copied channel link opens the same web app it was copied from.
- Mobile app: Me shows Sign out whenever an account is signed in, also on the built-in node.
- iOS app: declares that it uses only exempt encryption, matching the App Store export compliance answer.
- 墨盒 (inkbox) Android builds fail if the package would include components that start on boot or receive push messages.

## [0.9.1] - 2026-12-22

### Added

- The connect page shows the version of the connected node and of each recent node. Nodes now report their version in `GET /api/remote/capabilities`; nodes from before this change show as v0.0.0.

### Changed

- Strangers is now a Games page with Gomoku. Pick a mode, then one tap pairs you with a random player in the same mode: Normal (empty board), Random opening (2–3 stones of each color start near the center) or Blocked points (6–10 points are closed). You can chat in plain text and warm up against a local AI while waiting. Nothing is saved (web page `/games/` replaces `/strangers/`; in the full mobile edition under Discover → Games, hidden in the 墨盒 (inkbox) store edition; protocol `most-gomoku/1`, draft, replaces `most-strangers/1`; HTTP API `/api/games/gomoku` replaces `/api/strangers`).
- The home page leads with chat, and every feature card has its own color.
- The chat list no longer shows the time of the last message.

### Fixed

- Account sync no longer stops for good when one change notification fails: before, entries from your other devices stopped arriving and quick send failed until the node was restarted.
- Nodes accept the official web pages most.box and pre.most.box by default again. 0.9.0 had stopped trusting them, so those pages could not connect to a 0.9.0 node unless `MOSTBOX_ALLOWED_ORIGINS` listed them; that setting is no longer needed for them.
- Mobile app: the logo shows while the app starts, and a startup crash of the built-in node on Android is fixed.
- Mobile app: after switching channels, messages of the previous channel no longer appear in the new one.
- iOS app: the chat composer stays above the keyboard, the file, camera and photo pickers open again from the attachment sheet, and deep links and several dialogs work as expected.

## [0.9.0] - 2026-12-21

### Added

- Quick send: send text and files between the devices signed in to one account, like a file transfer assistant. It works on the web page `/send/`, the desktop app and the full mobile edition (Discover → Quick send). The 墨盒 (inkbox) store edition hides it for now, since it has no sign-in yet. Items travel in the account's encrypted sync log, so only your own devices can read them; a file up to 50 MB sent in the last 24 hours is fetched by your other online devices by itself and checked by CID, and larger ones are fetched when you tap Receive. Each file is fetched by itself only once per device, so a file you delete is not fetched again, and a file whose name you already use for something else is kept, or sent, as `name (1).ext`. Deleting an item removes it on all your devices but keeps the file. HTTP API: `GET`/`POST /api/send`, `DELETE /api/send/{id}` (sign-in required).
- Strangers: one tap pairs you with a random stranger for an anonymous text chat; messages are not saved (web page `/strangers/`, full edition only; protocol `most-strangers/1`, draft).
- The connect page `/connect/` replaces the connect-node dialog and can share a node as a one-tap invite link or QR code. Opening an invite link for a node you have not used before asks before connecting.

### Removed

- **Breaking:** the MCP server is gone. The daemon no longer serves `/mcp`, `/api/mcp/*` or `/api/admin/mcp/clients`, `most-box mcp` is no longer a command, and the node admin page and `/docs/mcp/` no longer exist. Automation should use the HTTP API described by `/api/openapi.json`. Existing MCP client records in the node config directory are no longer read and can be deleted.
- **Breaking:** v1 compatibility is gone. Chat history saved before the v2 upgrade (0.5.x, kept in `legacy-history-*.json`) is no longer shown, and signing in no longer moves a 0.5.x account that has not signed in since its node upgraded to v2 to the new address. 26-character v1 channel IDs are now ordinary public channel names. The old files stay on disk and are not deleted.

### Changed

- **Breaking for node operators:** node administration (the node admin page, `/api/admin/*`, `/api/config`, `/api/node/diagnostics`, `/api/node/holdings`, `/api/node/logs` and the other admin APIs) answers only requests from the node's own computer (127.0.0.x); other requests get 403 `ADMIN_LOOPBACK_REQUIRED`. Claiming administration from another device (`POST /api/admin/access`, `adminAddress`) is gone. Manage a NAS or server node through an SSH tunnel, or from inside its Docker container.
- Account backups are now schema version 2 and carry signed chat entries and writer-core proofs; version 1 backups are rejected.
- The DHT bootstrap nodes are configurable (`node.bootstrap` on desktop and daemon, Node → Diagnostics on mobile); the default is still the upstream HyperDHT bootstrap.
- The report email comes from the product profile.
- The built-in picture avatars (panda, owl and the others) are gone; profiles that still name one show the address avatar.
- The desktop app accepts a release manifest only with a valid Ed25519 signature (`latest.json.sig`) from a key listed in `electron/releaseKeys.js`; the release signer signs offline and CI only uploads the signature.
- Dependencies are upgraded, including Electron 45, Hono 5, compact-encoding 3 and HyperDHT 6.37; desktop and mobile now run the same versions of the P2P stack (HyperDHT, Hyperswarm, Hypercore, Corestore, Hyperdrive, Protomux, compact-encoding). Wire protocol and data formats are unchanged.

### Fixed

- Channel records this version cannot read (for example old v1 channels without a secret key) are no longer dropped on start: they are kept in `channels-unrecognized.json` (`mobile-channels-unrecognized.json` on mobile) next to the channel list.
- The mobile app no longer removes its received files on start when its holdings list cannot be read (for example after a power loss during a write).
- "Keep all my files on this device" waits 10 minutes before trying again a file whose seeds are offline, instead of trying again at once.
- A file record deleted on one device leaves the file list on the account's other devices too; devices that hold the file keep it and go on seeding. Deleting a record on the phone while that file is downloading stops the download.
- A channel that found no peers is no longer looked up again on every closing connection, which kept nodes in many quiet channels issuing DHT lookups while they seeded files.
- Hyperswarm and HyperDHT are pinned to the versions the runtime patches were checked against. Installed as a dependency (`npx most-box`), an unchecked version now skips the patch with a warning instead of failing the install.
- A download whose only seed keeps stalling now fails with the stall about 10 seconds after the seed's last retry, instead of waiting out the rest of the download deadline (minutes on slow links); if another seed turns up in those 10 seconds, the download moves to it.
- A download no longer fails when its only seed stalls for a moment. A seed that sends nothing for 10 seconds used to be dropped for the rest of the download, so a brief connection loss with one seed online ended in an error at the deadline. Desktop and mobile now try such a seed again, after any other seed and at most three more times; seeds that send wrong bytes are still dropped.
- A node that joins a channel moments after another node created it now connects within seconds instead of waiting for the next periodic lookup.
- Restoring an account backup now rebuilds every block of a channel's writer cores, so restored history beyond the first two messages can be replicated to other members again. Backups exported before this fix still restore those messages for local reading only.
- Two devices of the same account now find each other for account sync within seconds; before, a missed first lookup kept them apart for up to ten minutes.

- Keep failed P2P discovery candidates in backoff and prioritize first connection attempts over unproven retries, preventing stale DHT records from starving an available seed. Apply the same guarded dependency patch to desktop and mobile builds, and clear discarded queue state when the swarm resumes.

## [0.8.5] - 2026-12-17

Protocol and data format are unchanged from 0.8.2; nodes upgrade in place.

### Fixed

- Busy nodes with many synced accounts and channels no longer stall: requests such as `/api/remote/capabilities` timed out because every chat message, remark or leave re-checked account sync for all accounts on the main thread. Only the accounts whose synced records changed are checked now, and messages no longer trigger account sync at all. On a copy at production scale (167 accounts, 2,736 channels) CPU use under a support-bot load fell from 85% to 25% of one core.
- Saving the time of the latest message is batched to at most one channel metadata write every 2 seconds instead of one full write per message; other changes are still written immediately, and stopping the node writes any pending time.
- Setting the same remark, pin or fold again, or leaving a channel already left, no longer rewrites the channel metadata.

## [0.8.4] - 2026-11-22

### Added

- Add a prominent account and data deletion request link to the mobile profile and node settings, with an email request pathway and clear local, remote-node, and P2P copy boundaries on the support page.

### Changed

- Clarify the privacy policy for channel identity data, remote-node transfers, optional account sync, HTTP transport, and deletion requests.

## [0.8.3] - 2026-11-22

### Fixed

- Build the Android Bare runtime with flexible page sizes so its ELF load segments support 16 KB memory pages.

## [0.8.2] - 2026-11-20

Protocol and data format are unchanged from 0.8.1; nodes on 0.8.1 upgrade in place, and 0.5.x nodes upgrade directly to 0.8.2.

### Removed

- The node no longer rate limits requests. Behind a CDN or gateway every visitor reaches the node from the same address, so any per-address limit throttled all users together: twenty failed signatures or wrong invites from anyone returned 429 to every signed-in user for five minutes, and the 600 per minute global budget was shared by all visitors. Auth, MCP token, invite, global, upload/download and admin limits are all gone; failed requests still return 401 or 403. Use long random invite codes, and put flood protection on the gateway or CDN in front of the node.

## [0.8.1] - 2026-11-19

0.8.0 was not published on its own; 0.8.1 is the first published 0.8 release and includes everything listed under 0.8.0. The protocol is unchanged from 0.8.0, and the upgrade path stays 0.5.x to 0.8.1 directly.

### Changed

- Sign-in no longer asks for a device authorization period; certificates last 30 days, and the web and mobile profiles offer 4 hours, 1 day or 30 days and reissue the certificate for the same device key.
- The web profile page shows the account at the top and groups profile, account, theme and advanced settings into collapsible sections. Account sync is on by default for remote nodes.
- The connect panel names the real connection error (wrong invite code, rate limited, timeout) instead of "HTTP unreachable".
- The native and web apps start on the last connected remote node and fall back to the local node.
- When an invite supplies a customer logo, the chat sidebar shows only the logo, with no back link.

### Fixed

- Behind a same-host reverse proxy, each client is rate limited by its forwarded address instead of all clients sharing one budget.
- Expired or future device certificates, stale timestamps and missing logins return 401 without counting toward the auth failure limit, so one stale page no longer locks out everyone behind a shared IP.
- Account sync imports changes in batches and emits at most one update event per scope, and channel socket events and sync updates refresh the views once per burst, which stops request storms and "request timed out" toasts.
- Channels upgraded from v1 with no readable messages fold automatically instead of filling the chat list with empty channels.
- After upgrading from 0.5.x, signing in on the app's local node carries the v1 to v2 migration approval to remote nodes, so files and channel membership move to the new address.
- The mobile app shows and shares channel names instead of the 64-hex public channel ID.
- The custom avatar option stays available after picking a built-in avatar.

## [0.8.0] - 2026-11-18

This release completes and freezes protocol v2. It is not compatible with 0.7.0, 0.6.x or 0.5.x: nodes and web clients of different versions cannot exchange chat messages or files. The supported upgrade path for nodes is 0.5.x to 0.8.0 directly; 0.6.0 and 0.7.0 data directories are not migrated. Back up the stopped data directory first: the first start moves every file into the node's own drive (rehearsed at about 8 s per GB, with the data directory peaking at 2.1 times its size and ending at about 1.7 times). Historical customer-facing upgrade instructions are available in Git history.

From 0.8.0 on, links, topics, key derivations, signature and frame formats only gain additions; new capabilities are negotiated per connection.

### Changed

- **Breaking:** File topics are `H("topic/file", digest)`, so a DHT node that sees a topic cannot recover the CID. The CID drive channel is `most-cid-drive/3`: a `want` carries a proof of knowing the CID digest, bound to the connection's challenge and both Noise keys, and seeds answer only valid proofs (16 invalid proofs close the channel). Drive names use the v2 label. Holdings in 0.5.x shared drives migrate on start.
- **Breaking:** Every chat swarm frame carries `v: 2`; `channel-proof-challenge` is now `channel-challenge`, and it and `channel-proof` drop the `version` field. Non-v2 frames are dropped. Each connection starts with a `session` frame that lists features (`sig1`); signatures stay mandatory whatever a peer lists.
- **Breaking:** P2P Ping uses the v2 labels and frame version 3.
- Pre-upgrade chat history shows a small "Unsigned" note next to each message; signed messages carry no mark.
- Device authorization lasts 30 days after sign-in and can be changed to 4 hours or 1 day in the profile, which asks for the password again when needed. Renewal starts when a tenth of the period is left; the mobile app reminds the user to sign in again.
- The mobile node secret file is renamed from `cid-drive-secret` to `node-secret` on start.
- `hypercore` is upgraded to 11.39.6.

### Added

- The mobile app shows the public channel notice, and mobile hello frames carry member addresses.
- `PRIVACY.md` lists what DHT nodes, CID holders, connected peers and relays can still see.

### Fixed

- Stopping a node while channel blocks were still being verified no longer crashes with an uncaught "RocksDB session is closed".
- Node logs no longer print complete drive keys.

## [0.7.0] - 2026-11-18

This release switches chat to protocol v2 and is not compatible with 0.6.x or 0.5.x: nodes and web clients of different versions cannot exchange chat messages or files, and a 0.7.0 node rejects message requests from older clients. Upgrade the node and its web clients in the same maintenance window, and back up the stopped data directory first. Records migrate on first start and the previous program must not open the migrated directory; roll back by restoring the backup. Historical customer-facing upgrade instructions are available in Git history.

### Changed

- **Breaking:** Channels use v2 keys. New channels get a 52-character random credential. Custom short names (anything other than a 26-character v1 random ID) become public channels, which the web client labels as joinable by anyone who knows the name. v1 channel IDs map deterministically to v2 keys, so members who upgrade meet again without coordination.
- **Breaking:** The chat identity is derived with scrypt (N = 2^17) and is separate from the wallet. Chat addresses change and wallet addresses stay the same. On the first login after upgrading, the client proves both identities and the node moves that account's profile, channels and files to the new address.
- **Breaking:** The client signs every message, member profile, presence frame and voice event with its device key, and nodes store and forward only signed content. Nodes no longer write join events. Voice signals go only to the target session.
- Chat history written before the upgrade stays readable on that node as a read-only snapshot labeled "old message · unsigned · readable on this node only". It is shown only to members who were in the channel at upgrade time and is not replicated to other nodes.

### Fixed

- Migrated accounts see their files the first time they open the file library, without reconnecting.
- Concurrent joins no longer create duplicate channel records.
- Invite identities unlock without a password prompt.
- The active channel scrolls into view in the sidebar, and message timestamps show "yesterday" or the date.

## [0.6.0] - 2026-11-17

This release is not compatible with 0.5.x. Upgrade nodes, desktop apps and mobile apps together; 0.5.x and 0.6.0 cannot exchange files, and a 0.6.0 node rejects requests from older web clients. Back up the data directory before upgrading: file records migrate once on first start and cannot be read by 0.5.x afterwards.

### Changed

- **Breaking:** Requests are signed by a per-device key with a 30-day device certificate instead of the account seed. The `Authorization` header is now `<device-cert>,<timestamp>,<signature>` and the WebSocket query parameter `address` is now `cert`. Saved identities that still hold a seed are discarded and require a new login. Nodes need an accurate clock.
- **Breaking:** CID drive protocol v2 (`most-cid-drive/2`): each seeder serves CID content from its own drive signed with its own key; downloads try each offered drive and keep only content whose CID matches. Holdings in v1 shared-key drives migrate once on start.
- No relay is configured by default; `relayPublicKey` is empty unless the node operator sets it, and the mobile core uses no relay.
- Downloads re-run the DHT topic lookup every 5 seconds while no source is found.

### Added

- Account sync across a user's devices (profile, channels and file metadata), opt-in per remote node, with `PUT/GET/DELETE /api/user/sync`.
- Connection status in the app: status bar, per-channel online peers, HyperDHT reachability, and blocked sends while offline.
- Chat report and block, and English privacy, terms and support pages.
- Crash-consistency, cross-implementation CID, relay-churn and chat chaos test harnesses.

### Fixed

- Reading channel history no longer waits for blocks missing from an offline writer, which hung startup, history reads and sends.
- Records stay consistent when the process is killed during publish or download, and leftover temporary download directories are removed on start.
- Unverified CID drive blocks are no longer treated as local content.
- Small download progress shows B/KiB instead of 0.0 MiB.

## [0.5.5] - 2026-10-19

### Added

- Added mobile channel and conversation management, photo and voice messages, text previews, and chat notifications.
- Added Android foreground service controls for keeping the local node online.
- Added transfer byte counts, streamed CID progress, download recovery hints, and optional relay configuration.

### Changed

- Centered MostBox on decentralized chat and file transfer, with Web3 tools available separately.
- Moved the shared mobile application into `app/` and updated development and validation guidance.

### Fixed

- Fixed production startup, large-file UnixFS encoding, and local file availability checks when blobs are missing.
- Preserved mobile transfer history and partial downloads across core restarts, and improved CID verification cancellation and Android file exports.
- Cached channel authorization for presence heartbeats to prevent repeated channel joins and request timeouts.
- Restored the desktop feature portal on startup and allowed official web origins to connect to nodes by default.
- Restored npm OIDC publishing and the working Android SDK setup in the release workflow.
- Included the required UnixFS installation script in both Docker build stages.
- Selected the repository root explicitly for Electron packaging and installed the Android NDK required by the Bare runtime during release builds.

## [0.5.4] - 2026-09-17

### Changed

- npm 发布切换到 OIDC Trusted Publishing，发布不再依赖长期 `NPM_TOKEN`。

## [0.5.3] - 2026-09-13

### Added

- Added full Android chat entry as the first tab, including remote channel voice signaling controls.

### Fixed

- Fixed Android remote multipart publishing on Expo Winter fetch.
- Added a Hermes-compatible SHA-256/SHA-512 fallback for mobile CID calculation.
- Removed orphaned downloaded holdings correctly when their library record is deleted.

## [0.5.2] - 2026-09-09

### Fixed

- Allow authenticated remote clients to read the attachment size limit while keeping policy updates restricted to local node administrators.

## [0.5.1] - 2026-09-09

### Added

- Added channel-bound cursor history and WebSocket subscription acknowledgements for native chat clients.

### Fixed

- Made concurrent channel joins retain every member and message retries idempotent across node restarts, with conflicts returning HTTP 409.

## [0.5.0] - 2026-08-15

### Added

- Added explicit first-launch privacy consent before the mobile P2P core starts.
- Added iOS release configuration and App Store submission guidance.

### Changed

- Refined mobile P2P Ping diagnostics and moved first-launch consent to the maintained safe-area implementation.
- Localized mobile share-link and store file-policy validation errors.

### Removed

- Removed unused mobile RPC polling commands, redundant event declarations, and an unreferenced storage helper.

## [0.4.9] - 2026-08-11

### Added

- Added simplified Chinese, traditional Chinese, and English Android interfaces, plus x86_64 emulator builds.
- Added bidirectional P2P Ping diagnostics on desktop and Android.

### Changed

- Redesigned the Android file, transfer, and node interfaces, including explicit download cancellation and holding actions, and removed chat from the mobile app.
- Refined the `/hi/` product direction page and localized chat member tags.

### Fixed

- Made CID topic peers announce and look up simultaneously so either peer can initiate a file connection.
- Generated platform-specific Bare Worklet bundles for Android and iOS and hardened mobile state restoration.
- Kept the mobile P2P core online when restoring or switching the interface language.
- Required GitHub Android release APKs to use a persistent app-signing key and fail closed when signing credentials are unavailable.

## [0.4.8] - 2026-08-07

### Added

- Added a receiver-focused CID page with platform-aware client downloads and static deep-link routing.
- Added a separate Future page for longer-term product direction and improved GitHub contribution templates and support documentation.
- Added strict public R2 CORS verification and signed Android store APK build support.

### Changed

- Refreshed the About page and separated shipped MostBox capabilities from future plans.
- Upgraded Electron, React Table, Hypercore, Hyperdrive, Corestore, and related frontend dependencies.
- Improved release download platform detection, fallback behavior, and static application shell handling.

### Fixed

- Removed folder paths from user-facing share-link filenames.
- Increased the full engine integration-suite timeout while retaining short per-operation network timeouts.
- Kept R2 release verification read-only instead of requiring bucket configuration writes.

## [0.4.7] - 2026-08-03

### Added

- Added scoped, revocable MCP clients for node inspection, file publishing, and downloads, with management controls and dedicated documentation.
- Added an interactive OpenAPI reference and separate product, MCP, and API documentation routes.
- Added Google Play build configuration, store assets, privacy and terms pages, and Android release documentation.

### Changed

- Isolated desktop application data by account address and removed the manual data-location workflow.
- Reworked the About page around MostBox's agent-era product vision.
- Enforced synchronized Android version codes and capped MCP client credentials at 365 days.

### Fixed

- Hardened storage paths, MCP authorization, and client lifecycle handling.
- Refined MCP key creation and deletion flows in the admin interface.
- Switched the Anthropic connectivity check to a stable probe and corrected the portal node connection label.

## [0.4.6] - 2026-07-30

### Added

- Added grouped connectivity checks for MostBox services and external dependencies.
- Added privacy, security, and code-signing policy documentation.

### Changed

- Reconciled newer account profiles after login and asked before restoring differing cloud account data.
- Required users to preview the derived account address before confirming login.
- Reduced Android launcher icon artwork to fit platform safe areas.

### Fixed

- Restored deterministic DiceBear address avatars.
- Prevented same-named attachments from conflicting in the file library.
- Detected cloud channel backups that contain locally missing writer cores.
- Documented the authenticated cloud-backup lookup performed after login.

## [0.4.5] - 2026-07-27

### Added

- Added Docker, npm, and desktop deployment choices to the download page.
- Added native `most://` link handling and verified attachment downloads to Android.
- Added a data-location prompt before the first desktop restore and profile theme controls.

### Changed

- Reduced the Android alpha download by shipping an arm64-only APK with compressed native libraries.
- Bound chat synchronization to a per-connection proof of channel ID knowledge.
- Moved the file library to `/file/` while preserving `/app/` as a compatibility redirect.
- Refined the file download flow, site navigation, About page, and profile actions.

### Removed

- Removed the game routes, UI, protocol handlers, and unused mobile dependencies.

## [0.4.4] - 2026-07-24

### Added

- Added separate encrypted-friend and public-chat entry points.
- Added shared channel synchronization across the web and Android chat clients.

### Changed

- Restored the compact chat page and refined the join-chat dialog copy and layout.
- Made chat IDs case-insensitive with lowercase canonicalization and 26-character high-entropy defaults.
- Moved the Android package from `app/android` to `mobile` and updated the app icon.

### Removed

- Removed legacy direct-channel protocol and metadata paths from the shared chat flow.
