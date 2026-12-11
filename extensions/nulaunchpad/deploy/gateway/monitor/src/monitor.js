// External monitor for the ComfyUI gateway.
//
// It runs on Cloudflare's network, not on the Mac, so it still sees an outage
// when the Mac, the tunnel, or the home network is down. A cron trigger probes
// the public health route. The local health check also pings /ping/<token>;
// when those pings stop the check reports a stale heartbeat.
//
// Secrets: ACCESS_TOKEN, NTFY_TOPIC. Vars: PROBE_URL, HEARTBEAT_TIMEOUT_SEC,
// RE_ALERT_SEC.

export const DEFAULTS = {
  probeUrl: "https://comfy-api.bkmcoding.com/health",
  heartbeatTimeoutSec: 900,
  reAlertSec: 3600,
  probeTimeoutMs: 10000,
  pushUrl: "https://ntfy.sh",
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

/** Decide whether this run sends a message, and of which kind. */
export function decide({ previous, current, nowMs, reAlertSec = DEFAULTS.reAlertSec }) {
  const previousStatus = previous && previous.status;
  if (current.status === "down") {
    const lastAlertAt = (previous && previous.lastAlertAt) || 0;
    const quiet = previousStatus === "down" && nowMs - lastAlertAt < reAlertSec * 1000;
    return { notify: !quiet, kind: "down" };
  }
  if (previousStatus === "down") return { notify: true, kind: "up" };
  return { notify: false, kind: "none" };
}

/** Build the alert text. Keep it short enough for a lock screen. */
export function formatAlert({ kind, status, problems, probe, ageSec, nowMs }) {
  const when = new Date(nowMs).toISOString().replace(".000", "");
  if (kind === "up") {
    return {
      title: "comfy-api gateway UP",
      body: `The gateway answers again (HTTP ${probe.status}). Recovered at ${when}.`,
      priority: "default",
      tags: "white_check_mark",
    };
  }
  const lines = [];
  if (problems.includes("unreachable")) {
    lines.push(`Public health check failed: ${probe.detail}.`);
  }
  if (problems.includes("heartbeat_stale")) {
    const minutes = ageSec === null ? "no heartbeat ever" : `last heartbeat ${Math.floor(ageSec / 60)} minutes ago`;
    lines.push(`The Mac stopped pinging (${minutes}).`);
  }
  lines.push("Check the Mac, the Cloudflare tunnel, and the local network.");
  lines.push(`Reported at ${when}.`);
  return {
    title: "comfy-api gateway DOWN",
    body: lines.join(" "),
    priority: "urgent",
    tags: "rotating_light",
  };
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

/** Build the Authorization header for the push service, when it needs one. */
export function pushAuthorization(env) {
  if (env.NTFY_TOKEN) return `Bearer ${env.NTFY_TOKEN}`;
  if (env.NTFY_USER && env.NTFY_PASSWORD) return `Basic ${btoa(`${env.NTFY_USER}:${env.NTFY_PASSWORD}`)}`;
  return null;
}

/** Send one message to the push topic. */
export async function sendPush(env, message, fetchImpl = fetch) {
  const topic = env.NTFY_TOPIC;
  if (!topic) return { channel: "none", ok: false, httpStatus: 0, detail: "NTFY_TOPIC is not set" };
  const base = (env.PUSH_URL || DEFAULTS.pushUrl).replace(/\/$/, "");
  const headers = {
    title: message.title,
    priority: message.priority,
    tags: message.tags,
    "content-type": "text/plain; charset=utf-8",
  };
  const authorization = pushAuthorization(env);
  if (authorization) headers.authorization = authorization;
  try {
    const response = await fetchImpl(`${base}/${encodeURIComponent(topic)}`, {
      method: "POST",
      headers,
      body: message.body,
    });
    let detail = "delivered to topic";
    if (!response.ok) {
      const text = await response.text().catch(() => "");
      detail = `push failed with ${response.status}${text ? `: ${text.slice(0, 120)}` : ""}`;
    }
    return { channel: "ntfy", ok: response.ok, httpStatus: response.status, detail };
  } catch (error) {
    return {
      channel: "ntfy",
      ok: false,
      httpStatus: 0,
      detail: `push failed (${error && error.name ? error.name : "error"})`,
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

/** One monitor run: probe, classify, notify on a change, then store state. */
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
  const decision = decide({
    previous,
    current,
    nowMs,
    reAlertSec: Number(env.RE_ALERT_SEC || DEFAULTS.reAlertSec),
  });

  let push = null;
  if (decision.notify) {
    push = await sendPush(
      env,
      formatAlert({ kind: decision.kind, ...current, probe, nowMs })
    );
  }

  // Advance the quiet window only after the message left. A failed push is
  // retried on the next run, not an hour later.
  const alerted = Boolean(decision.notify && decision.kind === "down" && push && push.ok);
  const state = {
    status: current.status,
    problems: current.problems,
    since: previous && previous.status === current.status ? previous.since || nowMs : nowMs,
    lastAlertAt: alerted ? nowMs : (previous && previous.lastAlertAt) || 0,
    lastProbe: { status: probe.status, detail: probe.detail, at: nowMs },
    lastPush: push ? { ok: push.ok, channel: push.channel, at: nowMs } : (previous && previous.lastPush) || null,
  };
  await env.MONITOR.put("state", JSON.stringify(state));
  return { current, decision, push, state };
}

/** Record a heartbeat and return the new ping age. */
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
 *   GET /test?token=...        send one test push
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
      lastAlertAt: state ? state.lastAlertAt : null,
      lastProbe: state ? state.lastProbe : null,
      lastPush: state ? state.lastPush : null,
    });
  }

  if (path === "/check") {
    const probe = await probeHealth(env);
    return json({ ok: true, probe });
  }

  if (path === "/test") {
    const push = await sendPush(env, {
      title: "comfy-api monitor test",
      body: "This is a test message. The alert channel is connected.",
      priority: "default",
      tags: "test_tube",
    });
    return json({ ok: push.ok, push }, push.ok ? 200 : 502);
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
