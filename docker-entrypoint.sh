#!/bin/sh
# Started as root, hand /data to the "node" user and drop to it. Images up to
# 0.9.2 ran as root, so their files are root-owned. With `--user` the container
# already runs unprivileged and the mounted directory must be writable to it.
set -e

if [ "$(id -u)" = 0 ]; then
  find /data ! -user node -exec chown -h node:node {} +
  exec setpriv --reuid=node --regid=node --init-groups "$@"
fi

exec "$@"
