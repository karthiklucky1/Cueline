#!/bin/bash
# Prints a short fingerprint of the Rust audio module's source code.
# GitHub Actions publishes the built module under the release tag "native-<fingerprint>",
# and the double-click scripts download the one that matches the code you have.
cd "$(dirname "$0")/.." || exit 1
find native-module/src native-module/Cargo.toml native-module/Cargo.lock -type f \
  | LC_ALL=C sort \
  | xargs shasum -a 256 \
  | shasum -a 256 \
  | cut -c1-12
