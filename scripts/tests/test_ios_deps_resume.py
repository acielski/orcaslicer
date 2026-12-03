# SPDX-License-Identifier: AGPL-3.0-or-later
"""Exercise the iOS driver's dependency-cache resume with a real Ninja superbuild.

Requires CMake and Ninja, but no Xcode, compiler, network, or slicing-engine build.
Run: python3 -m unittest scripts.tests.test_ios_deps_resume -v
"""

import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest


@unittest.skipUnless(shutil.which("cmake") and shutil.which("ninja"), "CMake and Ninja required")
class IOSDepsResumeTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        scripts = self.root / "scripts"
        scripts.mkdir()
        shutil.copyfile(Path(__file__).resolve().parents[1] / "build_ios_core.sh",
                        scripts / "build_ios_core.sh")
        deps = self.root / "deps"
        deps.mkdir()
        (deps / "CMakeLists.txt").write_text('''
cmake_minimum_required(VERSION 3.20)
project(ResumeFixture LANGUAGES NONE)
include(ExternalProject)
ExternalProject_Add(dep_Probe
    DOWNLOAD_COMMAND "${CMAKE_COMMAND}" -E make_directory <SOURCE_DIR>
    CONFIGURE_COMMAND "${CMAKE_COMMAND}" -E touch <SOURCE_DIR>/configured
    BUILD_COMMAND "${CMAKE_COMMAND}" -E touch <BINARY_DIR>/built
    INSTALL_COMMAND "${CMAKE_COMMAND}" -E make_directory <INSTALL_DIR>
)
add_custom_target(deps DEPENDS dep_Probe)
''')
        self.build = deps / "build/ios-device"
        self.run_command(["cmake", "-S", str(deps), "-B", str(self.build), "-G", "Ninja"])
        self.run_command(["cmake", "--build", str(self.build), "--target", "deps"])
        self.prefix = self.build / "dep_Probe-prefix"
        # Only platform admission is stubbed: CMake and Ninja execute real commands.
        tools = self.root / "tools"
        tools.mkdir()
        for name, body in {
            "uname": 'if [ "$1" = "-s" ]; then echo Darwin; else echo arm64; fi',
            "xcode-select": "exit 0",
        }.items():
            path = tools / name
            path.write_text("#!/bin/sh\n" + body + "\n")
            path.chmod(0o755)
        self.env = dict(os.environ, PATH=str(tools) + os.pathsep + os.environ["PATH"])

    def run_command(self, command, **kwargs):
        result = subprocess.run(command, text=True, stdout=subprocess.PIPE,
                                stderr=subprocess.STDOUT, **kwargs)
        self.assertEqual(result.returncode, 0, result.stdout)
        return result.stdout

    def resume(self):
        return self.run_command(["bash", str(self.root / "scripts/build_ios_core.sh"),
                                 "-d", "-b", "-r"], env=self.env)

    def test_restored_stamps_with_pending_step_rebuild_missing_sources(self):
        # CI retains stamps but not sources/build trees. An unfinished configure
        # step must restart from download rather than enter a nonexistent directory.
        shutil.rmtree(self.prefix / "src/dep_Probe")
        shutil.rmtree(self.prefix / "src/dep_Probe-build")
        (self.prefix / "src/dep_Probe-stamp/dep_Probe-configure").unlink()
        output = self.resume()
        self.assertIn("Rebuilding dep_Probe from scratch", output)
        self.assertTrue((self.prefix / "src/dep_Probe/configured").is_file())
        self.assertTrue((self.prefix / "src/dep_Probe-build/built").is_file())

    def test_completed_dependency_is_reused_without_sources(self):
        shutil.rmtree(self.prefix / "src/dep_Probe")
        shutil.rmtree(self.prefix / "src/dep_Probe-build")
        output = self.resume()
        self.assertIn("Every dependency is up to date.", output)
        self.assertFalse((self.prefix / "src/dep_Probe").exists())


if __name__ == "__main__":
    unittest.main()
