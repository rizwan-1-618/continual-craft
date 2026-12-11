#!/bin/sh
set -eu

cd "$(dirname "$0")"

if [ ! -f paper.jar ]; then
    printf '%s\n' 'Place the Paper 1.21.11 server JAR in test-server/paper.jar.' >&2
    exit 1
fi

if ! grep -qx 'eula=true' eula.txt 2>/dev/null; then
    printf '%s\n' 'Review the Minecraft EULA at https://www.minecraft.net/en-us/eula.' \
        'If you accept, set eula=true in test-server/eula.txt.' >&2
    exit 1
fi

if [ ! -f server.properties ]; then
    cp server.properties.example server.properties
fi

exec java -Xms512M -Xmx2G -jar paper.jar --nogui
