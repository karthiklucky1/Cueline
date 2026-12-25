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
    echo "Node $(node -v) found; Eagle needs Node 20 or newer."
    pause_and_exit 0
  fi
  echo "Node $(node -v)"
}

# Only needed to compile the audio module yourself (when no ready-made one exists).
ensure_rust_and_xcode() {
  if ! xcodebuild -version >/dev/null 2>&1; then
    echo "Compiling the audio module needs the full Xcode app (free in the App Store),"
    echo "not just the command line tools. Easier: wait a few minutes for GitHub to finish"
    echo "building the latest code, then run this again to download the ready-made module."
    pause_and_exit 1
  fi
  if ! command -v cargo >/dev/null 2>&1; then
    echo "Rust is needed to compile the audio module, and it isn't installed."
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

github_repo() {
  local url
  url=$(git config --get remote.origin.url 2>/dev/null || true)
  url=${url%.git}
  url=${url#https://github.com/}
  url=${url#git@github.com:}
  [ -n "$url" ] && echo "$url" || echo "karthiklucky1/Cueline"
}

pull_latest() {
  if [ -d .git ]; then
    git pull --ff-only || echo "Couldn't get the latest code (do you have local changes?). Using the code you have."
  else
    echo "This folder isn't a git copy, so there's nothing to pull."
  fi
}

# The launchers were renamed from Cueline to Eagle. If an old one is still running after it
# pulled the rename, hand over to the new one: the old steps look for Cueline.app.
case "$(basename "$0")" in   # file name only: the folder itself may be called Cueline
  *Cueline*)
    new_launcher="./$(basename "$0" | sed 's/Cueline/Eagle/')"
    if [ -f "$new_launcher" ]; then
      echo "Cueline is now called Eagle. Next time, double-click \"$(basename "$new_launcher")\"."
      exec bash "$new_launcher"
    fi
    ;;
esac

# npm install only when package-lock.json changed since the last install.
install_packages() {
  local want have
  want=$(shasum package-lock.json | cut -d' ' -f1)
  have=$(cat node_modules/.eagle-lock-hash 2>/dev/null || true)
  if [ ! -d node_modules ] || [ "$want" != "$have" ]; then
    npm install --no-audit --no-fund
    echo "$want" > node_modules/.eagle-lock-hash
  else
    echo "Packages are up to date."
  fi
}

# Get the Rust audio module: download the one GitHub built for this exact code,
# or compile it here as a last resort (needs Xcode + Rust).
build_native_if_needed() {
  local built="native-module/index.darwin-$ARCH.node"
  local stamp="native-module/.native-$ARCH"
  local hash
  hash=$(bash scripts/native-hash.sh)
  if [ -f "$built" ] && [ "$(cat "$stamp" 2>/dev/null)" = "$hash" ]; then
    echo "Audio module is up to date."
    return 0
  fi

  local url="https://github.com/$(github_repo)/releases/download/native-$hash/index.darwin-$ARCH.node"
  echo "Downloading the ready-made audio module (native-$hash)..."
  if curl -fsSL --retry 2 -o "$built.download" "$url"; then
    mv "$built.download" "$built"
    echo "$hash" > "$stamp"
    echo "Audio module ready."
    return 0
  fi
  rm -f "$built.download"

  # Not published yet (GitHub may still be building it): use the newest published one for now.
  local newest
  newest=$(curl -fsSL "https://api.github.com/repos/$(github_repo)/releases?per_page=30" 2>/dev/null \
    | grep -o "\"browser_download_url\": *\"[^\"]*/native-[^\"]*/index.darwin-$ARCH.node\"" \
    | head -1 | sed 's/.*"\(https[^"]*\)"/\1/')
  if [ -n "$newest" ] && curl -fsSL --retry 2 -o "$built.download" "$newest"; then
    mv "$built.download" "$built"
    echo "fallback" > "$stamp"   # try for the exact one again next time
    echo "Using the newest published audio module for now (the one for this exact code is still being built)."
    return 0
  fi
  rm -f "$built.download"

  echo "No ready-made audio module is available. Compiling it here instead."
  ensure_rust_and_xcode
  ( cd native-module && npm install --no-audit --no-fund && npx napi build --platform --release )
  echo "$hash" > "$stamp"
}
