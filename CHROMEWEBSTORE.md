# Chrome Web Store Listing — Swift Jot

> **Single source of truth** for Chrome Web Store listing metadata, permissions justifications, privacy disclosures, and version history.
>
> Last updated: 2026-12-05
> Current version: 0.1.2

---

## 1. Store Listing Metadata

| Field | Value | Constraints |
|---|---|---|
| **Extension Name** | Swift Jot | Max 45 chars |
| **Short Description** | Fast, lightweight note-taking directly in your browser popup. | Max 132 chars |
| **Category** | Productivity | Web Store categories |
| **Default Language** | English | |

### Single Purpose Description

> Swift Jot is a lightweight note-taking and media-study tool that lets users take timestamped notes, insert clean video links with durations/titles, control media playback (jump to timestamp, rewind, play/pause, and A-B loop) for YouTube, Facebook, local media files, and HTML5 videos, and optionally store/sync notes as `.md` or `.txt` files in their own Google Drive—either in a browser popup, a detached floating window, or via an optional local VS Code companion extension.

### Detailed Description (Plain Text for Chrome Web Store)

```text
Swift Jot is a fast, lightweight note-taking and media-study scratchpad built right into Chrome. Capture thoughts, insert clean video links and exact timestamps, control playback with A-B looping, and optionally save your notes as Markdown (.md) or plain text (.txt) files in Google Drive — all without losing focus on what you're watching or reading.

WHY SWIFT JOT?
Whether you're studying lectures, learning a language, reviewing videos, or jotting down quick ideas, Swift Jot stays right beside your browser tab — snapped to the toolbar or detached into a freely-positioned floating window.

KEY FEATURES

Flexible Note-Taking Window
• Instant Access: Open your notes in one click from the Chrome toolbar.
• Detachable Floating Window: Click the detach button or drag the title bar to pop Swift Jot out into a freely-positioned window you can move and resize anywhere on screen, then snap it back to the toolbar anytime.
• Resizable Popup: Drag either bottom corner to adjust width and height (double-click to reset), with your preferred dimensions remembered automatically.
• Clean Syntax Highlighting: Automatically highlights timestamps, YouTube/Facebook/local media links, and Markdown headings, bold text, and inline code — with automatic light and dark mode support.

Google Drive Sync (.md & .txt)
• Save & Organize: Save notes directly to your Google Drive as Markdown (.md) or Plain Text (.txt) files, pick your destination folder, or create new folders right from the Save dialog.
• Full File Workflow: Create a New local note (kept local until you choose to save it), Open existing .txt/.md notes from Drive, Save, or Save As a new copy.
• Automatic Cloud Sync: Once a note is linked to Google Drive, changes sync automatically after a brief pause in typing, on editor blur, when closing the window, and upon network reconnection — while always keeping a local backup.
• Clear Status at a Glance: See the linked file name directly in the top title bar (click to open in Google Drive) along with live sync status.

Smart Media Links & Timestamps
• One-Click Media Link (Alt+M): Insert clean links with video duration and title (e.g., https://youtu.be/... ⏱️ 12:34 🏷️ Video Title) from YouTube videos, YouTube Shorts, Facebook videos & Reels, local audio/video files opened in Chrome, or HTML5 media pages.
• Exact Timestamp Capture (Alt+T): Insert the current playback position formatted as HH:MM:SS.mmm directly at your cursor.
• Click-to-Jump & Click-to-Open: Place your cursor on any timestamp (or Ctrl/Cmd+Click it) to jump straight to that moment in the video, or click Open on any saved YouTube, Facebook, or local file link to load it in Chrome.

Built-In Study & Playback Controls
• Quick Jump / Open (Alt+J): Seek to the timestamp or open the media link under your cursor.
• Customizable Rewind: Step backward with a single click (-1s, -5s, -10s, -20s, -30s, or -60s).
• Play / Pause (Alt+P): Control video or audio playback without leaving your notes.
• A-B Loop: Mark A and B positions from timestamps in your notes or the current video time and toggle continuous A-B looping — ideal for shadowing, transcribing, and studying tricky sections.

Optional VS Code Companion Support
• Works seamlessly with the optional vscode-swift-jot VS Code extension over a local-only (127.0.0.1) connection, letting you insert Chrome media links/timestamps and control playback directly from VS Code.

KEYBOARD SHORTCUTS
• Alt+M — Insert media link (with duration & title)
• Alt+T — Insert current media timestamp
• Alt+J — Jump to timestamp / Open media link under cursor
• Alt+P — Play / Pause media
• Alt+W — Toggle detached floating window / snapped popup
• Ctrl+S / Cmd+S — Save to Google Drive
• Ctrl+Shift+S / Cmd+Shift+S — Save As to Google Drive

PRIVACY FIRST
• Local by Default: All notes and preferences are stored locally in your browser unless you explicitly choose to save or open a note with Google Drive.
• Minimal Google Drive Scope: Uses only Google's restricted `drive.file` permission, meaning Swift Jot can only access the note files and folders you create with it — never the rest of your Google Drive.
• Zero Tracking: No analytics, no ads, and no third-party servers.

NOTE ON LOCAL MEDIA FILES
To capture timestamps and control local video/audio files opened via file:// URLs in Chrome, enable "Allow access to file URLs" in chrome://extensions for Swift Jot.
```

---

## 2. Permissions Justification

