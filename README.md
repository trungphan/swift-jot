# Swift Jot

A fast, lightweight Manifest V3 Chrome extension for quick note-taking, media timestamping, playback control, and optional Google Drive sync directly in your browser.

Built with **Vite**, **TypeScript**, and **npm** — zero heavy frameworks, ultra-fast and lightweight.

---

## Features

- **Flexible Window**: Works as a resizable toolbar popup or a detachable, freely-positioned floating window (click the detach icon or drag the top bar).
- **Google Drive Sync (`.md` & `.txt`)**: Create new local notes, save/save-as to Google Drive (with folder selector and inline new folder creation), open existing `.md`/`.txt` notes from Drive, and auto-sync linked notes on idle typing, blur, window close, and reconnect.
- **Smart Media Links & Timestamps**: One-click insertion of YouTube (videos & Shorts), Facebook (videos & Reels), local `file://` media links (with duration & title), and exact `HH:MM:SS.mmm` timestamps.
- **Built-In Study Controls**: Jump to timestamp / open media link under cursor, customizable Rewind (`-1s` to `-60s`), Play/Pause, and A-B Loop markers.
- **Syntax Highlighting & Themes**: Caret-aligned highlighting for timestamps, media links, and Markdown headings/bold/code, with automatic light and dark mode (`prefers-color-scheme`).
- **Optional VS Code Companion**: Bridges over `127.0.0.1` with `vscode-swift-jot` for taking timestamped notes directly in VS Code.

---

## Development Setup

### 1. Install Dependencies

```bash
npm install
```

### 2. Development Mode (with Live Reload / HMR)

```bash
npm run dev
```

### 3. Build for Production

```bash
npm run build
```

This compiles TypeScript, bundles the extension, and outputs the production-ready extension to the `dist/` directory.

---

## Loading Unpacked Extension in Chrome

1. Open Google Chrome and navigate to `chrome://extensions/`.
2. Toggle **Developer mode** in the top right corner.
3. Click **Load unpacked**.
4. Select the `dist` folder inside this project directory (`swift-jot/dist`).
5. Pin **Swift Jot** to your browser toolbar and click it to open your scratchpad.

---

## Releasing to the Chrome Web Store

### Why `manifest.json` Has a `"key"` Field

`manifest.json` includes a `"key"` field containing the extension's **Chrome Web Store public key**. Keeping `"key"` in `manifest.json` ensures that local unpacked builds (`dist/`) receive the **exact same Chrome Extension Item ID** as the published Chrome Web Store listing.

That exact Item ID is registered in Google Cloud Project **`swift-jot-516804`** for the `oauth2.client_id` configured in `manifest.json`, allowing `chrome.identity` OAuth sign-in and the **Google Drive API** to work during local unpacked development.

> **Important:** The Chrome Web Store rejects uploaded `.zip` packages whose `manifest.json` contains a `"key"` field. Our `npm run package` script (`scripts/package.mjs`) handles this automatically—removing `"key"` only from the `manifest.json` inside the `.zip` archive while preserving `"key"` in `dist/manifest.json` for local development.

### Release Steps

1. **Bump the version** in `manifest.json` (and update `CHROMEWEBSTORE.md` if listing metadata or changelog changed).
2. **Build the release zip**:
   ```bash
   npm run package
   ```
   This runs `npm run build`, strips `"key"` from `manifest.json` when zipping into `releases/swift-jot-<version>.zip`, and restores `"key"` in `dist/manifest.json` immediately afterward.
3. **Upload & Submit**:
   - Open the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole).
   - Select **Swift Jot** → **Package** → **Upload new package** and upload `releases/swift-jot-<version>.zip`.
   - Review the store listing / privacy fields (see `CHROMEWEBSTORE.md`) and click **Submit for Review**.
