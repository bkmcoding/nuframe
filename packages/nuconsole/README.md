# @nupanel/nuconsole

> Live, severity-colored console log inspection for **Pterodactyl 2.0**.

NuConsole keeps the stock panel terminal as the command and power surface and
adds a **Terminal / Logs tab pair directly above it**. There is no floating bar
or modal: the log viewer is an in-page tab and uses the terminal's own width.

Error, warning, and chat lines are colored from the panel's semantic status
tokens so a busy feed can be scanned like an editor's diagnostic output. The
stock terminal itself is left untouched.

The stock terminal is a read-only Ghostty canvas. Its renderer colors cells from
the ANSI sequences in the server output, and neither the panel view model nor
the extension API exposes its lines or renderer. NuConsole therefore does not
recolor the stock canvas; the colored feed lives in the Logs tab. If a workload
emits ANSI SGR, Ghostty renders those colors normally.

Part of the **NuPanel Modular Extension Suite**.

---

## Features

- **In-page Logs tab**: adds `server.terminal` as a view wrapper with Terminal
  and Logs tabs. The stock terminal, command input, loading state, and failure
  state remain the panel's. The terminal stays mounted under Logs, so switching
  tabs keeps its output; if the column width changes, Console remounts it so
  Ghostty's canvas fits instead of overflowing. The colored feed is read-only;
  the stock command input stays visible and usable beneath it.
- **No duplicated controls**: no server-status chip, command form, quick
  actions, confirmation dialog, or power request is added. The Logs tab carries
  a compact warning/error count while the terminal is selected.
- **Live session capture**: subscribes to the panel's existing
  `SocketEvent.CONSOLE_OUTPUT` stream with
  `useServerWebsocketEvent`, then appends output to an in-memory ring buffer
  (500 lines by default, configurable from 100 to 1000). The initial view is a
  100-line snapshot from `GET /api/client/servers/{uuid}/logs?lines=100`.
- **Honest labels**: the section says `Loading`, `Snapshot view`, `Live`, or
  `Unavailable`. It says `Live` only after the first socket event arrives.
- **Severity-colored lines**: errors use the stopping/red token, warnings use
  the starting/amber token, and chat uses the running/green token.   Problem lines also get a subtle row tint so severity is visible by more than
  text color alone, without adding a separate card or colored rail.
- **Filtering**: All, Problems (warnings and errors), Errors, Warnings, and
  Chat, each with a live count. Search matches are highlighted in the visible
  lines.
- **Readable output**: ANSI escapes are stripped, blank and carriage-return
  lines are normalised, and stack-trace continuation lines are visually
  grouped instead of exposing raw control sequences.
- **Follow latest**: the list follows new output until you scroll up. The
  toolbar has an explicit **Pause follow / Resume follow** control, and a paused
  list shows an “N new lines” button.
- **Display controls**: the Logs **Options** panel toggles source timestamps,
  comfortable/compact rows, the session buffer size, and the copy format for
  the current session.
- **Copy formats**: incident report keeps server name/identifier, current state,
  timestamp, active filter, search text, capture mode, buffer size, and the
  visible lines. Visible lines copies only the filtered feed; Markdown wraps the
  report in a fenced code block.
- **Panel-native tokens**: terminal background/foreground, ANSI severity
  colors, mono stack, selection, radii, and focus rings read the panel's
  terminal tokens with NuFrame fallbacks inside `.nc-logs`. No `:root`
  overrides, no Tailwind preflight, and no host element resets.

### Display settings

Open **Admin → Extensions → NuConsole → Settings** to set the panel-wide
defaults. The Logs **Options** panel can override the display controls for the
current browser session.

| Setting | Default | Choices |
| --- | --- | --- |
| Default tab | Terminal | Terminal, Logs |
| Session buffer | 500 lines | 100, 250, 500, 1000 |
| Follow new output | On | On, Off |
| Show timestamps | Off | On, Off |
| Log row density | Comfortable | Comfortable, Compact |
| Copy format | Incident report | Incident report, Visible lines, Markdown |

The default tab falls back to Terminal when the user lacks `websocket.connect`.
Timestamps are only shown when the server already prints one at the start of a
line; NuConsole does not invent times for older snapshot lines.

### Permissions and limits

NuConsole renders only the stock terminal when the user lacks
`websocket.connect`; the panel's own console page owns the same permission
boundary. The logs endpoint requires `websocket.connect` as well.

This is a **session-only** buffer, not a durable log archive:

- the panel snapshot is capped at 100 lines;
- the in-memory buffer keeps at most the configured limit (500 by default);
- the buffer resets when the server changes or the page reloads;
- Wings rotates or clears its log file on restart, so no history is promised.

There is no polling loop, log storage backend, database, notification, or AI analysis.

---

## Extension Manifest

- **ID**: `nuconsole`
- **Version**: `2.1.0`
- **Type**: Client extension with a PHP settings provider
- **View**: `server.terminal`
- **Scoped Prefix**: `nc`
- **Entry**: `dist/client.js`
- **Provider**: `NuConsole\NuConsoleProvider`
- **SDK requirement**: `>=2.0.0-beta.6 <3.0`

---

## Building & Testing

```bash
npm install
npm run typecheck
npm run test
npm run build
npm run package
```

`npm run package` writes `nuconsole.pteroext` in the package directory; the
workspace release step copies it to `release/`.

---

## Installation on Pterodactyl 2.0

### Web Admin

1. In Panel Admin → **Extensions** → **Install**, upload
   `release/nuconsole.pteroext`.
2. Toggle **Enable**.

### Artisan CLI

```bash
php artisan p:extension:install /path/to/release/nuconsole.pteroext --enable
php artisan p:extension:enable nuconsole
php artisan p:extension:disable nuconsole
```

The extension can be enabled without NuFrame. NuFrame only supplies the shared
visual tokens; NuConsole's local fallbacks keep the section readable.

---

## License

MIT © Michael Hannan