| Permission | Why It's Needed |
|---|---|
| `identity` | Used strictly to obtain an OAuth 2.0 token scoped to `https://www.googleapis.com/auth/drive.file` when the user chooses to save, open, or auto-sync their notes (`.md` / `.txt`) with their own Google Drive. The extension can only access files and folders it creates itself. |
| `storage` | Used to store the user's notes, linked Drive file metadata, popup/detached window size and position preferences, rewind interval, A-B loop markers, and local configuration in `chrome.storage.local`, and temporary window activity state in `chrome.storage.session`. |
| `activeTab` | Used to grant temporary, user-initiated access to the currently active tab when the user clicks the Swift Jot toolbar button on general websites containing HTML5 `<video>` or `<audio>` elements, avoiding broad `<all_urls>` host permissions. |
| `scripting` | Used to run on-demand scripts via `chrome.scripting.executeScript` only when the user triggers a media action (inserting a media link/timestamp, jumping to a timestamp, rewinding, playing/pausing, or toggling an A-B loop) to read `<video>`/`<audio>` metadata and control playback. No persistent content scripts are injected. |
| `tabs` | Required because Swift Jot can run in a detached floating popup window (and optionally communicate with a local VS Code companion extension on `127.0.0.1`), where `activeTab` does not grant access to the main browser window's active tab. Used to locate the active media tab, read its URL/title/audible state, and navigate the tab when opening a saved media link. |
| `alarms` | Used in the Manifest V3 background service worker to periodically flush pending offline Google Drive saves and retry connecting to the optional localhost (`127.0.0.1`) bridge if the companion VS Code extension is running. |
| `*://*.youtube.com/*`, `*://youtu.be/*` (Host) | Scoped to YouTube videos and Shorts so on-demand `chrome.scripting.executeScript` calls from the detached floating window and background service worker can extract video links, durations, titles, and timestamps and control playback (jump, rewind, play/pause, A-B loop). |
| `*://*.facebook.com/*`, `*://*.fb.watch/*`, `*://fb.watch/*` (Host) | Scoped to Facebook videos and Reels so on-demand `chrome.scripting.executeScript` calls from the detached floating window and background service worker can capture links/timestamps and control playback. |
| `file:///*` (Host) | Required to extract timestamps and control playback for local video and audio files opened directly in Chrome when the user manually enables **"Allow access to file URLs"** in `chrome://extensions`. |

**Remote Code Declaration**: **No** — all JavaScript and CSS is bundled locally inside the extension package.

---

## 3. Privacy & Data Handling

- **Single Purpose**: Swift Jot serves solely as a note-taking and media-study scratchpad utility.
- **Local by Default**: All notes and preferences reside locally in the browser profile (`chrome.storage.local`) unless the user explicitly signs in to save or open notes in Google Drive.
- **Google Drive Sync (Opt-in)**: Uses OAuth 2.0 with the narrow `drive.file` scope (`https://www.googleapis.com/auth/drive.file`). Note content is transmitted directly between the user's browser and Google Drive APIs (`googleapis.com`) with no intermediary servers.
- **Optional Local Bridge**: Communicates strictly over localhost (`ws://127.0.0.1:17890/swift-jot`) when the user runs the companion `vscode-swift-jot` VS Code extension.
- **Data Collection**: None. No analytics, advertising, telemetry, or third-party tracking servers are used.

---

## 4. Version History

### 0.1.2 — 2026-12-05
- Added Google Drive integration (`identity` + `drive.file` OAuth scope) to store and sync notes as `.md` or `.txt` files, with **New**, **Open**, **Save**, and **Save As...** icon toolbar actions.
- Added built-in Drive folder selector and inline **+ New folder** creation in the Save dialog, plus folder path display and search in the Open dialog.
- Added automatic Drive sync on idle typing debounce (2s), editor blur, window hide/close (via background service worker flush), and network reconnection, with linked file title and sync status in the top bar.
- Added detachable freely-positioned floating window mode (via top-bar button or title-bar drag) with persistent position/size and snap-back support.
- Added built-in playback & study controls: Jump/Open, customizable Rewind (`-1s` to `-60s`), Play/Pause, and A-B Loop markers.
- Improved media link formatting (`https://youtu.be/<id> ⏱️ <duration> 🏷️ <title>`), fixed YouTube Shorts timestamp & title extraction, and beautified local `file://` URLs with readable Unicode IRIs.
- Fixed typing caret alignment on Markdown headings, bold text, and inline code in the syntax-highlighting overlay.
- Added optional localhost WebSocket bridge for the companion `vscode-swift-jot` VS Code extension.

### 0.1.1 — 2026-10-24
- Unified media link button: Combined YouTube and Facebook insertion into a single button and added support for local video and audio files played in Chrome.
- Renamed "Insert video timestamp" to "Insert media timestamp" with support for local audio/video, YouTube, and Facebook.
- Interactive local media playback: Ctrl+Click on a timestamp seeks local media; Ctrl+Click on a local media link opens and plays the file in the current tab.
- Added syntax highlighting for local media links.

### 0.1.0 — 2026-09-13
- Initial release.
- Lightweight popup scratchpad with auto-save to local storage.
- One-click YouTube timestamp insertion formatted as `00:00:00.000` with `Alt+T` shortcut.
- Clickable timestamps: In-editor Ctrl+Click seeking and fixed top jump button with zero layout shift.
- Character and word counters.
- Clipboard copy and clear shortcuts.
- Light and dark theme support.
