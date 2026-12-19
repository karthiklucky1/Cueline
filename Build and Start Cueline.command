#!/bin/bash
# Double-click this file in Finder to build Cueline for this Mac and open it.
# Safe to run again: it reuses what's already installed and rebuilds the app.

set -eE
trap 'echo; echo "Something failed above. Scroll up to see the error and tell Claude what it says."; read -r -p "Press Enter to close. "' ERR
cd "$(dirname "$0")"

export VOLTA_HOME="$HOME/.volta"
export PATH="$VOLTA_HOME/bin:$HOME/.cargo/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
[ -s "$HOME/.nvm/nvm.sh" ] && . "$HOME/.nvm/nvm.sh"

ARCH=$(uname -m); [ "$ARCH" = "x86_64" ] && ARCH=x64
step() { echo; echo "==== $1 ===="; }

step "1/6 Checking tools"
if ! xcode-select -p >/dev/null 2>&1; then
  echo "Apple's Command Line Tools are needed. A macOS window will open to install them."
  xcode-select --install || true
  echo "When that install finishes, double-click this file again."
  read -r -p "Press Enter to close. "; exit 0
fi
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js isn't installed. Install Node 20 or newer from https://nodejs.org, then run this again."
  read -r -p "Press Enter to close. "; exit 0
fi
NODE_MAJOR=$(node -p 'process.versions.node.split(".")[0]')
if [ "$NODE_MAJOR" -lt 20 ]; then
  echo "Node $(node -v) found; Cueline needs Node 20 or newer."
  read -r -p "Press Enter to close. "; exit 0
fi
echo "Node $(node -v)"
if ! command -v cargo >/dev/null 2>&1; then
  echo "Rust is needed to build the audio part of Cueline, and it isn't installed."
  read -r -p "Install Rust now with the official installer (rustup, goes into ~/.cargo)? [y/N] " ANSWER
  if [[ "$ANSWER" =~ ^[Yy]$ ]]; then
    curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
    . "$HOME/.cargo/env"
  else
    echo "Stopped. Install Rust from https://rustup.rs, then run this again."
    read -r -p "Press Enter to close. "; exit 0
  fi
fi
echo "$(cargo --version)"

step "2/6 Installing packages (first run takes a few minutes)"
npm install --no-audit --no-fund

step "3/6 Building the audio module for this Mac ($ARCH)"
( cd native-module && npm install --no-audit --no-fund && npx napi build --platform --release )

step "4/6 Building the interface"
npm run build
npx tsc -p electron/tsconfig.json

step "5/6 Packaging Cueline.app"
npx electron-builder --mac dir --"$ARCH" --publish never

APP=$(find release -maxdepth 2 -name "Cueline.app" -type d | head -1)
step "6/6 Opening $APP"
open "$APP"
echo
echo "Cueline is open. When macOS asks for Microphone and Screen & System Audio Recording,"
echo "allow them for Cueline. If no prompt shows, add Cueline.app (in the release folder) under"
echo "System Settings > Privacy & Security."
read -r -p "Press Enter to close this window. "
