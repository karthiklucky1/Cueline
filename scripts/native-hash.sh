#!/bin/bash
# Prints a short fingerprint of the Rust audio module's source code.
# GitHub Actions publishes the built module under the release tag "native-<fingerprint>",
# and the double-click scripts download the one that matches the code you have.
#
# Uses the committed source (git HEAD) when available, so leftovers from a local
# build (e.g. a Cargo.lock rewritten by cargo) don't change the fingerprint.
cd "$(dirname "$0")/.." || exit 1
PATHS="native-module/build.rs native-module/src native-module/Cargo.toml native-module/Cargo.lock"
if git rev-parse --verify -q HEAD >/dev/null 2>&1; then
  git ls-tree -r --name-only HEAD -- $PATHS | LC_ALL=C sort | while IFS= read -r f; do
    printf '%s  %s\n' "$(git show "HEAD:$f" | shasum -a 256 | cut -d' ' -f1)" "$f"
  done
else
  find $PATHS -type f | LC_ALL=C sort | xargs shasum -a 256
fi | shasum -a 256 | cut -c1-12
