# yogurt-mcp

One command that starts the MCP server of [Memuar](https://github.com/deetails/molva), the free meeting notes app that runs on your own computer. With it, an AI app such as Claude, Cursor or Hermes can search and read your meetings, notes and transcripts.

```json
{
  "mcpServers": {
    "yogurt": {
      "command": "npx",
      "args": ["-y", "yogurt-mcp"]
    }
  }
}
```

## What you need

- Memuar installed and opened once, on Mac, Windows or Linux. [Download it here](https://github.com/deetails/molva/releases).
- In Memuar, **Settings → AI apps → Let AI apps read your meetings** turned on. It is off until you turn it on. Changing meetings is a second switch, also off.
- Node.js 18 or newer.

## What it does

The MCP server is inside Memuar. The app ships a small helper, `yogurt-mcp`, that passes messages between an AI app and Memuar, and opens Memuar in the background when it's closed. This package finds that helper and starts it, with input and output handed straight through. It is the same as pasting the helper's path from Memuar's Settings into your AI app, without the path.

It looks here:

| Computer | Place |
| --- | --- |
| Mac | `/Applications/Memuar.app`, then `~/Applications/Memuar.app` |
| Windows | where Memuar was installed (it notes this in `%APPDATA%\Molva`), then `%LOCALAPPDATA%\Programs\Memuar` |
| Linux | `~/.config/Molva/bin/yogurt-mcp`, a copy the AppImage leaves there when it opens |

Set `YOGURT_MCP_HELPER` to the helper's full path to use another copy.

## Without Memuar

The server still starts and lists Memuar's tools, so an AI app or a directory can see what it offers. Every tool call answers that Memuar needs to be installed, with the download link. Install Memuar, then restart your AI app.

## Privacy

This package makes no network calls, sends no telemetry and writes nothing to disk. Your meetings stay in Memuar. An AI app you connect may send what it reads to its own online model.

## Development

```sh
npm test         # no dependencies to install
npm run tools    # writes tools.json again from the app's tool definitions (needs the repo's pnpm install)
```

`tools.json` is the tool list given when Memuar isn't installed. A test in the app (`app/test/mcpLauncherTools.test.ts`) fails when it no longer matches the app.

MIT license.
