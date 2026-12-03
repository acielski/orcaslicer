// SPDX-License-Identifier: AGPL-3.0-or-later
// Static guard for the stock U1 0.4 mm baseline. Run: node scripts/check_u1_profiles.mjs
// This is intentionally NOT a G-code, native build, or printer safety certification.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const files = {
  "manifest": "resources/profiles/Snapmaker.json",
  "model": "resources/profiles/Snapmaker/machine/Snapmaker U1.json",
  "parent": "resources/profiles/Snapmaker/machine/fdm_U1.json",
  "machine": "resources/profiles/Snapmaker/machine/Snapmaker U1 (0.4 nozzle).json",
  "process": "resources/profiles/Snapmaker/process/0.20 Standard @Snapmaker U1 (0.4 nozzle).json",
  "filament": "resources/profiles/Snapmaker/filament/Snapmaker PLA Basic @U1.json"
};
function validateU1({manifest, model, parent, machine, process, filament}) {
  const errors = [];
  const require = (condition, message) => { if (!condition) errors.push(message); };
  const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const name = "Snapmaker U1 (0.4 nozzle)";
  const listed = (key, file, path) => (manifest[key] ?? []).some(entry => entry.name === file && entry.sub_path === path);
  require(listed("machine_model_list", "Snapmaker U1", "machine/Snapmaker U1.json"), "U1 model is absent from vendor manifest");
  require(listed("machine_list", name, `machine/${name}.json`), "U1 0.4 machine is absent from vendor manifest");
  require(listed("machine_list", "fdm_U1", "machine/fdm_U1.json"), "U1 parent is absent from vendor manifest");
  require(listed("process_list", process.name, `process/${process.name}.json`), "Default process is absent from vendor manifest");
  require(listed("filament_list", filament.name, `filament/${filament.name}.json`), "Baseline PLA is absent from vendor manifest");
  require(model.name === "Snapmaker U1" && machine.printer_model === model.name && machine.name === name && machine.inherits === parent.name, "Machine/model/parent identity mismatch");
  require(equal(machine.nozzle_diameter, ["0.4", "0.4", "0.4", "0.4"]), "Expected four 0.4 mm physical nozzles");
  const ids = parent.printer_extruder_id ?? [];
  require(equal(ids, ["1","1","2","2","3","3","4","4"]), "Expected four physical tool IDs with two variants each");
  const variants = parent.printer_extruder_variant ?? [];
  require(equal(variants, Array.from({length: 4}, () => ["Direct Drive Standard","Direct Drive High Flow"]).flat()), "Extrusion variants changed; review mapping");
  require(String(parent.single_extruder_multi_material) === "0", "U1 must not be treated as single-extruder multi-material");
  require(parent.gcode_flavor === "klipper", "G-code flavor changed; review firmware compatibility");
  require(equal(machine.printable_area, ["0.5x1","270.5x1","270.5x271","0.5x271"]), "Stock offset build polygon changed; review bounds");
  require(Number(machine.printable_height) >= 270 && Number(machine.printable_height) < 271, "Unexpected Z envelope");
  require(machine.default_print_profile === "0.20 Standard @Snapmaker U1 (0.4 nozzle)" && process.name === machine.default_print_profile && (process.compatible_printers ?? []).includes(name), "Default process is incompatible or missing");
  require(filament.name === "Snapmaker PLA Basic @U1" && (filament.compatible_printers ?? []).includes(name) && (filament.filament_type ?? []).includes("PLA"), "Baseline PLA preset is incompatible or missing");
  return errors;
}

const profiles = Object.fromEntries(Object.entries(files).map(([key, path]) => [
  key, JSON.parse(readFileSync(new URL("../" + path, import.meta.url), "utf8"))
]));
const errors = validateU1(profiles);
if (errors.length) {
  for (const error of errors) console.error("FAIL: " + error);
  process.exitCode = 1;
} else {
  // Verify the guard rejects foreseeable mapping and profile regressions.
  assert.ok(validateU1({ ...profiles, parent: { ...profiles.parent, printer_extruder_id: ["1","2","3","4","5","6","7","8"] } }).length);
  assert.ok(validateU1({ ...profiles, machine: { ...profiles.machine, printable_area: ["0x0","270x0","270x270","0x270"] } }).length);
  assert.ok(validateU1({ ...profiles, filament: { ...profiles.filament, compatible_printers: [] } }).length);
  console.log("PASS: U1 0.4 mm profile baseline and three negative controls");
}
