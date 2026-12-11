import assert from "node:assert/strict";
import test from "node:test";

import {
  classify,
  decide,
  formatAlert,
  handleFetch,
  probeHealth,
  runCheck,
  sendPush,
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

function okFetch(status = 200, body = { ok: true }) {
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

test("decide alerts on the first failure", () => {
  const decision = decide({
    previous: { status: "up", lastAlertAt: 0 },
    current: { status: "down", problems: ["unreachable"] },
    nowMs: NOW,
    reAlertSec: 3600,
  });
  assert.deepEqual(decision, { notify: true, kind: "down" });
});

test("decide stays quiet while the outage is inside the re-alert window", () => {
  const decision = decide({
    previous: { status: "down", lastAlertAt: NOW - 10 * MINUTE },
    current: { status: "down", problems: ["unreachable"] },
    nowMs: NOW,
    reAlertSec: 3600,
  });
  assert.equal(decision.notify, false);
});

test("decide repeats the alert after the re-alert window", () => {
  const decision = decide({
    previous: { status: "down", lastAlertAt: NOW - 61 * MINUTE },
    current: { status: "down", problems: ["unreachable"] },
    nowMs: NOW,
    reAlertSec: 3600,
  });
  assert.deepEqual(decision, { notify: true, kind: "down" });
});

test("decide sends one recovery message", () => {
  const decision = decide({
    previous: { status: "down", lastAlertAt: NOW - 30 * MINUTE },
    current: { status: "up", problems: [] },
    nowMs: NOW,
  });
  assert.deepEqual(decision, { notify: true, kind: "up" });
  const quiet = decide({
    previous: { status: "up", lastAlertAt: 0 },
    current: { status: "up", problems: [] },
    nowMs: NOW,
  });
  assert.equal(quiet.notify, false);
});

test("formatAlert names the failed probe and the missing heartbeat", () => {
  const message = formatAlert({
    kind: "down",
    status: "down",
    problems: ["unreachable", "heartbeat_stale"],
    probe: { status: 502, detail: "health route returned 502" },
    ageSec: 21 * 60,
    nowMs: NOW,
  });
  assert.equal(message.title, "comfy-api gateway DOWN");
  assert.equal(message.priority, "urgent");
  assert.match(message.body, /health route returned 502/);
  assert.match(message.body, /last heartbeat 21 minutes ago/);
});

test("formatAlert says when there was never a heartbeat", () => {
  const message = formatAlert({
    kind: "down",
    status: "down",
    problems: ["heartbeat_stale"],
    probe: { status: 200, detail: "health route returned 200" },
    ageSec: null,
    nowMs: NOW,
  });
  assert.match(message.body, /no heartbeat ever/);
});

test("tokensEqual accepts only the same non-empty value", () => {
  assert.equal(tokensEqual("abc123", "abc123"), true);
  assert.equal(tokensEqual("abc123", "abc124"), false);
  assert.equal(tokensEqual("abc", "abcd"), false);
  assert.equal(tokensEqual("", ""), false);
  assert.equal(tokensEqual(null, "abc"), false);
});

test("sendPush adds the configured credentials", async () => {
  const seen = [];
  const fake = async (url, init) => {
    seen.push({ url, init });
    return new Response("ok", { status: 200 });
  };
  const message = { title: "t", body: "b", priority: "default", tags: "test" };
  await sendPush({ NTFY_TOPIC: "topic", NTFY_USER: "user", NTFY_PASSWORD: "pass" }, message, fake);
  assert.equal(seen[0].init.headers.authorization, `Basic ${btoa("user:pass")}`);
  await sendPush({ NTFY_TOPIC: "topic", NTFY_TOKEN: "tok" }, message, fake);
  assert.equal(seen[1].init.headers.authorization, "Bearer tok");
  await sendPush({ NTFY_TOPIC: "topic" }, message, fake);
  assert.equal(seen[2].init.headers.authorization, undefined);
  const missing = await sendPush({}, message, fake);
  assert.equal(missing.ok, false);
});

test("probeHealth needs 200 and ok true", async () => {
  const good = await probeHealth({ PROBE_URL: "https://example.test/health" }, okFetch(200, { ok: true }));
  assert.equal(good.ok, true);
  const wrongBody = await probeHealth({ PROBE_URL: "https://example.test/health" }, okFetch(200, { ok: false }));
  assert.equal(wrongBody.ok, false);
  const wrongCode = await probeHealth({ PROBE_URL: "https://example.test/health" }, okFetch(503, { ok: true }));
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
});

test("runCheck retries the alert when the push fails", async () => {
  const env = {
    ACCESS_TOKEN: "secret",
    NTFY_TOPIC: "topic",
    HEARTBEAT_TIMEOUT_SEC: "900",
    RE_ALERT_SEC: "3600",
    MONITOR: fakeKv({ last_ping: String(NOW) }),
  };
  const realFetch = globalThis.fetch;
  let pushes = 0;
  globalThis.fetch = async (url) => {
    if (String(url).startsWith("https://ntfy.sh/")) {
      pushes += 1;
      return new Response("no", { status: 503 });
    }
    return new Response(JSON.stringify({ ok: false }), { status: 502 });
  };
  try {
    const first = await runCheck(env, NOW);
    assert.equal(first.push.ok, false);
    assert.equal(first.state.lastAlertAt, 0);
    const second = await runCheck(env, NOW + 5 * MINUTE);
    assert.equal(second.decision.notify, true);
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.equal(pushes, 2);
});

test("runCheck alerts once, stays quiet, then reports recovery", async () => {
  const env = {
    ACCESS_TOKEN: "secret",
    NTFY_TOPIC: "topic",
    HEARTBEAT_TIMEOUT_SEC: "900",
    RE_ALERT_SEC: "3600",
    MONITOR: fakeKv({ last_ping: String(NOW) }),
  };
  const pushes = [];
  const realFetch = globalThis.fetch;
  let gatewayOk = false;
  // Never let a test reach the real network.
  globalThis.fetch = async (url, init) => {
    if (String(url).startsWith("https://ntfy.sh/")) {
      pushes.push({ url: String(url), init });
      return new Response("ok", { status: 200 });
    }
    return gatewayOk
      ? okFetch()()
      : new Response(JSON.stringify({ ok: false }), { status: 502 });
  };
  try {
    // First run with a failing probe: one alert.
    const first = await runCheck(env, NOW);
    assert.equal(first.decision.notify, true);
    assert.equal(first.state.status, "down");

    // Same failure inside the window: no message.
    const second = await runCheck(env, NOW + 5 * MINUTE);
    assert.equal(second.decision.notify, false);

    // Recovery: one message with the up title.
    gatewayOk = true;
    const third = await runCheck(env, NOW + 10 * MINUTE);
    assert.equal(third.decision.notify, true);
    assert.equal(third.decision.kind, "up");
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.equal(pushes.length, 2);
  assert.match(pushes[0].url, /^https:\/\/ntfy\.sh\/topic$/);
  assert.equal(pushes[0].init.headers.title, "comfy-api gateway DOWN");
  assert.equal(pushes[1].init.headers.title, "comfy-api gateway UP");
});
