#!/bin/bash
# Double-click this file in Finder to build Cueline.app for this Mac and open it.
# Safe to run again: it gets the latest code and reuses what's already built.

set -eE
trap 'echo; echo "Something failed above. Scroll up to see the error and tell Claude what it says."; read -r -p "Press Enter to close. "' ERR
cd "$(dirname "$0")"
. scripts/mac/common.sh

step "1/6 Checking tools"
check_tools

step "2/6 Getting the latest code"
pull_latest
# Reload the helpers in case the update changed them
. scripts/mac/common.sh

step "3/6 Packages"
install_packages

step "4/6 Audio module ($ARCH)"
build_native_if_needed

step "5/6 Building and packaging Cueline.app"
npm run build
npx tsc -p electron/tsconfig.json
npx electron-builder --mac dir --"$ARCH" --publish never

APP=$(find release -maxdepth 2 -name "Cueline.app" -type d | head -1)
step "6/6 Opening $APP"
open "$APP"
echo
echo "Cueline is open. When macOS asks for Microphone and Screen & System Audio Recording,"
echo "allow them for Cueline. If no prompt shows, add Cueline.app (in the release folder) under"
echo "System Settings > Privacy & Security."
read -r -p "Press Enter to close this window. "
