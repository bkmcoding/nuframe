import os
import pathlib
import sqlite3
import subprocess
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parent
SCRIPT = ROOT / "backup-gateway.sh"
CRED = "320aee17-934e-40e3-bcd7-0d2b6d49aa04.json"
PLISTS = (
    "com.nulaunchpad.comfyui-gateway.plist",
    "com.nulaunchpad.comfyui-tunnel.plist",
    "com.nulaunchpad.comfyui-healthcheck.plist",
    "com.nulaunchpad.logrotate.plist",
)


class BackupTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.home = pathlib.Path(self.temp.name)
        self.live = (
            self.home / "Library/Application Support/NuLaunchpad/comfyui-gateway"
        )
        (self.live / "bin").mkdir(parents=True)
        (self.live / "backups").mkdir()
        support = self.home / "Library/Application Support/NuLaunchpad"
        (support / "scripts").mkdir(parents=True)
        (self.home / "Library/LaunchAgents").mkdir(parents=True)
        (self.home / ".cloudflared").mkdir()
        (self.live / "bin/gateway").write_bytes(b"gateway-binary")
        for name in ("gateway.env", "control.key", "monitor.env", "comfyui-tunnel.yml"):
            (self.live / name).write_text("value\n", encoding="utf-8")
        (self.live / "check-health.sh").write_text("#!/bin/sh\n", encoding="utf-8")
        (support / "scripts/rotate-launchd-logs.sh").write_text(
            "#!/bin/sh\n", encoding="utf-8"
        )
        database = sqlite3.connect(self.live / "gateway.sqlite")
        database.execute("create table keys (id text)")
        database.commit()
        database.close()
        (self.home / ".cloudflared" / CRED).write_text("{}\n", encoding="utf-8")
        for name in PLISTS:
            (self.home / "Library/LaunchAgents" / name).write_text(
                "<plist/>\n", encoding="utf-8"
            )

    def tearDown(self):
        self.temp.cleanup()

    def run_backup(self):
        env = dict(os.environ, HOME=str(self.home))
        return subprocess.run(
            ["/bin/sh", str(SCRIPT)], env=env, capture_output=True, text=True, timeout=60
        )

    def backups(self):
        return sorted(p for p in (self.live / "backups").iterdir() if p.is_dir())

    def test_backup_holds_every_file_and_stays_private(self):
        result = self.run_backup()
        self.assertEqual(result.returncode, 0, result.stderr)
        created = self.backups()
        self.assertEqual(len(created), 1)
        backup = created[0]
        self.assertEqual(backup.stat().st_mode & 0o777, 0o700)
        names = sorted(p.name for p in backup.iterdir())
        self.assertEqual(len(names), 15)
        for name in names:
            self.assertEqual((backup / name).stat().st_mode & 0o777, 0o600, name)
        copied = sqlite3.connect(backup / "gateway.sqlite")
        tables = copied.execute("select name from sqlite_master").fetchall()
        copied.close()
        self.assertEqual(tables, [("keys",)])
        self.assertIn("HEALTHCHECK_PING_URL", (backup / "MANIFEST.txt").read_text())
        self.assertIn("bin/gateway", (backup / "RESTORE.md").read_text())

    def test_keeps_the_newest_four(self):
        for day in range(1, 6):
            (self.live / "backups" / f"2025010{day}-000000").mkdir()
        result = self.run_backup()
        self.assertEqual(result.returncode, 0, result.stderr)
        names = [p.name for p in self.backups()]
        self.assertEqual(len(names), 4)
        self.assertNotIn("20250101-000000", names)
        self.assertNotIn("20250102-000000", names)

    def test_missing_source_stops_before_writing(self):
        (self.home / ".cloudflared" / CRED).unlink()
        result = self.run_backup()
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(self.backups(), [])


if __name__ == "__main__":
    unittest.main()
