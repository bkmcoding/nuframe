import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const root = new URL('../../', import.meta.url);

async function read(path) {
  return readFile(new URL(path, root), 'utf8');
}

test('the ComfyUI gateway ADR records the approved decisions', async () => {
  const adr = await read('docs/comfyui-gateway-adr.md');

  for (const text of [
    '127.0.0.1:8190',
    'comfy-api.bkmcoding.com',
    'hashed',
    'control',
    'keys:manage',
    'generate',
    'POST /v1/control/preflight',
    'POST /v1/keys',
    'DELETE /v1/keys/{id}',
    'No raw `/prompt`',
    'Output retention',
    'one tenant',
    'No public port 8188',
  ]) {
    assert.match(adr, new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), `ADR is missing ${text}`);
  }
});

test('the deployment plan keeps ComfyUI on loopback and the tunnel on the gateway', async () => {
  const plan = await read('docs/gateway-deployment.md');

  assert.match(plan, /127\.0\.0\.1:8190/);
  assert.match(plan, /127\.0\.0\.1:8188/);
  assert.match(plan, /never points at\s+`8188`/);
  assert.match(plan, /Manager/);
});

test('the tracked gateway directory has a no-secret tunnel example', async () => {
  const readme = await read('deploy/gateway/comfyui/README.md');
  const tunnel = await read('deploy/gateway/comfyui/cloudflared.example.yml');

  assert.match(readme, /POST \/v1\/jobs/);
  assert.match(readme, /4 MiB/);
  assert.match(readme, /go test \.\/.../);
  assert.match(tunnel, /service: http:\/\/127\.0\.0\.1:8190/);
  assert.doesNotMatch(tunnel, /8188/);
  assert.doesNotMatch(tunnel, /credentials-file:\s*[^/\s]/);
});

test('the tracked ingress configs resolve only to the gateway', async () => {
  const tunnel = await read('deploy/gateway/comfyui/cloudflared.example.yml');
  const relay = await read('deploy/gateway/comfyui/relay.md');
  const env = await read('deploy/gateway/comfyui/gateway.example.env');

  assert.match(tunnel, /service: http:\/\/127\.0\.0\.1:8190/);
  assert.doesNotMatch(tunnel, /8188/);
  assert.match(relay, /gateway is the only ComfyUI ingress/i);
  assert.doesNotMatch(relay, /nlp-comfy-relay:8188/);
  assert.match(env, /GATEWAY_LISTEN=127\.0\.0\.1:8190/);
  assert.match(env, /COMFYUI_ORIGIN=http:\/\/127\.0\.0\.1:8188/);
  assert.match(env, /GATEWAY_ALLOW_PRIVATE_ORIGIN=true/);
  assert.match(env, /upstream only/i);
  assert.doesNotMatch(env, /GATEWAY_LISTEN=.*8188/);
});

test('the root README describes the implemented gateway and no raw ingress', async () => {
  const readme = await read('README.md');

  assert.doesNotMatch(readme, /planned ComfyUI origin gateway/i);
  assert.doesNotMatch(readme, /gateway is not deployed yet/i);
  assert.match(readme, /No tracked relay or tunnel forwards to `8188`/);
  assert.match(readme, /comfy-api\.bkmcoding\.com` to `http:\/\/127\.0\.0\.1:8190`/);
  assert.match(readme, /comfy-bot\.bkmcoding\.com` to Caddy on `18082`/);
  assert.match(readme, /gateway client-key/);
});

test('gateway docs no longer describe the service as unimplemented', async () => {
  for (const path of [
    'docs/comfyui-gateway-adr.md',
    'docs/gateway-deployment.md',
    'docs/gateway-verification-plan.md',
  ]) {
    const text = await read(path);
    assert.doesNotMatch(text, /gateway implementation has not started/i, path);
    assert.doesNotMatch(text, /gateway checks are planned/i, path);
    assert.doesNotMatch(text, /No gateway binary exists/i, path);
  }
});
