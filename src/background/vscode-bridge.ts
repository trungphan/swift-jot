import {
  detectMediaTypeFromUrl,
  extractMediaTimestampFromTab,
  extractMediaUrlFromTab,
  getPlaybackStatusInTab,
  openMediaUrlInWindow,
  playPauseMediaInTab,
  rewindMediaInTab,
  seekMediaInTab,
  syncVscodeLoopInTab,
  type MediaType,
} from '../shared/media';

const DEFAULT_VSCODE_PORT = 17890;
const INSTANCE_ID_KEY = 'swiftJotInstanceId';
const PORT_STORAGE_KEY = 'swiftJotVsCodePort';
const WINDOW_ACTIVITY_SESSION_KEY = 'swiftJotWindowLastActive';
const RECONNECT_ALARM_NAME = 'swift-jot-vscode-reconnect';
const HEARTBEAT_INTERVAL_MS = 20_000;
const INITIAL_RECONNECT_DELAY_MS = 2_000;
const MAX_RECONNECT_DELAY_MS = 15_000;

interface ChromeWindowInfo {
  targetId: string;
  instanceId: string;
  windowId: number;
  browserName: string;
  focused: boolean;
  lastActiveAt: number;
  tabCount: number;
  activeTab: {
    id: number;
    title: string;
    url: string;
    audible: boolean;
    mediaType: MediaType | null;
  } | null;
}

type IncomingMessage =
  | { type: 'hub:pong'; timestamp?: number }
  | { type: 'request:refreshState'; requestId: string }
  | { type: 'request:getMediaUrl'; requestId: string; windowId?: number }
  | { type: 'request:getMediaTimestamp'; requestId: string; windowId?: number }
  | { type: 'request:seekMedia'; requestId: string; windowId?: number; seconds: number }
  | { type: 'request:rewindMedia'; requestId: string; windowId?: number; rewindSeconds: number; boundA?: number | null }
  | {
      type: 'request:playPauseMedia';
      requestId: string;
      windowId?: number;
      posA?: number | null;
      posB?: number | null;
      isLooping?: boolean;
    }
  | {
      type: 'request:syncLoopSettings';
      requestId: string;
      windowId?: number;
      posA?: number | null;
      posB?: number | null;
      isLooping?: boolean;
    }
  | { type: 'request:getPlaybackStatus'; requestId: string; windowId?: number }
  | { type: 'request:openMediaUrl'; requestId: string; windowId?: number; url: string };

type TabWithLastAccessed = chrome.tabs.Tab & { lastAccessed?: number };

