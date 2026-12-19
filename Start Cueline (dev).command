#!/bin/bash
# Double-click to run Cueline straight from the code. Each run gets the latest
# code from GitHub first, so updates take seconds instead of a new download.
# Close this window (or press Ctrl+C) to quit Cueline.

set -eE
trap 'echo; echo "Something failed above. Scroll up to see the error and tell Claude what it says."; read -r -p "Press Enter to close. "' ERR
cd "$(dirname "$0")"
. scripts/mac/common.sh

step "1/5 Checking tools"
check_tools

step "2/5 Getting the latest code"
pull_latest
# Reload the helpers in case the update changed them
. scripts/mac/common.sh

step "3/5 Packages"
install_packages
# Native packages (database, keychain) must match Electron's version in dev mode.
if [ ! -f node_modules/.cueline-electron-deps ] || [ node_modules/.cueline-lock-hash -nt node_modules/.cueline-electron-deps ]; then
  npx electron-builder install-app-deps
  touch node_modules/.cueline-electron-deps
fi

step "4/5 Audio module ($ARCH)"
build_native_if_needed

step "5/5 Starting Cueline"
echo "macOS may ask for Microphone and Screen Recording for Terminal in this mode."
npm start
