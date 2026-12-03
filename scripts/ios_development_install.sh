#!/bin/bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Sign locally and install a standalone Release build; no Apple secrets leave the Mac.
set -euo pipefail

if [ "$(uname -s)" != Darwin ]; then
    echo 'Run this installer on the Mac connected to your iPhone.' >&2
    exit 1
fi
if [ "$#" -ne 1 ] || ! [[ "$1" =~ ^[0-9]+$ ]]; then
    echo 'Usage: APPLE_TEAM_ID=YOURTEAMID scripts/ios_development_install.sh CORE_RUN_ID' >&2
    exit 1
fi
if ! [[ "${APPLE_TEAM_ID:-}" =~ ^[A-Z0-9]{10}$ ]]; then
    echo 'Set APPLE_TEAM_ID to your own 10-character Apple development team ID.' >&2
    exit 1
fi
export DEVELOPER_DIR=/Applications/Xcode_26.2.app/Contents/Developer
export IOS_CACHE_ID=xcode26.2-intel-ios16-plain-v1
export APP_VARIANT=development
export APP_BUNDLE_ID=${APP_BUNDLE_ID:-io.github.acielski.orcaslicer.dev}
export APP_ENABLE_WIDGETS=0
export APP_ENABLE_MEMORY_ENTITLEMENTS=0
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
cd "$root"
for tool in gh node pnpm pod xcodebuild; do
    command -v "$tool" >/dev/null || { echo "Missing prerequisite: $tool" >&2; exit 1; }
done
node -e 'if (process.versions.node.split(".")[0] !== "22") throw Error("Node 22 required")'
test "$(pnpm --version)" = 12.4.0 || { echo 'pnpm 12.4.0 required' >&2; exit 1; }
test "$(pod --version)" = 1.17.0 || { echo 'CocoaPods 1.17.0 required' >&2; exit 1; }
xcodebuild -version
if ! git diff --quiet HEAD -- CMakeLists.txt cmake deps deps_src src version.inc \
    scripts/build_ios_core.sh scripts/ios_core_identity.mjs .github/workflows/build_ios.yml; then
    echo 'Native inputs have local edits. Commit them and build a matching core first.' >&2
    exit 1
fi
dest=mobile/packages/orca-core/ios/OrcaCore.xcframework
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
gh run download "$1" --repo acielski/orcaslicer -n OrcaCore.xcframework -D "$temp/core"
node scripts/ios_core_identity.mjs verify "$temp/core"
rm -rf "$dest"
cp -R "$temp/core" "$dest"
# A stale optional Python framework must not be linked to this plain baseline.
rm -rf mobile/packages/orca-core/ios/Python.xcframework
cd mobile
pnpm install --frozen-lockfile
pnpm i18n
pnpm specs
git diff --exit-code -- packages/orca-core/nitrogen
cd apps/orca
pnpm exec expo prebuild --platform ios --clean
device=(--device)
if [ -n "${IOS_DEVICE_ID:-}" ]; then device+=("$IOS_DEVICE_ID"); fi
# Release embeds JavaScript, so the app does not depend on Metro or network access.
pnpm exec expo run:ios --configuration Release "${device[@]}"