function detectBrowserName(): string {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  if (/Edg\//i.test(ua)) return 'Edge';
  if (/OPR\//i.test(ua)) return 'Opera';
  if (/Vivaldi/i.test(ua)) return 'Vivaldi';
  if (/Brave/i.test(ua)) return 'Brave';
  return 'Chrome';
}

class VsCodeBridge {
  private ws: WebSocket | null = null;
  private isConnecting = false;
  private instanceId: string | null = null;
  private browserName = detectBrowserName();
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private statePushTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectDelay = INITIAL_RECONNECT_DELAY_MS;
  private windowLastActive = new Map<number, number>();
  private initialized = false;
  private listenersRegistered = false;

  registerListenersSync(): void {
    if (this.listenersRegistered) return;
    this.listenersRegistered = true;
    this.registerBrowserListeners();
  }

  async init(): Promise<void> {
    this.registerListenersSync();
    if (this.initialized) {
      this.ensureConnected();
      return;
    }
    this.initialized = true;

    await this.loadInstanceId();
    await this.loadWindowActivity();
    await this.seedInitialWindowActivity();
    this.ensureReconnectAlarm();
    this.ensureConnected();
  }

  private async loadInstanceId(): Promise<string> {
    if (this.instanceId) return this.instanceId;
    const stored = (await chrome.storage.local.get(INSTANCE_ID_KEY)) as {
      [INSTANCE_ID_KEY]?: string;
    };
    if (typeof stored[INSTANCE_ID_KEY] === 'string' && stored[INSTANCE_ID_KEY]) {
      this.instanceId = stored[INSTANCE_ID_KEY];
      return this.instanceId;
    }
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `sj-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    this.instanceId = generated;
    await chrome.storage.local.set({ [INSTANCE_ID_KEY]: generated });
    return generated;
  }

  private async getPort(): Promise<number> {
    try {
      const stored = (await chrome.storage.local.get(PORT_STORAGE_KEY)) as {
        [PORT_STORAGE_KEY]?: number;
      };
      const port = stored[PORT_STORAGE_KEY];
      if (typeof port === 'number' && Number.isInteger(port) && port >= 1024 && port <= 65535) {
        return port;
      }
    } catch {
      // Use default port
    }
    return DEFAULT_VSCODE_PORT;
  }

  private async loadWindowActivity(): Promise<void> {
    try {
      if (!chrome.storage.session) return;
      const stored = (await chrome.storage.session.get(WINDOW_ACTIVITY_SESSION_KEY)) as {
        [WINDOW_ACTIVITY_SESSION_KEY]?: Record<string, number>;
      };
      const map = stored[WINDOW_ACTIVITY_SESSION_KEY];
      if (map && typeof map === 'object') {
        for (const [key, value] of Object.entries(map)) {
          const winId = Number(key);
          if (!Number.isNaN(winId) && typeof value === 'number') {
            this.windowLastActive.set(winId, value);
          }
        }
      }
    } catch {
      // Session storage might be unavailable in older environments
    }
  }

  private persistWindowActivity(): void {
    try {
      if (!chrome.storage.session) return;
      const obj: Record<string, number> = {};
      for (const [winId, ts] of this.windowLastActive.entries()) {
        obj[String(winId)] = ts;
      }
      chrome.storage.session.set({ [WINDOW_ACTIVITY_SESSION_KEY]: obj }).catch(() => {});
    } catch {
      // Ignore
    }
  }

  private markWindowActive(windowId: number, timestamp = Date.now()): void {
    if (windowId === chrome.windows.WINDOW_ID_NONE || windowId < 0) return;
    const prev = this.windowLastActive.get(windowId) ?? 0;
    if (timestamp > prev) {
      this.windowLastActive.set(windowId, timestamp);
      this.persistWindowActivity();
    }
  }

  private async seedInitialWindowActivity(): Promise<void> {
    try {
      const [normalWindows, lastFocused] = await Promise.all([
        chrome.windows.getAll({ windowTypes: ['normal'], populate: true }),
        chrome.windows.getLastFocused({ windowTypes: ['normal'] }).catch(() => null),
      ]);
      const now = Date.now();
      for (const win of normalWindows) {
        if (typeof win.id !== 'number') continue;
        const activeTab = win.tabs?.find((t) => t.active) as TabWithLastAccessed | undefined;
        const tabLastAccessed = typeof activeTab?.lastAccessed === 'number' ? activeTab.lastAccessed : 0;
        if (win.focused) {
          this.markWindowActive(win.id, Math.max(now, tabLastAccessed));
        } else if (lastFocused?.id === win.id) {
          this.markWindowActive(win.id, Math.max(tabLastAccessed, this.windowLastActive.get(win.id) ?? now - 1));
        } else if (tabLastAccessed > 0) {
          this.markWindowActive(win.id, tabLastAccessed);
        }
      }
    } catch {
      // Ignore startup query errors
    }
  }

  private registerBrowserListeners(): void {
    chrome.windows.onFocusChanged.addListener(async (windowId) => {
      if (windowId !== chrome.windows.WINDOW_ID_NONE) {
        try {
          const win = await chrome.windows.get(windowId);
          if (win.type === 'normal') {
            this.markWindowActive(windowId);
          }
        } catch {
          // Window may have closed
        }
      }
      this.ensureConnected();
      this.scheduleStatePush();
    });

    chrome.windows.onCreated.addListener((win) => {
      if (win.type === 'normal' && typeof win.id === 'number') {
        this.markWindowActive(win.id);
        this.ensureConnected();
        this.scheduleStatePush();
      }
    });

    chrome.windows.onRemoved.addListener((windowId) => {
      if (this.windowLastActive.delete(windowId)) {
        this.persistWindowActivity();
      }
      this.scheduleStatePush();
    });

    chrome.tabs.onActivated.addListener((activeInfo) => {
      this.markWindowActive(activeInfo.windowId);
      this.ensureConnected();
      this.scheduleStatePush();
    });

    chrome.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
      if (!tab.active) return;
      if (
        changeInfo.title !== undefined ||
        changeInfo.url !== undefined ||
        changeInfo.audible !== undefined ||
        changeInfo.status === 'complete'
      ) {
        if (typeof tab.windowId === 'number' && (changeInfo.audible === true || changeInfo.url !== undefined)) {
          this.markWindowActive(tab.windowId);
        }
        this.ensureConnected();
        this.scheduleStatePush();
      }
    });

    chrome.tabs.onRemoved.addListener(() => {
      this.scheduleStatePush();
    });

    if (chrome.alarms?.onAlarm) {
      chrome.alarms.onAlarm.addListener((alarm) => {
        if (alarm.name === RECONNECT_ALARM_NAME) {
          this.ensureConnected();
        }
      });
    }
  }

  private ensureReconnectAlarm(): void {
    try {
      if (!chrome.alarms) return;
      chrome.alarms.create(RECONNECT_ALARM_NAME, { periodInMinutes: 0.5 });
    } catch {
      // Ignore if alarms API is unavailable
    }
  }

  ensureConnected(): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      return;
    }
    if (this.isConnecting || (this.ws && this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    void this.connect();
  }

  private async connect(): Promise<void> {
    if (this.isConnecting) return;
    this.isConnecting = true;

    try {
      const port = await this.getPort();
      const ws = new WebSocket(`ws://127.0.0.1:${port}/swift-jot`);
      this.ws = ws;

      ws.addEventListener('open', () => {
        this.isConnecting = false;
        this.reconnectDelay = INITIAL_RECONNECT_DELAY_MS;
        if (this.reconnectTimer) {
          clearTimeout(this.reconnectTimer);
          this.reconnectTimer = null;
        }
        this.startHeartbeat();
        void this.pushState();
      });

      ws.addEventListener('message', (event) => {
        if (typeof event.data !== 'string') return;
        try {
          const msg = JSON.parse(event.data) as IncomingMessage;
          void this.handleMessage(msg);
        } catch (err) {
          console.error('Swift Jot bridge invalid message:', err);
        }
      });

      ws.addEventListener('close', () => {
        this.isConnecting = false;
        if (this.ws === ws) {
          this.ws = null;
        }
        this.stopHeartbeat();
        this.scheduleReconnect();
      });

      ws.addEventListener('error', () => {
        this.isConnecting = false;
        // 'close' event follows and schedules reconnect
      });
    } catch {
      this.isConnecting = false;
      this.ws = null;
      this.scheduleReconnect();
    }
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
        this.stopHeartbeat();
        return;
      }
      this.send({
        type: 'chrome:heartbeat',
        instanceId: this.instanceId,
        timestamp: Date.now(),
      });
    }, HEARTBEAT_INTERVAL_MS);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer) return;
    const delay = this.reconnectDelay;
    this.reconnectDelay = Math.min(this.reconnectDelay * 2, MAX_RECONNECT_DELAY_MS);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.ensureConnected();
    }, delay);
  }

  private scheduleStatePush(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    if (this.statePushTimer) {
      clearTimeout(this.statePushTimer);
    }
    this.statePushTimer = setTimeout(() => {
      this.statePushTimer = null;
      void this.pushState();
    }, 150);
  }

  private send(payload: unknown): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    try {
      this.ws.send(JSON.stringify(payload));
    } catch {
      // Socket might be closing
    }
  }

  private async collectWindows(): Promise<ChromeWindowInfo[]> {
    const instanceId = await this.loadInstanceId();
    const normalWindows = await chrome.windows.getAll({ windowTypes: ['normal'], populate: true });
    const now = Date.now();
    const infos: ChromeWindowInfo[] = [];

    for (const win of normalWindows) {
      if (typeof win.id !== 'number') continue;
      const tabs = win.tabs || [];
      const activeTab = (tabs.find((t) => t.active) || tabs[0]) as TabWithLastAccessed | undefined;
      const tracked = this.windowLastActive.get(win.id) ?? 0;
      const tabAccessed = typeof activeTab?.lastAccessed === 'number' ? activeTab.lastAccessed : 0;
      const lastActiveAt = Math.max(tracked, tabAccessed, win.focused ? now : 0);

      if (lastActiveAt > tracked) {
        this.windowLastActive.set(win.id, lastActiveAt);
      }

      const url = activeTab?.url || '';
      infos.push({
        targetId: `${instanceId}:${win.id}`,
        instanceId,
        windowId: win.id,
        browserName: this.browserName,
        focused: Boolean(win.focused),
        lastActiveAt,
        tabCount: tabs.length,
        activeTab: activeTab && typeof activeTab.id === 'number'
          ? {
              id: activeTab.id,
              title: activeTab.title || url || 'New Tab',
              url,
              audible: Boolean(activeTab.audible),
              mediaType: detectMediaTypeFromUrl(url),
            }
          : null,
      });
    }

    infos.sort((a, b) => {
      if (a.focused !== b.focused) return a.focused ? -1 : 1;
      return b.lastActiveAt - a.lastActiveAt;
    });

    return infos;
  }

  private async pushState(): Promise<ChromeWindowInfo[]> {
    const instanceId = await this.loadInstanceId();
    const windows = await this.collectWindows();
    this.send({
      type: 'chrome:state',
      instanceId,
      browserName: this.browserName,
      extensionVersion: chrome.runtime.getManifest().version,
      windows,
    });
    return windows;
  }

  private async resolveActiveTab(windowId?: number): Promise<chrome.tabs.Tab | null> {
    if (typeof windowId === 'number') {
      try {
        const tabs = await chrome.tabs.query({ active: true, windowId });
        if (tabs[0]) return tabs[0];
      } catch {
        // Window might no longer exist
      }
    }

    const normalWindows = await chrome.windows.getAll({ windowTypes: ['normal'], populate: true });
    const sorted = normalWindows
      .filter((w): w is chrome.windows.Window & { id: number } => typeof w.id === 'number')
      .sort((a, b) => {
        if (a.focused !== b.focused) return a.focused ? -1 : 1;
        return (this.windowLastActive.get(b.id) ?? 0) - (this.windowLastActive.get(a.id) ?? 0);
      });

    for (const win of sorted) {
      const active = win.tabs?.find((t) => t.active) || win.tabs?.[0];
      if (active) return active;
    }

    return null;
  }

  private async handleMessage(msg: IncomingMessage): Promise<void> {
    if (msg.type === 'hub:pong') {
      return;
    }

    const requestId = 'requestId' in msg && typeof msg.requestId === 'string' ? msg.requestId : null;

    try {
      await this.dispatchMessage(msg);
    } catch (err) {
      console.error('Swift Jot bridge error handling message:', err);
      if (requestId) {
        this.send({
          type: 'response',
          requestId,
          ok: false,
          error: err instanceof Error ? err.message : 'Unexpected Chrome extension error',
        });
      }
    }
  }

  private async dispatchMessage(msg: IncomingMessage): Promise<void> {
    if (msg.type === 'hub:pong') {
      return;
    }

    if (msg.type === 'request:refreshState') {
      const windows = await this.pushState();
      this.send({
        type: 'response',
        requestId: msg.requestId,
        ok: true,
        data: { windows },
      });
      return;
    }

    if (msg.type === 'request:getMediaUrl') {
      const tab = await this.resolveActiveTab(msg.windowId);
      if (!tab) {
        this.send({
          type: 'response',
          requestId: msg.requestId,
          ok: false,
          error: 'No active tab found in selected Chrome window',
        });
        return;
      }

      const result = await extractMediaUrlFromTab(tab);
      if (result.ok) {
        this.send({
          type: 'response',
          requestId: msg.requestId,
          ok: true,
          data: result.data,
        });
      } else {
        this.send({
          type: 'response',
          requestId: msg.requestId,
          ok: false,
          error: result.error,
        });
      }
      return;
    }

    if (msg.type === 'request:getMediaTimestamp') {
      const tab = await this.resolveActiveTab(msg.windowId);
      if (!tab) {
        this.send({
          type: 'response',
          requestId: msg.requestId,
          ok: false,
          error: 'No active tab found in selected Chrome window',
        });
        return;
      }

      const result = await extractMediaTimestampFromTab(tab);
      if (result.ok) {
        this.send({
          type: 'response',
          requestId: msg.requestId,
          ok: true,
          data: result.data,
        });
      } else {
        this.send({
          type: 'response',
          requestId: msg.requestId,
          ok: false,
          error: result.error,
        });
      }
      return;
    }

    if (msg.type === 'request:seekMedia') {
      const tab = await this.resolveActiveTab(msg.windowId);
      if (!tab) {
        this.send({
          type: 'response',
          requestId: msg.requestId,
          ok: false,
          error: 'No active tab found in selected Chrome window',
        });
        return;
      }
      const result = await seekMediaInTab(tab, typeof msg.seconds === 'number' ? msg.seconds : 0);
      this.send(
        result.ok
          ? { type: 'response', requestId: msg.requestId, ok: true, data: result.data }
          : { type: 'response', requestId: msg.requestId, ok: false, error: result.error }
      );
      return;
    }

    if (msg.type === 'request:rewindMedia') {
      const tab = await this.resolveActiveTab(msg.windowId);
      if (!tab) {
        this.send({
          type: 'response',
          requestId: msg.requestId,
          ok: false,
          error: 'No active tab found in selected Chrome window',
        });
        return;
      }
      const result = await rewindMediaInTab(
        tab,
        typeof msg.rewindSeconds === 'number' ? msg.rewindSeconds : 10,
        typeof msg.boundA === 'number' ? msg.boundA : null
      );
      this.send(
        result.ok
          ? { type: 'response', requestId: msg.requestId, ok: true, data: result.data }
          : { type: 'response', requestId: msg.requestId, ok: false, error: result.error }
      );
      return;
    }

    if (msg.type === 'request:playPauseMedia') {
      const tab = await this.resolveActiveTab(msg.windowId);
      if (!tab) {
        this.send({
          type: 'response',
          requestId: msg.requestId,
          ok: false,
          error: 'No active tab found in selected Chrome window',
        });
        return;
      }
      const result = await playPauseMediaInTab(tab, {
        posA: typeof msg.posA === 'number' ? msg.posA : null,
        posB: typeof msg.posB === 'number' ? msg.posB : null,
        isLooping: Boolean(msg.isLooping),
      });
      this.send(
        result.ok
          ? { type: 'response', requestId: msg.requestId, ok: true, data: result.data }
          : { type: 'response', requestId: msg.requestId, ok: false, error: result.error }
      );
      return;
    }

    if (msg.type === 'request:syncLoopSettings') {
      const tab = await this.resolveActiveTab(msg.windowId);
      if (!tab) {
        this.send({
          type: 'response',
          requestId: msg.requestId,
          ok: true,
          data: { synced: false },
        });
        return;
      }
      const result = await syncVscodeLoopInTab(tab, {
        posA: typeof msg.posA === 'number' ? msg.posA : null,
        posB: typeof msg.posB === 'number' ? msg.posB : null,
        isLooping: Boolean(msg.isLooping),
      });
      this.send(
        result.ok
          ? { type: 'response', requestId: msg.requestId, ok: true, data: result.data }
          : { type: 'response', requestId: msg.requestId, ok: false, error: result.error }
      );
      return;
    }

    if (msg.type === 'request:getPlaybackStatus') {
      const tab = await this.resolveActiveTab(msg.windowId);
      if (!tab) {
        this.send({
          type: 'response',
          requestId: msg.requestId,
          ok: true,
          data: { hasMedia: false, isPlaying: false, currentTime: null },
        });
        return;
      }
      const result = await getPlaybackStatusInTab(tab);
      this.send(
        result.ok
          ? { type: 'response', requestId: msg.requestId, ok: true, data: result.data }
          : { type: 'response', requestId: msg.requestId, ok: false, error: result.error }
      );
      return;
    }

    if (msg.type === 'request:openMediaUrl') {
      const result = await openMediaUrlInWindow(msg.windowId, typeof msg.url === 'string' ? msg.url : '');
      this.send(
        result.ok
          ? { type: 'response', requestId: msg.requestId, ok: true, data: result.data }
          : { type: 'response', requestId: msg.requestId, ok: false, error: result.error }
      );
      return;
    }

    const unknownMsg = msg as { type?: string; requestId?: string };
    if (typeof unknownMsg.requestId === 'string') {
      const errorMsg = !unknownMsg.type
        ? 'Missing request type — an older VS Code window is hosting the Swift Jot bridge. Update or reload vscode-swift-jot in all VS Code windows.'
        : `Unsupported request "${String(unknownMsg.type)}". Reload the Swift Jot Chrome extension.`;
      this.send({
        type: 'response',
        requestId: unknownMsg.requestId,
        ok: false,
        error: errorMsg,
      });
    }
  }
}

export const vsCodeBridge = new VsCodeBridge();
