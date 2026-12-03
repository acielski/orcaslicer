# U1 baseline acceptance checklist

Status: static U1 profile guard passes (2026-12-03); native/device slicing not run. Build audit and reproducible commands: [iPhone development builds](ios-development-build.md). Fixture: [20 mm cube](fixtures/u1-smoke-cube.stl), ASCII STL, 12 outward-facing triangles, millimeters assumed.

## Build (M0)
- [x] Enable fork Actions and review workflows before use (existing Mobile app checks passed; inherited release/signing paths audited).
- [x] Run Mobile app checks on develop ([run 47104145631](https://github.com/acielski/orcaslicer/actions/runs/47104145631): types, unit tests, lint/format passed; PR-only commit check correctly skipped).
- [ ] Run Build iOS core on develop and record artifact/commit.
- [ ] Install own signed development build on iPhone; record iOS/device and app commit.
- [ ] Launch, load Snapmaker profiles once, then disable network and confirm local import/slice/export.

## Presets (M1)

Run `node scripts/check_u1_profiles.mjs` from the repository root before slicing. This static regression guard checks vendor registration, physical tool/variant mapping, build envelope, default process and PLA compatibility; three negative controls verify detection of incorrect tool counts, bed origin and incompatible filament. A pass does not validate the native app or generated G-code.

Verified source: resources/profiles/Snapmaker.json; machine/Snapmaker U1 (0.4 nozzle).json inherits fdm_U1. Profile declares four 0.4 mm nozzles; area corners (0.5,1) to (270.5,271); height 270.05 mm. Preserve these offsets rather than replacing with a generic origin. Default process: 0.20 Standard @Snapmaker U1 (0.4 nozzle). Stock host_type is octoprint; inspect firmware and both supported transport adapters before assuming compatibility. Start with manual export.

- [ ] Confirm actual nozzle sizes and loaded filament.
- [ ] Import cube, verify size and center it on plate.
- [ ] Select stock U1 0.4 nozzle preset, default process, matching PLA preset and one tool.
- [ ] Slice, preview layers, export G-code, record time/memory/errors.
- [ ] Repeat on desktop with identical engine and preset versions; review G-code start/end, homing, bounds, tool selection, temperatures, extrusion, and layer heights. Do not require byte-identical metadata.
- [ ] Owner reviews and approves before sending any file to real printer.
- [ ] Physically print only after review; record result.
- [ ] Duplicate fixture to four objects and assign different tools. Verify selected physical tools, safe transitions, preview and exported G-code. Repeat with a multicolor 3MF.
- [ ] Test PETG with its actual matching preset after PLA.

## Results template
Date / commit / iOS / firmware / profile versions / device / fixture / tool mapping / slice outcome / preview outcome / G-code review / physical outcome / notes.

Do not claim a pass without evidence. Printer connectivity and color painting are separate milestones.
