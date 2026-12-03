# iPhone development builds

The development pipeline retains Expo/React Native, Nitro, the Metal viewport, the
C++ mobile facade and libslic3r. It compiles a standalone Release app with embedded
JavaScript. Signing and installation use the owner's Apple ID on a local Mac.
Nothing in this pipeline publishes a release, uploads to Apple, or contacts a printer.

## GitHub Actions

`Mobile iOS development` runs on relevant pushes to `develop` and
`feature/u1-support`, or manually. It checks U1 profiles and core identity tests,
searches the last 100 completed core/development runs for a compatible artifact,
and builds the core only when none is available. A manual `core-run` pins an
existing run; an incompatible or expired explicit selection fails rather than
silently substituting another core. `rebuild-core` bypasses artifact reuse.
GitHub may not offer manual dispatch until the new workflow definition exists on
the default branch; feature-branch pushes are the initial entry point. Do not merge
untested changes merely to enable the manual button.

The reusable `Build iOS core` workflow builds arm64 devices and x86_64 simulators
on `macos-15-intel`, explicitly selecting Xcode 26.2. The app uses the same runner
and Xcode, Node 22, locked pnpm 12.4.0 dependencies and CocoaPods 1.17.0. The runner
image is maintained by GitHub, so this is a repeatable source/toolchain procedure,
not a claim of byte-identical outputs. `Podfile.lock` is retained with each app
artifact to record CocoaPods' actual resolution.

`OrcaCore.xcframework` includes `core-build.json`: source commit, run, native input
fingerprint, Xcode version, configuration identity and SHA-256 hashes. Reuse
requires identical committed native inputs, build configuration and file hashes.
App-only and profile edits reuse the core; native source/dependency/toolchain edits
invalidate it. Missing, expired or older artifacts without this metadata rebuild.
Dependency and compiler caches are separated by toolchain, host architecture,
deployment target, Python mode and slice. Incomplete dependencies resume from their
download step; completed dependencies keep their installed prefix.

The app artifact contains an **unsigned** `.app.zip`, app commit, core metadata,
`Podfile.lock`, checksum and build log. An unsigned compilation pass does not prove
installation or slicing. The core targets iOS 16.0; the generated Expo app currently
requires iOS 16.4. The simulator slice runs on Intel simulators; Apple Silicon
simulator builds require a separate arm64 simulator core. Device builds work on
either Mac architecture.

## Install on the owner's iPhone

On a Mac, install Xcode 26.2 (including its iOS platform), Node 22, pnpm 12.4.0,
CocoaPods 1.17.0 and GitHub CLI. Sign into Xcode with your own Apple ID and into
`gh` with access to this repository. Connect and trust the iPhone, enable Developer
Mode on the phone, and let Xcode prepare it. Its iOS version must be supported by
the selected Xcode and meet the app's iOS 16.4 minimum.

Check out the exact tested app commit on `feature/u1-support`, and copy the run ID
containing the compatible `OrcaCore.xcframework` artifact from Actions. A development
run that reused a core names its original run in the summary. From the repo root:

```sh
export APPLE_TEAM_ID=YOURTEAMID
# Use a unique identifier your team can provision if the default is unavailable.
export APP_BUNDLE_ID=io.github.acielski.orcaslicer.dev
./scripts/ios_development_install.sh CORE_RUN_ID
```

Replace both placeholders with your own team ID and actual run ID. Optionally set
`IOS_DEVICE_ID` to a connected device UDID; otherwise Expo offers a device picker.
The script checks the core before copying it, installs locked JS dependencies,
generates catalogs/bridge code, prebuilds iOS, and runs a **Release** configuration
on the phone. Expo/Xcode create the local development signature. Do not send Apple
certificates, passwords or keys to chat or commit them. Free Personal Teams need
periodic re-signing and cannot provision App Groups; this baseline therefore omits
the widget extension and optional increased-memory entitlements. Large-model memory
behavior must be evaluated separately.

If provisioning needs attention, open
`mobile/apps/orca/ios/OrcaSlicer.xcworkspace` in Xcode, select the app target and your
own team under Signing & Capabilities, enable automatic signing, and choose the
connected iPhone. Keep `APP_BUNDLE_ID`, `APPLE_TEAM_ID`, `APP_ENABLE_WIDGETS=0` and
`APP_ENABLE_MEMORY_ENTITLEMENTS=0` in the build environment when regenerating the
project. Release embeds the JS bundle; Metro is not required after installation.

Record the app/core commits, core run, device/iOS, signing outcome and launch result
in [U1 validation](u1-validation.md). Then import the smoke cube and test local
slice/preview/export with networking disabled. Printer profiles are **not bundled**
yet: first use currently downloads them from upstream `OrcaSlicer/main`; this is a
fresh-install offline limitation and a reproducibility risk. Record the downloaded
profile revision or use identical desktop-exported presets for comparison. Do not
treat offline slicing, 3MF mapping, multicolor or printer connectivity as validated
until the device checks pass.

## Verified investigation results (2026-12-03)

| Check | Result |
| --- | --- |
| PR #6 at `653082f64` | Draft against `develop`; four baseline commits reviewed, no engine changes |
| [Existing Mobile app checks](https://github.com/acielski/orcaslicer/actions/runs/47093374091) | All four jobs passed |
| [Updated PR Mobile app checks](https://github.com/acielski/orcaslicer/actions/runs/47103841084) at `240cc5d27` | All four jobs passed on the Actions Node 22 toolchain |
| [Existing core run](https://github.com/acielski/orcaslicer/actions/runs/47096687425) | Failed before compilation: both hosted arm64 runners unallocated; capacity annotations |
| U1 profile checker | Pass, including three negative controls |
| Mobile dependencies/checks after fixes | Locked install, 64 tests, types, lint (existing warnings), formatting, bridge regeneration pass |
| Expo iOS prebuild on Linux | Pass without Pods; own identity, no inherited team/widget, empty optional entitlements |
| Core artifact identity/checksum tests | 30 pass |
| Dependency cache integration tests | Two pass with real CMake/Ninja; pending-step regression reproduced before fix |
| Workflow validation | actionlint 1.7.11 passes both iOS workflows; shell syntax and whitespace checks pass |
| Full vendor profile smoke | Fails on 24 existing missing assets across other vendors; no Snapmaker errors |
| Native facade/Catch2 suites | Not run: no host dependency prefix; engine not rebuilt merely to run unrelated suites |
| Xcode compilation, signing, install, launch and slice | Pending macOS Actions and physical iPhone validation |

Local JS tests used Linux/Node 24.22.3 and pinned pnpm 12.4.0 (initial installation
and no-Pods prebuild used the environment's pnpm 11.25.0). Actions independently
passed the updated app checks with Node 22 and the package-manager pin.
[iOS development run 47103831250](https://github.com/acielski/orcaslicer/actions/runs/47103831250)
passed its U1/core identity gate and acquired both Intel macOS runners; native jobs
were in progress at this update. No core artifact checksum or device pass exists
yet. The separate [develop baseline check](https://github.com/acielski/orcaslicer/actions/runs/47104145631)
passed typecheck, unit tests and lint/format; its PR-only commit job was correctly
skipped. That branch was not changed.

The inherited release workflow selects the newest successful core globally and
uses `codesign --sign -` for a re-signable IPA. It is not the development install
path. App Store Connect and AltStore workflows remain outside this assignment;
they must not be run as a substitute for local development signing.
