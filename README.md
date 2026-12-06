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

## Architecture & Key Technical Solutions

A quick overview of the main design decisions to help navigate the codebase:

- **Text Area with Highlighted Text** (`src/popup/popup.html`, `src/popup/popup.css`, `src/popup/popup.ts`):
  Uses a transparent `<textarea>` (`color: transparent`, visible `caret-color`) stacked directly over a synchronized `<div class="highlight-layer">` that renders highlighted HTML (timestamps, media links, and Markdown headings/bold/code). Both layers must match in text rendering so the typing caret stays aligned with the visible text:
  - Identical typography & layout (`font-family`, `font-size`, `font-weight: 400`, integer `line-height: 21px`, `padding`, `white-space: pre-wrap`, `word-break: break-word`, `font-kerning: none`, and `font-variant-ligatures: none`).
  - Highlight styles never alter glyph advance widths (e.g., headings/bold use `text-shadow` instead of `font-weight: 700`, and inline code uses background/color instead of switching to a monospace font).
  - A `ResizeObserver` + `syncHighlightGeometry()` locks `.highlight-layer`'s width/height to `textarea.clientWidth`/`clientHeight` (excluding any vertical scrollbar) and mirrors `scrollTop`/`scrollLeft`, preventing line-wrap drift when scrollbars appear or disappear.
- **Snapped Popup vs. Detached Floating Window** (`src/popup/popup.ts`, `src/background/service-worker.ts`):
  Supports both a standard toolbar popup and a freely-positioned floating window (`popup.html?mode=detached`). Detaching creates a `type: 'popup'` Chrome window and clears the action popup (`chrome.action.setPopup({ popup: '' })`) so clicking the toolbar icon focuses/reopens the floating window; snapping restores `default_popup`. Window bounds, mode, and note contents stay synced via `chrome.storage.local`.
- **On-Demand Media Control & Extraction** (`src/shared/media.ts`, `src/popup/popup.ts`):
  Uses on-demand `chrome.scripting.executeScript` (no persistent content scripts) to inspect `<video>`/`<audio>` elements and control playback (seek, rewind, play/pause, A-B loop). Includes visibility/active-element heuristics for YouTube Shorts (`ytd-reel-video-renderer[is-active]`, `#shorts-player`) and Facebook feeds/Reels, and formats local `file://` links as readable Unicode IRIs while keeping delimiter characters (`%20`, `%23`, `%3F`, `%25`) percent-encoded.
- **Google Drive Sync & Background Flush** (`src/shared/drive.ts`, `src/background/service-worker.ts`, `src/popup/popup.ts`):
  Authenticates via `chrome.identity.getAuthToken` with the narrow `drive.file` scope (retrying once on `401` after clearing cached tokens) and calls the Google Drive REST v3 API directly (100% MV3-compliant with zero remote scripts). Linked notes auto-save after a 2-second idle typing debounce, on editor blur, on network reconnect (`online`), and on explicit Save. Because closing a Chrome popup aborts in-page `fetch()` requests, window hide/unload (`visibilitychange`, `pagehide`, `beforeunload`) and `chrome.windows.onRemoved` delegate a `DRIVE_FLUSH_SAVE` message to the background service worker, backed by a periodic `chrome.alarms` retry for offline edits.
- **Optional VS Code Companion Bridge** (`src/background/vscode-bridge.ts`):
  Maintains a local-only WebSocket connection (`ws://127.0.0.1:17890/swift-jot`) from the MV3 service worker (with heartbeat + `chrome.alarms` reconnect) so `vscode-swift-jot` can list Chrome windows and invoke the same `src/shared/media.ts` operations remotely.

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
