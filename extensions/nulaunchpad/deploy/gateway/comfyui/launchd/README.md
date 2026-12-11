# LaunchAgents

These are the tracked copies of the live gateway health check and log rotation
jobs.

| File | Purpose |
| --- | --- |
| `com.nulaunchpad.comfyui-healthcheck.plist` | Runs the health check every 5 minutes and at login. |
| `com.nulaunchpad.logrotate.plist` | Runs the in-place log rotation every 15 minutes and at login. |
| `rotate-launchd-logs.sh` | Rotates `~/Library/Logs/NuLaunchPad/*.log` and the Caddy log. |
| `install-launchd.sh` | Installs both scripts and both plists for the current user. |

Run the installer from this directory:

```sh
./install-launchd.sh
```

It writes the scripts under
`~/Library/Application Support/NuLaunchpad/` and the plists under
`~/Library/LaunchAgents/`. The plists are templates: `__HOME__` is replaced with
the current home directory. Existing jobs with the same labels are booted out
and loaded again.

## Rotation limits

- 2 MiB threshold, or one day old.
- Five gzip archives.
- 15-minute interval.
- Copy-and-truncate. The 2 MiB value is not a hard ceiling; a fast log can pass
  it until the next run.
- Caddy is included and is set to `0600`. `agent-audit.jsonl` is not rotated.

## External heartbeat

The health check supports `HEALTHCHECK_PING_URL` for a dead-man monitor. It
sends one heartbeat, and only when the public health route and the ComfyUI
upstream both answer. A dead Mac, a dead tunnel, a lost network, a rejected
control key, or an unreachable ComfyUI stops the heartbeat. Add the URL to the installed plist environment and reload
the job:

```xml
<key>EnvironmentVariables</key>
<dict>
  <key>HEALTHCHECK_PING_URL</key>
  <string>https://example.invalid/ping/...</string>
</dict>
```

Keep the plist `0600` and keep the URL out of git. The tracked template holds no
URL. `install-launchd.sh` reads the installed value and keeps it when it
rebuilds the plist.

## Tests

```sh
cd .. && python3 -m unittest -v test_healthcheck.py test_logrotate.py test_launchd.py
```
