import os
import pathlib
import plistlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parent
LAUNCHD = ROOT / "launchd"


class LaunchdTests(unittest.TestCase):
    def load(self, name):
        with (LAUNCHD / name).open("rb") as stream:
            return plistlib.load(stream)

    def test_healthcheck_agent(self):
        plist = self.load("com.nulaunchpad.comfyui-healthcheck.plist")
        self.assertEqual(plist["Label"], "com.nulaunchpad.comfyui-healthcheck")
        self.assertEqual(plist["StartInterval"], 300)
        self.assertTrue(plist["RunAtLoad"])
        self.assertEqual(plist["ProgramArguments"][0], "/bin/sh")
        self.assertIn("__HOME__", plist["ProgramArguments"][1])
        self.assertIn("check-health.sh", plist["ProgramArguments"][1])

    def test_logrotate_agent(self):
        plist = self.load("com.nulaunchpad.logrotate.plist")
        self.assertEqual(plist["Label"], "com.nulaunchpad.logrotate")
        self.assertEqual(plist["StartInterval"], 900)
        self.assertTrue(plist["RunAtLoad"])
        self.assertIn("rotate-launchd-logs.sh", plist["ProgramArguments"][1])
        self.assertIn("Caddy", (LAUNCHD / "README.md").read_text(encoding="utf-8"))

    def test_backup_agent(self):
        plist = self.load("com.nulaunchpad.gateway-backup.plist")
        self.assertEqual(plist["Label"], "com.nulaunchpad.gateway-backup")
        self.assertEqual(plist["StartCalendarInterval"]["Weekday"], 0)
        self.assertIn("backup-gateway.sh", plist["ProgramArguments"][1])
        installer = (LAUNCHD / "install-launchd.sh").read_text(encoding="utf-8")
        self.assertIn("backup-gateway.sh", installer)
        self.assertIn("com.nulaunchpad.gateway-backup", installer)

    def test_installer_keeps_the_heartbeat_url(self):
        installer = (LAUNCHD / "install-launchd.sh").read_text(encoding="utf-8")
        self.assertIn("EnvironmentVariables:HEALTHCHECK_PING_URL", installer)
        self.assertIn("/usr/libexec/PlistBuddy", installer)

    def test_tracked_plists_hold_no_secrets(self):
        for name in (
            "com.nulaunchpad.comfyui-healthcheck.plist",
            "com.nulaunchpad.logrotate.plist",
        ):
            text = (LAUNCHD / name).read_text(encoding="utf-8")
            self.assertNotIn("HEALTHCHECK_PING_URL", text)

    def test_installer_and_scripts_are_executable(self):
        for name in ("install-launchd.sh", "rotate-launchd-logs.sh"):
            self.assertTrue(os.access(LAUNCHD / name, os.X_OK), name)
        installer = (LAUNCHD / "install-launchd.sh").read_text(encoding="utf-8")
        self.assertIn("launchctl bootstrap", installer)
        self.assertIn("sed", installer)
        self.assertIn("__HOME__", installer)


if __name__ == "__main__":
    unittest.main()
