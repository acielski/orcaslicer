# Mobile Slicer — U1-first development plan

Status: development foundation; no iOS build or physical print validated yet.
Implementation evidence and local signing instructions: [iPhone development builds](ios-development-build.md).
Working name: Mobile Slicer. Upstream: https://github.com/angelo-hub/orcaslicer and https://github.com/OrcaSlicer/OrcaSlicer.

## Architecture
Retain Expo/React Native in mobile/apps/orca, Nitro bridge and Metal renderer in mobile/packages/orca-core, C++ facade in src/mobile/core, and libslic3r. Reuse existing profiles and CI. Do not rewrite the core or desktop UI. Preserve upstream notices and AGPL-3.0-or-later obligations; review App Store terms before distribution.

## Branches
- main: untouched upstream baseline until reviewed release changes.
- develop: integration branch.
- feature/u1-support: U1 validation and printer-specific fixes, created from develop.
- Future branches: mobile-ui, multicolor, business-tools only when needed.

## M0 — Reproducible iOS baseline
- Enable Actions on this fork if disabled. Inspect inherited workflows before running release or sync jobs; do not reuse upstream signing secrets or publish under upstream identity.
- Run Mobile app checks on develop; resolve lint, typecheck, unit tests, generated bridge issues.
- Run Build iOS core on develop (device and simulator), record commit and artifact checksum. Verify runner/Xcode availability. Follow mobile/README.md; reconcile pnpm version with mobile/package.json.
- Build and install development app using macOS/Xcode and own signing identity. Verify actual device launch and local STL import.
- Record results, not just workflow success. No release until licensing and signing are reviewed.

## M1 — Snapmaker U1 offline slicing
- Locate and inspect shipped U1 machine, process and filament presets; preserve inherited start/end and tool-change G-code.
- Validate 270 x 270 x 270 mm build envelope and four independent physical toolheads against the exact printer and firmware.
- Initial fixture: 20 mm cube, one PLA tool, stock profile. Slice offline, preview layers and export G-code to Files. Compare with same engine/profile on desktop; inspect boundaries, temperatures, homing, tool selection, extrusion and end sequence.
- Next fixture: four separately assigned objects, one per tool, and a four-color 3MF. Validate tool mapping, purge/prime and collision avoidance; do not assume painted multimaterial works.
- Test PETG separately with stock safe settings. No direct print or hardware movement without user confirmation after review.
- Acceptance: successful iPhone local slice, readable preview, safe validated output, physical test approved by owner.

## M2 — Mobile usability and multicolor
- Touch-first Prepare / Preview / Device workflow; iPhone and iPad layouts.
- Reliable 3MF material assignments, tool mapping, color painting only after core capability verified.
- Regression tests for imported projects, duplicate/arrange, plate bounds and settings persistence.

## M3 — Printer integration
Verify U1 firmware API, authentication, upload and monitoring capabilities; Moonraker compatibility is a hypothesis until tested. Start with export-only. Later add local discovery/manual IP, explicit send/start confirmation, read-only status, camera and pause/resume/cancel. Never send credentials to logs or expose printer publicly.

## M4 — Production tools
Batch arrangement, material-cost estimator, saved jobs, local product library and order queue. Keep offline-first; no required cloud account.

## M5 — Distribution
Own bundle ID and assets, signing, TestFlight, license and source-distribution review, privacy disclosures and release checks.

## Definition of done
Each change includes tests or documented manual validation, no unrelated upstream changes, and clear reproduction steps. Keep actual hardware and iOS validation status explicit.
