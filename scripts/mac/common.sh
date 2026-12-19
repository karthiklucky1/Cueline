#!/bin/bash
# Shared helpers for the double-click .command scripts in the project folder.

export VOLTA_HOME="$HOME/.volta"
export PATH="$VOLTA_HOME/bin:$HOME/.cargo/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
[ -s "$HOME/.nvm/nvm.sh" ] && . "$HOME/.nvm/nvm.sh"

ARCH=$(uname -m); [ "$ARCH" = "x86_64" ] && ARCH=x64

step() { echo; echo "==== $1 ===="; }
pause_and_exit() { read -r -p "Press Enter to close. "; exit "${1:-0}"; }

check_tools() {
  if ! xcode-select -p >/dev/null 2>&1; then
    echo "Apple's Command Line Tools are needed. A macOS window will open to install them."
    xcode-select --install || true
    echo "When that install finishes, double-click this file again."
    pause_and_exit 0
  fi
  if ! command -v node >/dev/null 2>&1; then
    echo "Node.js isn't installed. Install Node 20 or newer from https://nodejs.org, then run this again."
    pause_and_exit 0
  fi
  local major
  major=$(node -p 'process.versions.node.split(".")[0]')
  if [ "$major" -lt 20 ]; then
    echo "Node $(node -v) found; Cueline needs Node 20 or newer."
    pause_and_exit 0
  fi
  echo "Node $(node -v)"
  if ! command -v cargo >/dev/null 2>&1; then
    echo "Rust is needed to build the audio part of Cueline, and it isn't installed."
    read -r -p "Install Rust now with the official installer (rustup, goes into ~/.cargo)? [y/N] " answer
    if [[ "$answer" =~ ^[Yy]$ ]]; then
      curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
      . "$HOME/.cargo/env"
    else
      echo "Stopped. Install Rust from https://rustup.rs, then run this again."
      pause_and_exit 0
    fi
  fi
  echo "$(cargo --version)"
}

pull_latest() {
  if [ -d .git ]; then
    git pull --ff-only || echo "Couldn't get the latest code (do you have local changes?). Using the code you have."
  else
    echo "This folder isn't a git copy, so there's nothing to pull."
  fi
}

# npm install only when package-lock.json changed since the last install.
install_packages() {
  local want have
  want=$(shasum package-lock.json | cut -d' ' -f1)
  have=$(cat node_modules/.cueline-lock-hash 2>/dev/null || true)
  if [ ! -d node_modules ] || [ "$want" != "$have" ]; then
    npm install --no-audit --no-fund
    echo "$want" > node_modules/.cueline-lock-hash
  else
    echo "Packages are up to date."
  fi
}

# Rebuild the Rust audio module only when its source is newer than the built file.
build_native_if_needed() {
  local built="native-module/index.darwin-$ARCH.node"
  if [ ! -f "$built" ] || [ -n "$(find native-module/src native-module/Cargo.toml -newer "$built" 2>/dev/null | head -1)" ]; then
    ( cd native-module && npm install --no-audit --no-fund && npx napi build --platform --release )
  else
    echo "Audio module is up to date."
  fi
}
