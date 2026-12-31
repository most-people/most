# MostBox

**Send big files straight from your computer. No cloud upload.**

English · [简体中文](README.zh-CN.md)

[![CI](https://github.com/most-people/most/actions/workflows/ci.yml/badge.svg)](https://github.com/most-people/most/actions/workflows/ci.yml)
[![GitHub release](https://img.shields.io/github/v/release/most-people/most)](https://github.com/most-people/most/releases/latest)
[![npm version](https://img.shields.io/npm/v/most-box)](https://npmjs.com/package/most-box)
[![License](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

MostBox is a free, open-source app for sending files and chatting directly between devices. Add a file, send the link, and the other person downloads it from your device. People who have downloaded the file help share it, a bit like BitTorrent, so you can go offline as long as someone else who has it is still online.

[Download](https://most.box/download) · [Discussions](https://github.com/most-people/most/discussions) · [Privacy](PRIVACY.md) · [X](https://x.com/MostBoxApp)

## Try it

Install MostBox on two devices:

| Platform              | Get it                                                                                                                                |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Windows, macOS, Linux | [most.box/download](https://most.box/download) or [GitHub Releases](https://github.com/most-people/most/releases/latest)              |
| Android               | [Google Play](https://play.google.com/store/apps/details?id=most.box), or the APK from the [download page](https://most.box/download) |
| iPhone                | [App Store](https://apps.apple.com/app/id6843857137) (not available in mainland China or France)                                      |
| Any, with Node.js 24+ | `npx most-box@latest`, then open <http://localhost:1976>                                                                              |
| NAS or home server    | [Docker](#run-it-on-a-nas-or-home-server)                                                                                             |

Then:

1. On the first device, sign in, add a file and copy its link. The username and password create an identity on your device; there is no account on a server.
2. Open the link on the second device and download the file.
3. Close MostBox on the first device. A third device can still download the file from the second one.

The Windows installer is not code-signed yet, so Windows may show an unknown publisher warning. See the [code signing policy](CODE_SIGNING_POLICY.md).

## Know before you use it

- **Both sides need MostBox.** A browser on its own cannot download a file; it can only connect to a MostBox node that is already running.
- **Someone who has the file must be online.** MostBox is not cloud storage or a backup.
- **Anyone with the link can download the file**, and can find the IP addresses of the devices sharing it. MostBox is not anonymous.
- **Downloaded files are shared automatically** while MostBox is running. To stop sharing a file, delete it from MostBox.
- **Files are limited to 10 GB each by default.** You can change this in the settings of a desktop or server node. MostBox keeps its own copy of what you share, so a shared file takes up space twice.
- **Some networks cannot connect directly.** No relay is used by default. You can [run your own](docs/self-hosting.md) (in Chinese).
- **Chat has no application-layer end-to-end encryption.** Anyone who knows a channel ID can read its history and post in it.
- **It is early.** Before 1.0.0, updates may break compatibility with older versions.

## How it works

A link looks like `most://<cid>?filename=...`. The CID is a standard IPFS UnixFS CID v1, calculated from the file's content. After downloading the whole file, MostBox calculates the CID again and only saves the file if it matches the link, so a bad peer cannot pass off a different file.

Devices find each other through the public HyperDHT and connect with [Hyperswarm](https://github.com/holepunchto/hyperswarm). Files are stored and transferred with Hyperdrive and Corestore.

The same app also has group chat. Create or join a channel by its ID, and messages sync between members' devices.

The long-term goal is a public protocol that does not depend on its founder: others can implement compatible nodes from the published documents and run their own infrastructure. That goal has not been met yet. If you would like to write an independent implementation, start with the [call for implementers](docs/call-for-implementers.md#call-for-independent-implementers-english-summary). The [protocol specification and test vectors](docs/protocol/README.md) are in Chinese.

## Run it on a NAS or home server

A machine that is always on keeps your files available. The image supports amd64 and arm64:

```yaml
services:
  mostbox:
    image: ghcr.io/most-people/most-box:0.9.5
    container_name: mostbox
    network_mode: host
    restart: unless-stopped
    environment:
      HOME: /data
    volumes:
      - ./mostbox:/data
```

Start it with `docker compose up -d`, then open `http://<server-ip>:1976` from a device on the same network. To update, change the image tag and run `docker compose pull && docker compose up -d`.

**Do not expose port 1976 directly to the internet.** For access from outside, put an HTTPS reverse proxy in front of it and set a long, random invite code on the admin page.

The admin page only opens from the server itself. To reach it from another computer, use an SSH tunnel and open <http://localhost:1976/admin/>:

```bash
ssh -L 1976:127.0.0.1:1976 user@your-server
```

Or set an admin password (0.9.4 or later) by adding `MOSTBOX_ADMIN_PASSWORD`, at least 8 characters, to `environment`. Every address must then sign in, including the local network and the server itself. The owner enters the password at `http://<server-ip>:1976/connect/` (not through `localhost`); everyone else uses an invite link, which the owner finds there under "Share with friends". An admin session ends after 12 hours or when the node restarts. Plain http is not encrypted, so enter the password only on a network you trust.

**A reverse proxy must keep the original Host header.** Caddy does; nginx needs `proxy_set_header Host $http_host;`. Otherwise, without an admin password, the node takes outside visitors for the local computer and lets them administer it.

## Development

Requires Node.js 24 or later.

```bash
git clone https://github.com/most-people/most.git
cd most
npm install
npm run server   # local node, http://localhost:1976
npm start        # web interface, http://localhost:2020 (in a second terminal)
```

```bash
npm run lint
npm run test:frontend
npm run test:protocol   # publish, download, verify and share again
npm test                # all backend tests
```

If this repository is ever unavailable, every MostBox app contains the source code it was built from: About → Download source code on desktop and web, Me → About MostBox → Save source code on phones. Building still needs the dependencies from npm.

The mobile app is in `app/`:

```bash
cd app
npm install
npm start
npm test
npm run build   # Android APK for testing
```

Most of the detailed documentation is in Chinese, including [configuration, deployment and releases](README.zh-CN.md) and the [documentation index](docs/README.md). Questions in English are welcome.

## Help and feedback

- **Questions and ideas:** [GitHub Discussions](https://github.com/most-people/most/discussions)
- **Bugs:** [GitHub Issues](https://github.com/most-people/most/issues). If two devices cannot connect, please say what kind of network each one is on.
- **Security problems:** [report privately](https://github.com/most-people/most/security/advisories/new)
- **Contributing:** [contribution guide](CONTRIBUTING.md) (in Chinese)

## License

[MIT](LICENSE)
