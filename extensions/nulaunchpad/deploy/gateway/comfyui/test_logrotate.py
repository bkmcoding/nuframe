import pathlib
import subprocess
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parent
SCRIPT = ROOT / "launchd" / "rotate-launchd-logs.sh"


class LogrotateTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = pathlib.Path(self.temp.name)
        self.log_dir = self.root / "logs"
        self.log_dir.mkdir()
        self.caddy = self.root / "caddy.log"
        self.script = self.root / "rotate.sh"
        text = SCRIPT.read_text(encoding="utf-8")
        text = text.replace(
            'LOG_DIR="$HOME/Library/Logs/NuLaunchPad"', f'LOG_DIR="{self.log_dir}"'
        )
        text = text.replace(
            'CADDY_LOG="$HOME/Library/Application Support/NuLaunchpad/gateway/caddy.log"',
            f'CADDY_LOG="{self.caddy}"',
        )
        self.script.write_text(text, encoding="utf-8")

    def tearDown(self):
        self.temp.cleanup()

    def run_rotation(self):
        result = subprocess.run(
            ["/bin/sh", str(self.script)], capture_output=True, text=True, timeout=30
        )
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_retains_five_archives(self):
        log = self.log_dir / "comfyui-gateway.log"
        for _ in range(7):
            log.write_bytes(b"x" * (3 * 1024 * 1024))
            self.run_rotation()
        archives = sorted(self.log_dir.glob("comfyui-gateway.log.*.gz"))
        self.assertEqual(len(archives), 5)
        self.assertEqual(log.stat().st_size, 0)
        self.assertTrue((self.log_dir / "logrotate.status").exists())

    def test_copy_and_truncate_keeps_the_inode(self):
        log = self.log_dir / "comfyui-gateway.log"
        log.write_bytes(b"x" * (3 * 1024 * 1024))
        before = log.stat().st_ino
        self.run_rotation()
        self.assertEqual(log.stat().st_ino, before)
        self.assertEqual(log.stat().st_size, 0)

    def test_rotation_runs_without_a_caddy_log(self):
        log = self.log_dir / "comfyui-gateway.log"
        log.write_bytes(b"x" * (3 * 1024 * 1024))
        self.assertFalse(self.caddy.exists())
        self.run_rotation()
        self.assertTrue(pathlib.Path(str(log) + ".1.gz").exists())
        self.assertEqual(log.stat().st_size, 0)

    def test_caddy_log_is_rotated_and_private(self):
        self.caddy.write_bytes(b"y" * (3 * 1024 * 1024))
        self.caddy.chmod(0o644)
        self.run_rotation()
        archive = pathlib.Path(str(self.caddy) + ".1.gz")
        self.assertTrue(archive.exists())
        self.assertEqual(self.caddy.stat().st_size, 0)
        self.assertEqual(self.caddy.stat().st_mode & 0o777, 0o600)
        self.assertEqual(archive.stat().st_mode & 0o777, 0o600)


if __name__ == "__main__":
    unittest.main()
