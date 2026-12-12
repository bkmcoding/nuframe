import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent


class GatewayContractTest(unittest.TestCase):
    def test_tunnel_routes_the_gateway_and_the_bot_host(self):
        config = (ROOT / "cloudflared.example.yml").read_text(encoding="utf-8")
        self.assertIn("hostname: comfy-api.bkmcoding.com", config)
        self.assertIn("service: http://127.0.0.1:8190", config)
        self.assertIn("hostname: comfy-bot.bkmcoding.com", config)
        self.assertIn("service: http://127.0.0.1:18082", config)
        self.assertNotIn("8188", config)

    def test_bot_allowlist_and_rate_limits_are_narrow(self):
        caddy = (ROOT / "bot-access" / "Caddyfile.site").read_text(encoding="utf-8")
        self.assertIn("bind 127.0.0.1", caddy)
        self.assertIn("respond 404", caddy)
        for text in [
            "@bot_read",
            "@bot_prompt",
            "@bot_upload",
            "@bot_free",
            "method GET",
            "method POST",
            "rate_limit",
            "zone bot_prompt",
            "events 4",
        ]:
            self.assertIn(text, caddy)
        self.assertNotIn("@bot path", caddy)
        self.assertNotIn("method DELETE", caddy)
        for line in caddy.splitlines():
            if line.strip().startswith("path "):
                self.assertNotIn("/manager", line)
                self.assertNotIn("/ws", line)

    def test_bot_access_docs_cover_the_raw_surface_and_rotation(self):
        readme = (ROOT / "bot-access" / "README.md").read_text(encoding="utf-8")
        self.assertIn("raw ComfyUI", readme)
        self.assertIn("rotate", readme)
        self.assertIn("revoke", readme)
        self.assertIn("comfy-bot.bkmcoding.com", readme)
        self.assertIn("429", readme)
        self.assertIn("CF-Connecting-IP", readme)

    def test_readme_keeps_comfyui_private(self):
        readme = (ROOT / "README.md").read_text(encoding="utf-8")
        self.assertIn("127.0.0.1:8188", readme)
        self.assertIn("never published", readme)
        self.assertIn("Manager", readme)
        self.assertIn("No route for `/prompt`", readme)
        self.assertNotIn("/v1/uploads", readme)
        self.assertIn("4 MiB", readme)

    def test_readme_documents_the_real_key_and_job_api(self):
        readme = (ROOT / "README.md").read_text(encoding="utf-8")
        for route in [
            "/v1/control/status",
            "/v1/control/preflight",
            "/v1/control/load",
            "/v1/control/unload",
            "/v1/jobs",
            "/v1/jobs/{id}/output",
            "/v1/keys",
        ]:
            self.assertIn(route, readme)
        self.assertIn("gateway key create", readme)
        self.assertIn("go test ./...", readme)

    def test_example_env_lists_the_runtime_switches(self):
        env = (ROOT / "gateway.example.env").read_text(encoding="utf-8")
        for key in [
            "GATEWAY_LISTEN",
            "GATEWAY_ALLOW_PRIVATE_ORIGIN",
            "GATEWAY_IMAGE_CHECKPOINT",
            "GATEWAY_TLS_CERT",
            "GATEWAY_TLS_KEY",
            "GATEWAY_COMFYUI_TIMEOUT",
        ]:
            self.assertIn(key, env)
        self.assertNotIn("GATEWAY_KEY_PEPPER=local", env)
        self.assertIn("GATEWAY_LISTEN=127.0.0.1:8190", env)
        self.assertIn("COMFYUI_ORIGIN=http://127.0.0.1:8188", env)
        self.assertIn("GATEWAY_ALLOW_PRIVATE_ORIGIN=true", env)
        self.assertIn("upstream only", env)
        self.assertNotIn("GATEWAY_LISTEN=0.0.0.0", env)

    def test_relay_policy_names_only_the_gateway(self):
        relay = (ROOT / "relay.md").read_text(encoding="utf-8")
        self.assertIn("gateway is the only ComfyUI ingress", relay)
        self.assertIn("127.0.0.1:8190", relay)
        self.assertIn("Do not publish", relay)
        self.assertNotIn("nlp-comfy-relay:8188", relay)
        self.assertNotIn("uses the relay origin", relay)


if __name__ == "__main__":
    unittest.main()
