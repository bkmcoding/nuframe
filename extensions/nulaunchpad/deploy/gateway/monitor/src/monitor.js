// External monitor for the ComfyUI gateway.
//
// It runs on Cloudflare's network, not on the Mac, so it still sees an outage
// when the Mac, the tunnel, or the home network is down. A cron trigger probes
// the public health route. The local health check can also ping
// /ping/<token>; when those pings stop the status reports a stale heartbeat.
//
// This Worker only records state. It sends no messages: the live alert path is
// the Healthchecks.io check that the health check pings.
//
// Secret: ACCESS_TOKEN. Vars: PROBE_URL, HEARTBEAT_TIMEOUT_SEC.

export const DEFAULTS = {
  probeUrl: "https://comfy-api.bkmcoding.com/health",
  heartbeatTimeoutSec: 900,
  probeTimeoutMs: 10000,
};

/** Compare two secrets without an early exit on the first wrong character. */
export function tokensEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  if (a.length === 0 || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Turn a probe result and the last heartbeat into one status.
 * `problems` is empty when the gateway is reachable and the heartbeat is fresh.
 */
export function classify({ probe, lastPingMs, nowMs, heartbeatTimeoutSec = DEFAULTS.heartbeatTimeoutSec }) {
  const problems = [];
  if (!probe || probe.ok !== true) problems.push("unreachable");
  const ageSec = lastPingMs ? Math.floor((nowMs - lastPingMs) / 1000) : null;
  if (ageSec === null || ageSec > heartbeatTimeoutSec) problems.push("heartbeat_stale");
  return { status: problems.length ? "down" : "up", problems, ageSec };
}

/** Probe the public health route once. */
export async function probeHealth(env, fetchImpl = fetch) {
  const url = env.PROBE_URL || DEFAULTS.probeUrl;
  const started = Date.now();
  try {
    const response = await fetchImpl(url, {
      headers: { "user-agent": "comfy-gateway-monitor/1" },
      signal: AbortSignal.timeout(DEFAULTS.probeTimeoutMs),
    });
    let body = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    const ok = response.status === 200 && body !== null && body.ok === true;
    return {
      ok,
      status: response.status,
      detail: ok ? "health route returned 200" : `health route returned ${response.status}`,
      latencyMs: Date.now() - started,
    };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      detail: `health route did not answer (${error && error.name ? error.name : "error"})`,
      latencyMs: Date.now() - started,
    };
  }
}

async function readState(env) {
  const raw = await env.MONITOR.get("state");
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/** One monitor run: probe, classify, and store the state. */
export async function runCheck(env, nowMs = Date.now()) {
  const probe = await probeHealth(env);
  const lastPingRaw = await env.MONITOR.get("last_ping");
  const lastPingMs = lastPingRaw ? Number(lastPingRaw) : null;
  const previous = await readState(env);
  const current = classify({
    probe,
    lastPingMs,
    nowMs,
    heartbeatTimeoutSec: Number(env.HEARTBEAT_TIMEOUT_SEC || DEFAULTS.heartbeatTimeoutSec),
  });
  const state = {
    status: current.status,
    problems: current.problems,
    since: previous && previous.status === current.status ? previous.since || nowMs : nowMs,
    lastProbe: { status: probe.status, detail: probe.detail, at: nowMs },
  };
  await env.MONITOR.put("state", JSON.stringify(state));
  return { current, state };
}

/** Record a heartbeat and return the ping time. */
export async function recordPing(env, nowMs) {
  await env.MONITOR.put("last_ping", String(nowMs));
  return nowMs;
}

function json(body, status = 200) {
  return new Response(`${JSON.stringify(body)}\n`, {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

/**
 * Routes:
 *   GET /ping/<token>          heartbeat from the Mac
 *   GET /status?token=...      last ping age and last probe
 *   GET /check?token=...       probe now, change nothing
 */
export async function handleFetch(request, env, nowMs = Date.now()) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";

  if (path.startsWith("/ping/")) {
    if (!tokensEqual(path.slice("/ping/".length), env.ACCESS_TOKEN)) return new Response("not found\n", { status: 404 });
    await recordPing(env, nowMs);
    return new Response("OK\n", { headers: { "content-type": "text/plain; charset=utf-8" } });
  }

  if (!tokensEqual(url.searchParams.get("token") || "", env.ACCESS_TOKEN)) {
    return new Response("not found\n", { status: 404 });
  }

  if (path === "/status") {
    const state = (await readState(env)) || null;
    const raw = await env.MONITOR.get("last_ping");
    const lastPingMs = raw ? Number(raw) : null;
    return json({
      ok: true,
      status: state ? state.status : "unknown",
      problems: state ? state.problems : [],
      lastPingAt: lastPingMs ? new Date(lastPingMs).toISOString() : null,
      lastPingAgeSec: lastPingMs ? Math.floor((nowMs - lastPingMs) / 1000) : null,
      heartbeatTimeoutSec: Number(env.HEARTBEAT_TIMEOUT_SEC || DEFAULTS.heartbeatTimeoutSec),
      since: state ? state.since : null,
      lastProbe: state ? state.lastProbe : null,
    });
  }

  if (path === "/check") {
    const probe = await probeHealth(env);
    return json({ ok: true, probe });
  }

  return new Response("not found\n", { status: 404 });
}

export default {
  async fetch(request, env) {
    return handleFetch(request, env);
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(runCheck(env));
  },
};
