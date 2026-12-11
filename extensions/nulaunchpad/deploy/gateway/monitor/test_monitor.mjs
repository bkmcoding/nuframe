import assert from "node:assert/strict";
import test from "node:test";

import {
  classify,
  handleFetch,
  probeHealth,
  runCheck,
  tokensEqual,
} from "./src/monitor.js";

const NOW = Date.parse("2026-12-11T12:00:00Z");
const MINUTE = 60 * 1000;

function fakeKv(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    async get(key) {
      return data.has(key) ? data.get(key) : null;
    },
    async put(key, value) {
      data.set(key, value);
    },
  };
}

function response(status, body) {
  return async () => new Response(JSON.stringify(body), { status });
}

test("classify reports up when the probe passes and the ping is fresh", () => {
  const result = classify({
    probe: { ok: true, status: 200 },
    lastPingMs: NOW - 2 * MINUTE,
    nowMs: NOW,
    heartbeatTimeoutSec: 900,
  });
  assert.equal(result.status, "up");
  assert.deepEqual(result.problems, []);
  assert.equal(result.ageSec, 120);
});

test("classify reports an unreachable gateway", () => {
  const result = classify({
    probe: { ok: false, status: 502 },
    lastPingMs: NOW - MINUTE,
    nowMs: NOW,
    heartbeatTimeoutSec: 900,
  });
  assert.equal(result.status, "down");
  assert.deepEqual(result.problems, ["unreachable"]);
});

test("classify reports a stale heartbeat", () => {
  const result = classify({
    probe: { ok: true, status: 200 },
    lastPingMs: NOW - 16 * MINUTE,
    nowMs: NOW,
    heartbeatTimeoutSec: 900,
  });
  assert.equal(result.status, "down");
  assert.deepEqual(result.problems, ["heartbeat_stale"]);
});

test("classify treats a missing heartbeat as stale", () => {
  const result = classify({
    probe: { ok: true, status: 200 },
    lastPingMs: null,
    nowMs: NOW,
    heartbeatTimeoutSec: 900,
  });
  assert.deepEqual(result.problems, ["heartbeat_stale"]);
  assert.equal(result.ageSec, null);
});

test("classify reports both problems together", () => {
  const result = classify({
    probe: { ok: false, status: 0 },
    lastPingMs: null,
    nowMs: NOW,
  });
  assert.deepEqual(result.problems, ["unreachable", "heartbeat_stale"]);
});

test("tokensEqual accepts only the same non-empty value", () => {
  assert.equal(tokensEqual("abc123", "abc123"), true);
  assert.equal(tokensEqual("abc123", "abc124"), false);
  assert.equal(tokensEqual("abc", "abcd"), false);
  assert.equal(tokensEqual("", ""), false);
  assert.equal(tokensEqual(null, "abc"), false);
});

test("probeHealth needs 200 and ok true", async () => {
  const good = await probeHealth({ PROBE_URL: "https://example.test/health" }, response(200, { ok: true }));
  assert.equal(good.ok, true);
  const wrongBody = await probeHealth({ PROBE_URL: "https://example.test/health" }, response(200, { ok: false }));
  assert.equal(wrongBody.ok, false);
  const wrongCode = await probeHealth({ PROBE_URL: "https://example.test/health" }, response(503, { ok: true }));
  assert.equal(wrongCode.ok, false);
  const throws = await probeHealth({ PROBE_URL: "https://example.test/health" }, async () => {
    throw new TypeError("network down");
  });
  assert.equal(throws.ok, false);
  assert.match(throws.detail, /TypeError/);
});

test("ping route stores the heartbeat and rejects a wrong token", async () => {
  const env = { ACCESS_TOKEN: "secret", MONITOR: fakeKv() };
  const ok = await handleFetch(new Request("https://m.test/ping/secret"), env, NOW);
  assert.equal(ok.status, 200);
  assert.equal(await env.MONITOR.get("last_ping"), String(NOW));
  const bad = await handleFetch(new Request("https://m.test/ping/wrong"), env, NOW);
  assert.equal(bad.status, 404);
});

test("status route is hidden without the token and reports the age", async () => {
  const env = {
    ACCESS_TOKEN: "secret",
    HEARTBEAT_TIMEOUT_SEC: "900",
    MONITOR: fakeKv({ last_ping: String(NOW - 4 * MINUTE) }),
  };
  const hidden = await handleFetch(new Request("https://m.test/status"), env, NOW);
  assert.equal(hidden.status, 404);
  const shown = await handleFetch(new Request("https://m.test/status?token=secret"), env, NOW);
  assert.equal(shown.status, 200);
  const body = await shown.json();
  assert.equal(body.lastPingAgeSec, 240);
  assert.equal(body.heartbeatTimeoutSec, 900);
  assert.equal(body.lastProbe, null);
});

test("runCheck stores the status and keeps no alert state", async () => {
  const env = {
    MONITOR: fakeKv({ last_ping: String(NOW) }),
    HEARTBEAT_TIMEOUT_SEC: "900",
  };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ ok: false }), { status: 502 });
  try {
    const first = await runCheck(env, NOW);
    assert.equal(first.state.status, "down");
    assert.deepEqual(first.state.problems, ["unreachable"]);
    assert.equal("lastAlertAt" in first.state, false);
    assert.equal("lastPush" in first.state, false);
    globalThis.fetch = async () => new Response(JSON.stringify({ ok: true }), { status: 200 });
    const second = await runCheck(env, NOW + 5 * MINUTE);
    assert.equal(second.state.status, "up");
    assert.equal(second.state.since, NOW + 5 * MINUTE);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("the removed test route returns not found", async () => {
  const env = { ACCESS_TOKEN: "secret", MONITOR: fakeKv() };
  const result = await handleFetch(new Request("https://m.test/test?token=secret"), env, NOW);
  assert.equal(result.status, 404);
});
