# ComfyUI relay policy

The gateway is the only ComfyUI ingress for general clients. The bot host is a
separate, Access-gated exception for `/bkmagine`. Every tracked tunnel or relay
reference resolves to the gateway listener, not to raw ComfyUI.

Rules:

- The gateway talks to ComfyUI at `http://127.0.0.1:8188` as its upstream. That
  address is not a tunnel, relay, or consumer target.
- The Cloudflare Tunnel forwards `comfy-api.bkmcoding.com` to
  `http://127.0.0.1:8190`. It also forwards `comfy-bot.bkmcoding.com` to Caddy
  on `127.0.0.1:18082` for the bot's `/bkmagine` calls; Access gates that host
  and Caddy allows only the bot's routes. Never add an ingress to `8188` or to
  a relay that forwards to `8188`.
- Do not publish ComfyUI or a relay on host `8188`. Do not add a LAN bind,
  router forward, or public hostname for raw ComfyUI.
- The Panel uses **Gateway bearer key** mode with the gateway origin and a
  control key. A direct private origin is only for local admin control; do not
  send it, or raw ComfyUI credentials, to remote clients.
- If a private relay is added for the gateway itself, forward it to the gateway
  listener `8190`, terminate TLS when a bearer key crosses the hop, and keep it
  on a private Docker network with no published `8188` port. Do not point it at
  ComfyUI.
- HTTP is accepted for a private target only when the service has no
  credentials. Do not carry a gateway key or Access/Basic secret over a plain
  private HTTP hop.

The gateway owns authentication, scopes, output isolation, and audit. A relay
does not replace any of those controls.
