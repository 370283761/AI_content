#!/bin/zsh
set -euo pipefail
cd "${0:A:h}"
swift build -c release --disable-sandbox
app="${PWD}/Developer Loop.app"
mkdir -p "${app}/Contents/MacOS"
cp .build/release/DeveloperLoop "${app}/Contents/MacOS/DeveloperLoop"
cp Info.plist "${app}/Contents/Info.plist"
codesign --force --sign - "${app}"
printf 'Built %s\n' "${app}"
