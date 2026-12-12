import json
import os
import pathlib
import subprocess
import tempfile
import threading
import unittest
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = pathlib.Path(__file__).resolve().parent
SCRIPT = ROOT / "healthcheck.sh"
CONTROL_TOKEN = "gwk_healthcheck_test"


class MockGateway(BaseHTTPRequestHandler):
    state = {}

    def log_message(self, *_args):
        return

    def _json(self, status, body):
        payload = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self):
        state = self.server.state
        if self.path == "/health":
            if state["health_ok"]:
                self._json(200, {"ok": True, "service": "test"})
            else:
                self._json(503, {"ok": False})
            return
        if self.path == "/ping":
            state["pings"] += 1
            self._json(200, {"pong": True})
            return
        if self.headers.get("Authorization") != f"Bearer {CONTROL_TOKEN}":
            self._json(401, {"error": "unauthorized"})
            return
        if self.path == "/v1/keys":
            self._json(200, {"keys": state["keys"]})
            return
        if self.path == "/v1/control/status":
            self._json(200, {"server": {"reachable": state["reachable"]}})
            return
        self._json(404, {"error": "not found"})


class HealthcheckTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = pathlib.Path(self.temp.name)
        self.log = self.root / "health.log"
        self.state_dir = self.root / "state"
        self.key_file = self.root / "control.key"
        self.key_file.write_text(CONTROL_TOKEN + "\n", encoding="utf-8")
        self.cf_env = self.root / "cloudflare.env"
        self.cf_env.write_text("CF_TOKEN_EXPIRES=2099-01-01\n", encoding="utf-8")
        self.osascript = self.root / "osascript"
        self.osascript.write_text("#!/bin/sh\nexit 1\n", encoding="utf-8")
        self.osascript.chmod(0o700)

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), MockGateway)
        self.server.state = {
            "health_ok": True,
            "reachable": True,
            "pings": 0,
            "keys": [
                {
                    "id": "key_far",
                    "name": "far",
                    "expires_at": (datetime.now(timezone.utc) + timedelta(days=30)).isoformat(),
                    "revoked_at": None,
                }
            ],
        }
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.temp.cleanup()

    def base_url(self):
        return f"http://127.0.0.1:{self.server.server_port}"

    def run_check(self, notify="0", osascript=None, ping_url=""):
        env = os.environ.copy()
        env.update(
            {
                "HEALTH_BASE_URL": self.base_url(),
                "GATEWAY_CONTROL_KEY_FILE": str(self.key_file),
                "HEALTH_LOG": str(self.log),
                "HEALTH_STATE_DIR": str(self.state_dir),
                "HEALTH_NOTIFY": notify,
                "CF_TOKEN_ENV": str(self.cf_env),
                "OSASCRIPT": str(osascript or self.osascript),
                "HEALTHCHECK_PING_URL": ping_url,
            }
        )
        result = subprocess.run(
            ["/bin/sh", str(SCRIPT)],
            env=env,
            capture_output=True,
            text=True,
            timeout=30,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        return result

    def log_text(self):
        return self.log.read_text(encoding="utf-8") if self.log.exists() else ""

    def test_healthy_path_writes_no_alerts(self):
        self.run_check()
        self.assertNotIn("ALERT", self.log_text())
        self.assertEqual(list(self.state_dir.iterdir()), [])
        self.assertFalse(self.log_text())

    def test_upstream_down_is_alerted_and_cleared(self):
        self.server.state["reachable"] = False
        self.run_check()
        self.assertIn("ComfyUI upstream", self.log_text())
        self.assertTrue((self.state_dir / "upstream").exists())

        self.server.state["reachable"] = True
        self.run_check()
        self.assertFalse((self.state_dir / "upstream").exists())

    def test_key_expiry_is_alerted(self):
        self.server.state["keys"][0]["expires_at"] = (
            datetime.now(timezone.utc) + timedelta(days=2)
        ).isoformat()
        self.run_check()
        self.assertIn("expires", self.log_text())
        self.assertTrue((self.state_dir / "keys").exists())

    def test_cloudflare_token_expiry_is_alerted(self):
        expires = (datetime.now(timezone.utc) + timedelta(days=2)).strftime("%Y-%m-%d")
        self.cf_env.write_text(f"CF_TOKEN_EXPIRES={expires}\n", encoding="utf-8")
        self.run_check()
        self.assertIn("Cloudflare token", self.log_text())
        self.assertTrue((self.state_dir / "cloudflare-token").exists())

    def test_heartbeat_is_sent_when_every_check_passes(self):
        self.run_check(ping_url=f"{self.base_url()}/ping")
        self.assertEqual(self.server.state["pings"], 1)

    def test_heartbeat_stops_when_the_upstream_is_down(self):
        self.server.state["reachable"] = False
        self.run_check(ping_url=f"{self.base_url()}/ping")
        self.assertEqual(self.server.state["pings"], 0)

    def test_heartbeat_survives_a_key_expiry_warning(self):
        self.server.state["keys"][0]["expires_at"] = (
            datetime.now(timezone.utc) + timedelta(days=2)
        ).isoformat()
        self.run_check(ping_url=f"{self.base_url()}/ping")
        self.assertEqual(self.server.state["pings"], 1)

    def test_heartbeat_stops_when_the_health_route_fails(self):
        self.server.state["health_ok"] = False
        self.run_check(ping_url=f"{self.base_url()}/ping")
        self.assertEqual(self.server.state["pings"], 0)

    def test_failed_notification_is_retried(self):
        self.server.state["health_ok"] = False
        self.run_check(notify="1", osascript=self.osascript)
        self.assertFalse((self.state_dir / "health").exists())

        success = self.root / "osascript-ok"
        success.write_text("#!/bin/sh\nexit 0\n", encoding="utf-8")
        success.chmod(0o700)
        self.run_check(notify="1", osascript=success)
        self.assertTrue((self.state_dir / "health").exists())


if __name__ == "__main__":
    unittest.main()
