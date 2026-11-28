interface PopupSize {
  width: number;
  height: number;
}

interface LoopState {
  posA: number | null;
  posB: number | null;
  timestampA: string | null;
  timestampB: string | null;
  isLooping: boolean;
}

interface StorageData {
  swiftJotNote?: string;
  swiftJotPopupSize?: PopupSize;
  swiftJotSnappedSize?: PopupSize;
  swiftJotDetachedSize?: PopupSize;
  swiftJotDetachedPosition?: { left: number; top: number };
  swiftJotWindowState?: 'snapped' | 'freely-positioned';
  swiftJotDetachedWindowId?: number | null;
  swiftJotLoopState?: LoopState;
  swiftJotRewindSeconds?: number;
}

const STORAGE_KEY = 'swiftJotNote';
const POPUP_SIZE_KEY = 'swiftJotPopupSize';
const SNAPPED_SIZE_KEY = 'swiftJotSnappedSize';
const DETACHED_SIZE_KEY = 'swiftJotDetachedSize';
const DETACHED_POS_KEY = 'swiftJotDetachedPosition';
const WINDOW_STATE_KEY = 'swiftJotWindowState';
const DETACHED_WINDOW_ID_KEY = 'swiftJotDetachedWindowId';
const LOOP_STATE_KEY = 'swiftJotLoopState';
const REWIND_SECONDS_KEY = 'swiftJotRewindSeconds';
const VALID_REWIND_SECONDS = [1, 5, 10, 20, 30, 60];
const DEFAULT_REWIND_SECONDS = 10;
const DEBOUNCE_DELAY_MS = 300;

const DEFAULT_WIDTH = 380;
const DEFAULT_HEIGHT = 420;
const MIN_WIDTH = 340;
const MAX_WIDTH = 800;
const MIN_HEIGHT = 280;
const MAX_HEIGHT = 600;

function formatTimestamp(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = Math.floor(totalSeconds % 60);
  const milliseconds = Math.floor((totalSeconds % 1) * 1000);

  const pad = (n: number, z = 2) => String(n).padStart(z, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}.${pad(milliseconds, 3)}`;
}

function formatShortDisplay(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = Math.floor(totalSeconds % 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

function parseTimestampToSeconds(timestamp: string): number {
  const parts = timestamp.split(':');
  if (parts.length !== 3) return 0;
  const [hStr, mStr, sStr] = parts;
  const hours = parseInt(hStr, 10) || 0;
  const minutes = parseInt(mStr, 10) || 0;
  const [secStr, msStr] = sStr.split('.');
  const seconds = parseInt(secStr, 10) || 0;
  const millis = parseInt(msStr, 10) || 0;
  return hours * 3600 + minutes * 60 + seconds + millis / 1000;
}

function getTimestampAtPosition(text: string, pos: number): string | null {
  const regex = /\b\d{2}:\d{2}:\d{2}\.\d{3}\b/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const start = match.index;
    const end = start + match[0].length;
    if (pos >= start && pos <= end) {
      return match[0];
    }
  }
  return null;
}

function cleanYouTubeTitle(rawTitle?: string): string {
  if (!rawTitle) return '';
  let title = rawTitle
    .replace(/^\(\d+\+?\)\s*/, '') // Remove "(1) " or "(99+) " notification badges
    .replace(/\s*-\s*YouTube$/i, '') // Remove "- YouTube"
    .replace(/\s*\|\s*YouTube$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Decode common HTML entities if present from meta tags
  title = title
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');

  return title;
}

function extractYouTubeVideoId(rawUrl?: string): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  try {
    const urlStr = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const url = new URL(urlStr);
    const host = url.hostname.toLowerCase().replace(/^(www\.|m\.)/, '');

    if (host === 'youtu.be') {
      const id = url.pathname.slice(1).split('/')[0]?.split('?')[0];
      if (id && /^[a-zA-Z0-9_-]+$/.test(id)) return id;
    }

    if (host === 'youtube.com' || host.endsWith('.youtube.com')) {
      const v = url.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]+$/.test(v)) return v;

      const shortsMatch = url.pathname.match(/^\/shorts\/([a-zA-Z0-9_-]+)/);
      if (shortsMatch) return shortsMatch[1];

      const liveMatch = url.pathname.match(/^\/live\/([a-zA-Z0-9_-]+)/);
      if (liveMatch) return liveMatch[1];

      const embedMatch = url.pathname.match(/^\/embed\/([a-zA-Z0-9_-]+)/);
      if (embedMatch) return embedMatch[1];
    }
  } catch {
    // Fall back to regex parsing
  }

  const regexMatch = trimmed.match(
    /(?:youtu\.be\/|youtube\.com\/(?:watch\?[^\s<]*v=|shorts\/|live\/|embed\/))([a-zA-Z0-9_-]{11})/
  );
  return regexMatch ? regexMatch[1] : null;
}

function isYouTubeVideoUrl(url?: string): boolean {
  return extractYouTubeVideoId(url) !== null;
}

function getYouTubeUrlAtPosition(text: string, pos: number): string | null {
  const urlRegex = /(https?:\/\/[^\s<]+|\byoutu\.be\/[^\s<]+)/g;
  let match: RegExpExecArray | null;
  while ((match = urlRegex.exec(text)) !== null) {
    const rawUrl = match[0];
    const cleanUrl = rawUrl.replace(/[.,;:!?)]+$/, '');
    const start = match.index;
    const end = start + cleanUrl.length;
    if (pos >= start && pos <= end) {
      if (isYouTubeVideoUrl(cleanUrl)) {
        return cleanUrl;
      }
    }
  }
  return null;
}

function isFacebookUrl(url?: string): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  try {
    const urlStr = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(urlStr);
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'facebook.com' ||
      host === 'www.facebook.com' ||
      host === 'm.facebook.com' ||
      host === 'web.facebook.com' ||
      host.endsWith('.facebook.com') ||
      host === 'fb.watch' ||
      host.endsWith('.fb.watch')
    );
  } catch {
    return false;
  }
}

function cleanFacebookUrl(rawUrl: string): string {
  try {
    const urlStr = /^https?:\/\//i.test(rawUrl.trim()) ? rawUrl.trim() : `https://${rawUrl.trim()}`;
    const url = new URL(urlStr);
    let host = url.hostname.toLowerCase();
    if (host.endsWith('facebook.com')) {
      url.hostname = 'www.facebook.com';
    }
    url.protocol = 'https:';

    const trackingParams = [
      'fbclid', 'ref', 'mibextid', 'rdid', '__tn__', '__cft__',
      'notif_t', 'notif_id', 'comment_id', 'reply_comment_id',
      'paipv', 'eav', 'fs', 's', 'checkpoint_src', 'sfnsn',
      '__xts__', 'set'
    ];
    for (const param of trackingParams) {
      url.searchParams.delete(param);
    }
    const keysToDelete: string[] = [];
    url.searchParams.forEach((_, key) => {
      if (key.startsWith('__') || key.startsWith('utm_')) {
        keysToDelete.push(key);
      }
    });
    for (const key of keysToDelete) {
      url.searchParams.delete(key);
    }

    // Reel URLs: /reel/<id>, /reels/<id>, /share/r/<id>
    const reelMatch = url.pathname.match(/\/(?:reel|reels)\/([a-zA-Z0-9_-]+)/);
    if (reelMatch && reelMatch[1]) {
      return `https://www.facebook.com/reel/${reelMatch[1]}`;
    }

    const shareReelMatch = url.pathname.match(/\/share\/r\/([a-zA-Z0-9_-]+)/);
    if (shareReelMatch && shareReelMatch[1]) {
      return `https://www.facebook.com/reel/${shareReelMatch[1]}`;
    }

    // Video URLs: /watch/?v=<id> or /videos/<id>
    const v = url.searchParams.get('v');
    if (v && /^\d+$/.test(v)) {
      return `https://www.facebook.com/watch/?v=${v}`;
    }

    const videoMatch = url.pathname.match(/\/videos\/([a-zA-Z0-9_-]+)/);
    if (videoMatch && videoMatch[1]) {
      return `https://www.facebook.com/watch/?v=${videoMatch[1]}`;
    }

    return url.toString();
  } catch {
    return rawUrl;
  }
}

function getFacebookUrlAtPosition(text: string, pos: number): string | null {
  const urlRegex = /(https?:\/\/[^\s<]+|\b(?:facebook\.com|www\.facebook\.com|m\.facebook\.com|fb\.watch)\/[^\s<]+)/g;
  let match: RegExpExecArray | null;
  while ((match = urlRegex.exec(text)) !== null) {
    const rawUrl = match[0];
    const cleanUrl = rawUrl.replace(/[.,;:!?)]+$/, '');
    const start = match.index;
    const end = start + cleanUrl.length;
    if (pos >= start && pos <= end) {
      if (isFacebookUrl(cleanUrl)) {
        return cleanUrl;
      }
    }
  }
  return null;
}

function isYouTubeUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'www.youtube.com' ||
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'youtu.be' ||
      host.endsWith('.youtube.com')
    );
  } catch {
    return false;
  }
}

const MEDIA_EXTENSIONS = /\.(mp4|webm|ogg|ogv|mov|mkv|m4v|avi|wmv|flv|3gp|ts|mp3|wav|m4a|aac|flac|opus|weba|oga|mid|midi|wma)(?:[?#].*)?$/i;

function normalizeToLocalFileUrl(pathOrUrl: string): string {
  let trimmed = pathOrUrl.trim().replace(/[.,;:!?)]+$/, '');
  if (trimmed.startsWith('file:///')) {
    try {
      return encodeURI(decodeURI(trimmed));
    } catch {
      return trimmed;
    }
  }
  if (trimmed.startsWith('file://')) {
    try {
      return encodeURI(decodeURI(trimmed.replace(/^file:\/\//, 'file:///')));
    } catch {
      return trimmed.replace(/^file:\/\//, 'file:///');
    }
  }
  // Windows drive letter: C:\path or C:/path
  if (/^[a-zA-Z]:[/\\]/.test(trimmed)) {
    const normalizedPath = trimmed.replace(/\\/g, '/');
    try {
      return `file:///${encodeURI(decodeURI(normalizedPath))}`;
    } catch {
      return `file:///${normalizedPath}`;
    }
  }
  // Unix path: /Users/... or /home/...
  if (trimmed.startsWith('/')) {
    try {
      return `file://${encodeURI(decodeURI(trimmed))}`;
    } catch {
      return `file://${trimmed}`;
    }
  }
  return trimmed;
}

function isLocalMediaUrl(urlOrPath?: string): boolean {
  if (!urlOrPath) return false;
  const trimmed = urlOrPath.trim();
  if (trimmed.startsWith('file://')) {
    return true;
  }
  if (/^[a-zA-Z]:[/\\]/.test(trimmed) && MEDIA_EXTENSIONS.test(trimmed)) {
    return true;
  }
  if (trimmed.startsWith('/') && MEDIA_EXTENSIONS.test(trimmed)) {
    return true;
  }
  return false;
}

function getLocalMediaUrlAtPosition(text: string, pos: number): string | null {
  // 1. file:/// links (with or without %20)
  const fileUrlRegex = /file:\/\/\/[^\s<"']+/gi;
  let match: RegExpExecArray | null;
  while ((match = fileUrlRegex.exec(text)) !== null) {
    const rawUrl = match[0];
    const cleanUrl = rawUrl.replace(/[.,;:!?)]+$/, '');
    const start = match.index;
    const end = start + cleanUrl.length;
    if (pos >= start && pos <= end) {
      return cleanUrl;
    }
  }

  // 2. Windows drive paths or Unix paths with media extensions
  const pathRegex =
    /(?:^|[\s"'(])([a-zA-Z]:[\\/][^\s<"']+\.(?:mp4|webm|ogg|ogv|mov|mkv|m4v|avi|wmv|flv|3gp|ts|mp3|wav|m4a|aac|flac|opus|weba|oga|mid|midi|wma)|\/(?:Users|home|[a-zA-Z0-9_.-]+)\/[^\s<"']+\.(?:mp4|webm|ogg|ogv|mov|mkv|m4v|avi|wmv|flv|3gp|ts|mp3|wav|m4a|aac|flac|opus|weba|oga|mid|midi|wma))/gi;
  while ((match = pathRegex.exec(text)) !== null) {
    const rawPath = match[1];
    const cleanPath = rawPath.replace(/[.,;:!?)]+$/, '');
    const start = match.index + (match[0].length - match[1].length);
    const end = start + cleanPath.length;
    if (pos >= start && pos <= end) {
      return cleanPath;
    }
  }

  return null;
}

function renderSyntaxHighlights(text: string): string {
  let html = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  // Timestamps: 00:00:00.000
  html = html.replace(
    /\b(\d{2}:\d{2}:\d{2}\.\d{3})\b/g,
    '<mark class="hl-timestamp">$1</mark>'
  );

  // Markdown headings: # Heading
  html = html.replace(
    /(^|\n)(#{1,6}\s[^\n]+)/g,
    '$1<span class="hl-heading">$2</span>'
  );

  // Markdown inline code: `code`
  html = html.replace(
    /(`[^`\n]+`)/g,
    '<span class="hl-code">$1</span>'
  );

  // Markdown bold: **bold**
  html = html.replace(
    /(\*\*[^*\n]+\*\*)/g,
    '<span class="hl-bold">$1</span>'
  );

  // URLs & local media paths
  html = html.replace(
    /(file:\/\/\/[^\s<]+|https?:\/\/[^\s<]+|\b(?:youtu\.be|facebook\.com|www\.facebook\.com|m\.facebook\.com|fb\.watch)\/[^\s<]+|[a-zA-Z]:[\\/][^\s<"']+\.(?:mp4|webm|ogg|ogv|mov|mkv|m4v|avi|wmv|flv|3gp|ts|mp3|wav|m4a|aac|flac|opus|weba|oga|mid|midi|wma))/gi,
    (url) => {
      const cleanUrl = url.replace(/[.,;:!?)]+$/, '');
      const trailing = url.slice(cleanUrl.length);
      if (isYouTubeVideoUrl(cleanUrl)) {
        return `<mark class="hl-youtube-link">${cleanUrl}</mark>${trailing}`;
      }
      if (isFacebookUrl(cleanUrl)) {
        return `<mark class="hl-facebook-link">${cleanUrl}</mark>${trailing}`;
      }
      if (isLocalMediaUrl(cleanUrl)) {
        return `<mark class="hl-local-media-link">${cleanUrl}</mark>${trailing}`;
      }
      return `<span class="hl-link">${url}</span>`;
    }
  );

  if (text.endsWith('\n')) {
    html += ' ';
  }

  return html;
}

class SwiftJotPopup {
  private textarea: HTMLTextAreaElement;
  private highlightLayer: HTMLElement;
  private saveStatus: HTMLElement;
  private charCountEl: HTMLElement;
  private wordCountEl: HTMLElement;
  private mediaLinkBtn: HTMLButtonElement;
  private timestampBtn: HTMLButtonElement;
  private copyBtn: HTMLButtonElement;
  private clearBtn: HTMLButtonElement;
  private windowStateBtn: HTMLButtonElement;
  private detachIcon: SVGElement;
  private snapIcon: SVGElement;
  private isDetachedMode: boolean = false;
  private currentDetachedLeft: number | null = null;
  private currentDetachedTop: number | null = null;
  private toastEl: HTMLElement;
  private quickJumpBtn: HTMLButtonElement;
  private back10sBtn: HTMLButtonElement;
  private backSecondsLabel: HTMLElement;
  private rewindDropdownBtn: HTMLButtonElement;
  private rewindDropdownMenu: HTMLElement;
  private rewindSeconds: number = DEFAULT_REWIND_SECONDS;
  private playPauseBtn: HTMLButtonElement;
  private playIcon: SVGElement;
  private pauseIcon: SVGElement;
  private playPauseText: HTMLElement;
  private setABtn: HTMLButtonElement;
  private setBBtn: HTMLButtonElement;
  private labelPosA: HTMLElement;
  private labelPosB: HTMLElement;
  private loopToggleBtn: HTMLButtonElement;
  private resizeHandleLeft: HTMLButtonElement;
  private resizeHandleRight: HTMLButtonElement;

  private jumpTarget: { type: 'timestamp' | 'youtube' | 'facebook' | 'local-media'; value: string } | null = null;
  private posA: number | null = null;
  private posB: number | null = null;
  private timestampA: string | null = null;
  private timestampB: string | null = null;
  private isLooping: boolean = false;
  private isPlaying: boolean = false;
  private saveTimeout: ReturnType<typeof setTimeout> | null = null;
  private toastTimeout: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.isDetachedMode = window.location.search.includes('mode=detached');
    this.textarea = document.getElementById('note-textarea') as HTMLTextAreaElement;
    this.highlightLayer = document.getElementById('highlight-layer') as HTMLElement;
    this.saveStatus = document.getElementById('save-status') as HTMLElement;
    this.charCountEl = document.getElementById('char-count') as HTMLElement;
    this.wordCountEl = document.getElementById('word-count') as HTMLElement;
    this.mediaLinkBtn = document.getElementById('media-link-btn') as HTMLButtonElement;
    this.timestampBtn = document.getElementById('timestamp-btn') as HTMLButtonElement;
    this.copyBtn = document.getElementById('copy-btn') as HTMLButtonElement;
    this.clearBtn = document.getElementById('clear-btn') as HTMLButtonElement;
    this.windowStateBtn = document.getElementById('window-state-btn') as HTMLButtonElement;
    this.detachIcon = document.getElementById('detach-icon') as unknown as SVGElement;
    this.snapIcon = document.getElementById('snap-icon') as unknown as SVGElement;
    this.toastEl = document.getElementById('toast') as HTMLElement;
    this.quickJumpBtn = document.getElementById('quick-jump-btn') as HTMLButtonElement;
    this.back10sBtn = document.getElementById('back-10s-btn') as HTMLButtonElement;
    this.backSecondsLabel = document.getElementById('back-seconds-label') as HTMLElement;
    this.rewindDropdownBtn = document.getElementById('rewind-dropdown-btn') as HTMLButtonElement;
    this.rewindDropdownMenu = document.getElementById('rewind-dropdown-menu') as HTMLElement;
    this.playPauseBtn = document.getElementById('play-pause-btn') as HTMLButtonElement;
    this.playIcon = document.getElementById('play-icon') as unknown as SVGElement;
    this.pauseIcon = document.getElementById('pause-icon') as unknown as SVGElement;
    this.playPauseText = document.getElementById('play-pause-text') as HTMLElement;
    this.setABtn = document.getElementById('set-a-btn') as HTMLButtonElement;
    this.setBBtn = document.getElementById('set-b-btn') as HTMLButtonElement;
    this.labelPosA = document.getElementById('label-pos-a') as HTMLElement;
    this.labelPosB = document.getElementById('label-pos-b') as HTMLElement;
    this.loopToggleBtn = document.getElementById('loop-toggle-btn') as HTMLButtonElement;
    this.resizeHandleLeft = document.getElementById('resize-handle-left') as HTMLButtonElement;
    this.resizeHandleRight = document.getElementById('resize-handle-right') as HTMLButtonElement;

    this.init();
  }

  private async init(): Promise<void> {
    this.updateWindowStateUI();
    await this.loadPopupSize();
    await this.loadRewindSeconds();
    await this.loadNote();
    await this.loadLoopState();
    this.bindEvents();
    this.setupResizeHandles();
    this.setupTitleBarDrag();
    this.setupStorageSync();
    this.updateCounters(this.textarea.value);
    this.syncHighlights();
    await this.checkActiveMediaStatus();

    if (this.isDetachedMode) {
      await this.initDetachedWindowTracking();
    } else {
      await chrome.storage.local.set({
        [WINDOW_STATE_KEY]: 'snapped',
        [DETACHED_WINDOW_ID_KEY]: null,
      });
      await chrome.action.setPopup({ popup: 'src/popup/popup.html' });
    }
  }

  private updateWindowStateUI(): void {
    if (this.isDetachedMode) {
      document.body.classList.add('freely-positioned');
      this.detachIcon.classList.add('hidden');
      this.snapIcon.classList.remove('hidden');
      this.windowStateBtn.title = 'Snap to extension button';
      this.windowStateBtn.setAttribute('aria-label', 'Snap to extension button');
    } else {
      document.body.classList.remove('freely-positioned');
      this.detachIcon.classList.remove('hidden');
      this.snapIcon.classList.add('hidden');
      this.windowStateBtn.title = 'Freely position window (click or drag title bar)';
      this.windowStateBtn.setAttribute('aria-label', 'Freely position window');
    }
  }

  private async loadRewindSeconds(): Promise<void> {
    try {
      const data = (await chrome.storage.local.get(REWIND_SECONDS_KEY)) as StorageData;
      const sec = data?.[REWIND_SECONDS_KEY];
      if (typeof sec === 'number' && VALID_REWIND_SECONDS.includes(sec)) {
        this.rewindSeconds = sec;
      } else {
        this.rewindSeconds = DEFAULT_REWIND_SECONDS;
      }
      this.updateRewindUI();
    } catch (err) {
      console.error('Failed to load rewind seconds:', err);
    }
  }

  private updateRewindUI(): void {
    if (this.backSecondsLabel) {
      this.backSecondsLabel.textContent = `-${this.rewindSeconds}s`;
    }
    if (this.back10sBtn) {
      this.back10sBtn.title = `Rewind ${this.rewindSeconds} seconds (-${this.rewindSeconds}s)`;
      this.back10sBtn.setAttribute('aria-label', `Rewind ${this.rewindSeconds} seconds`);
    }

    if (this.rewindDropdownMenu) {
      const items = this.rewindDropdownMenu.querySelectorAll('.rewind-dropdown-item');
      items.forEach((item) => {
        const sec = parseInt(item.getAttribute('data-seconds') || '0', 10);
        if (sec === this.rewindSeconds) {
          item.classList.add('active');
          item.setAttribute('aria-selected', 'true');
        } else {
          item.classList.remove('active');
          item.setAttribute('aria-selected', 'false');
        }
      });
    }
  }

  private async setRewindSeconds(seconds: number): Promise<void> {
    if (!VALID_REWIND_SECONDS.includes(seconds)) return;
    this.rewindSeconds = seconds;
    this.updateRewindUI();
    this.closeRewindDropdown();
    try {
      await chrome.storage.local.set({ [REWIND_SECONDS_KEY]: seconds });
      this.showToast(`Rewind set to -${seconds}s`);
    } catch (err) {
      console.error('Failed to save rewind seconds:', err);
    }
  }

  private toggleRewindDropdown(): void {
    if (!this.rewindDropdownMenu) return;
    const isHidden = this.rewindDropdownMenu.classList.contains('hidden');
    if (isHidden) {
      this.openRewindDropdown();
    } else {
      this.closeRewindDropdown();
    }
  }

  private openRewindDropdown(): void {
    if (!this.rewindDropdownMenu || !this.rewindDropdownBtn) return;
    this.rewindDropdownMenu.classList.remove('hidden');
    this.rewindDropdownBtn.classList.add('active');
    this.rewindDropdownBtn.setAttribute('aria-expanded', 'true');
  }

  private closeRewindDropdown(): void {
    if (!this.rewindDropdownMenu || !this.rewindDropdownBtn) return;
    this.rewindDropdownMenu.classList.add('hidden');
    this.rewindDropdownBtn.classList.remove('active');
    this.rewindDropdownBtn.setAttribute('aria-expanded', 'false');
  }

  private async initDetachedWindowTracking(): Promise<void> {
    try {
      const currentWin = await chrome.windows.getCurrent();
      if (typeof currentWin.left === 'number') this.currentDetachedLeft = currentWin.left;
      if (typeof currentWin.top === 'number') this.currentDetachedTop = currentWin.top;

      if (currentWin.id) {
        await chrome.storage.local.set({
          [WINDOW_STATE_KEY]: 'freely-positioned',
          [DETACHED_WINDOW_ID_KEY]: currentWin.id,
        });
        await chrome.action.setPopup({ popup: '' });
      }

      let windowResizeTimeout: ReturnType<typeof setTimeout> | null = null;
      window.addEventListener('resize', () => {
        this.syncHighlights();
        if (windowResizeTimeout) clearTimeout(windowResizeTimeout);
        windowResizeTimeout = setTimeout(async () => {
          const w = window.outerWidth;
          const h = window.outerHeight;
          if (w >= MIN_WIDTH && h >= MIN_HEIGHT) {
            await chrome.storage.local.set({
              [DETACHED_SIZE_KEY]: { width: w, height: h },
            });
          }
        }, 200);
      });
    } catch (err) {
      console.error('Failed to init detached window tracking:', err);
    }
  }

  private async loadPopupSize(): Promise<void> {
    try {
      if (this.isDetachedMode) {
        document.body.style.width = '100vw';
        document.body.style.height = '100vh';
        return;
      }

      const data = (await chrome.storage.local.get([SNAPPED_SIZE_KEY, POPUP_SIZE_KEY])) as StorageData;
      const size = data?.[SNAPPED_SIZE_KEY] || data?.swiftJotPopupSize;
      if (size && typeof size.width === 'number' && typeof size.height === 'number') {
        const w = Math.min(Math.max(size.width, MIN_WIDTH), MAX_WIDTH);
        const h = Math.min(Math.max(size.height, MIN_HEIGHT), MAX_HEIGHT);
        document.body.style.width = `${w}px`;
        document.body.style.height = `${h}px`;
      } else {
        document.body.style.width = `${DEFAULT_WIDTH}px`;
        document.body.style.height = `${DEFAULT_HEIGHT}px`;
      }
    } catch (err) {
      console.error('Failed to load popup size:', err);
    }
  }

  private async savePopupSize(width: number, height: number): Promise<void> {
    try {
      if (this.isDetachedMode) {
        await chrome.storage.local.set({ [DETACHED_SIZE_KEY]: { width, height } });
      } else {
        await chrome.storage.local.set({
          [SNAPPED_SIZE_KEY]: { width, height },
          [POPUP_SIZE_KEY]: { width, height },
        });
      }
    } catch (err) {
      console.error('Failed to save popup size:', err);
    }
  }

  private async switchToFreelyPositioned(targetLeft?: number, targetTop?: number): Promise<void> {
    await this.saveNote(this.textarea.value);

    // Save and remember the current snapped window size
    const snappedWidth = document.body.offsetWidth || DEFAULT_WIDTH;
    const snappedHeight = document.body.offsetHeight || DEFAULT_HEIGHT;
    await chrome.storage.local.set({
      [SNAPPED_SIZE_KEY]: { width: snappedWidth, height: snappedHeight },
      [POPUP_SIZE_KEY]: { width: snappedWidth, height: snappedHeight },
    });

    let left = targetLeft;
    let top = targetTop;

    if (typeof left !== 'number' || typeof top !== 'number') {
      const savedPos = (await chrome.storage.local.get(DETACHED_POS_KEY)) as StorageData;
      const pos = savedPos?.[DETACHED_POS_KEY];
      if (pos && typeof pos.left === 'number' && typeof pos.top === 'number') {
        left = pos.left;
        top = pos.top;
      } else {
        left = window.screenX || 100;
        top = window.screenY || 100;
      }
    }

    const savedSize = (await chrome.storage.local.get(DETACHED_SIZE_KEY)) as StorageData;
    const detachedSize = savedSize?.[DETACHED_SIZE_KEY];
    const width = detachedSize && typeof detachedSize.width === 'number'
      ? detachedSize.width
      : snappedWidth;
    const height = detachedSize && typeof detachedSize.height === 'number'
      ? detachedSize.height
      : snappedHeight;

    try {
      const win = await chrome.windows.create({
        url: chrome.runtime.getURL('src/popup/popup.html?mode=detached'),
        type: 'popup',
        left: Math.round(left),
        top: Math.round(top),
        width: Math.round(width),
        height: Math.round(height),
        focused: true,
      });

      if (win?.id) {
        await chrome.storage.local.set({
          [WINDOW_STATE_KEY]: 'freely-positioned',
          [DETACHED_WINDOW_ID_KEY]: win.id,
          [DETACHED_POS_KEY]: { left: Math.round(left), top: Math.round(top) },
        });
        await chrome.action.setPopup({ popup: '' });
      }
    } catch (err) {
      console.error('Failed to create detached window:', err);
    }

    window.close();
  }

  private async switchToSnapped(): Promise<void> {
    await this.saveNote(this.textarea.value);

    try {
      const currentWin = await chrome.windows.getCurrent();
      if (currentWin) {
        if (typeof currentWin.left === 'number' && typeof currentWin.top === 'number') {
          await chrome.storage.local.set({
            [DETACHED_POS_KEY]: { left: currentWin.left, top: currentWin.top },
          });
        }
        if (typeof currentWin.width === 'number' && typeof currentWin.height === 'number') {
          await chrome.storage.local.set({
            [DETACHED_SIZE_KEY]: { width: currentWin.width, height: currentWin.height },
          });
        }
      }
    } catch (err) {
      console.error('Failed to get current window bounds:', err);
    }

    await chrome.storage.local.set({
      [WINDOW_STATE_KEY]: 'snapped',
      [DETACHED_WINDOW_ID_KEY]: null,
    });

    await chrome.action.setPopup({ popup: 'src/popup/popup.html' });
    chrome.runtime.sendMessage({ type: 'SNAP_TO_BUTTON' });

    window.close();
  }

  private setupTitleBarDrag(): void {
    const header = document.querySelector('.app-header') as HTMLElement;
    if (!header) return;

    let isDragging = false;
    let startScreenMouseX = 0;
    let startScreenMouseY = 0;
    let startOuterX = 0;
    let startOuterY = 0;
    let rafId: number | null = null;
    let pendingLeft: number | null = null;
    let pendingTop: number | null = null;

    header.addEventListener('pointerdown', async (e: PointerEvent) => {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement;
      if (target.closest('.header-actions') || target.closest('button')) {
        return;
      }

      startScreenMouseX = e.screenX;
      startScreenMouseY = e.screenY;

      if (this.isDetachedMode) {
        e.preventDefault();
        try {
          header.setPointerCapture(e.pointerId);
        } catch { }
        isDragging = true;
        header.classList.add('dragging');

        if (typeof this.currentDetachedLeft === 'number' && typeof this.currentDetachedTop === 'number') {
          startOuterX = this.currentDetachedLeft;
          startOuterY = this.currentDetachedTop;
        } else {
          startOuterX = window.screenX;
          startOuterY = window.screenY;
        }
      } else {
        isDragging = true;
        try {
          header.setPointerCapture(e.pointerId);
        } catch { }
        startOuterX = window.screenX;
        startOuterY = window.screenY;
      }
    });

    header.addEventListener('pointermove', async (e: PointerEvent) => {
      if (!isDragging) return;

      if (!this.isDetachedMode) {
        const dist = Math.hypot(e.screenX - startScreenMouseX, e.screenY - startScreenMouseY);
        if (dist >= 5) {
          isDragging = false;
          try {
            header.releasePointerCapture(e.pointerId);
          } catch { }

          const deltaX = e.screenX - startScreenMouseX;
          const deltaY = e.screenY - startScreenMouseY;
          const targetLeft = Math.round(startOuterX + deltaX);
          const targetTop = Math.round(startOuterY + deltaY);

          await this.switchToFreelyPositioned(targetLeft, targetTop);
        }
        return;
      }

      e.preventDefault();
      const deltaX = e.screenX - startScreenMouseX;
      const deltaY = e.screenY - startScreenMouseY;
      const targetLeft = Math.round(startOuterX + deltaX);
      const targetTop = Math.round(startOuterY + deltaY);

      this.currentDetachedLeft = targetLeft;
      this.currentDetachedTop = targetTop;
      pendingLeft = targetLeft;
      pendingTop = targetTop;

      if (rafId === null) {
        rafId = requestAnimationFrame(async () => {
          rafId = null;
          if (pendingLeft !== null && pendingTop !== null && isDragging) {
            const currentWin = await chrome.windows.getCurrent();
            if (currentWin.id) {
              await chrome.windows.update(currentWin.id, {
                left: pendingLeft,
                top: pendingTop,
              }).catch(() => { });
            }
          }
        });
      }
    });

    const stopDrag = async (e: PointerEvent) => {
      if (!isDragging) return;
      isDragging = false;
      try {
        header.releasePointerCapture(e.pointerId);
      } catch { }
      header.classList.remove('dragging');

      if (this.isDetachedMode && pendingLeft !== null && pendingTop !== null) {
        await chrome.storage.local.set({
          [DETACHED_POS_KEY]: { left: pendingLeft, top: pendingTop },
        });
      }
    };

    header.addEventListener('pointerup', stopDrag);
    header.addEventListener('pointercancel', stopDrag);
  }

  private setupStorageSync(): void {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes[STORAGE_KEY]) {
        const newVal = changes[STORAGE_KEY].newValue;
        if (typeof newVal === 'string' && newVal !== this.textarea.value) {
          const start = this.textarea.selectionStart;
          const end = this.textarea.selectionEnd;
          this.textarea.value = newVal;
          this.textarea.setSelectionRange(start, end);
          this.updateCounters(newVal);
          this.syncHighlights();
        }
      }
    });
  }

  private async loadLoopState(): Promise<void> {
    try {
      const data = (await chrome.storage.local.get(LOOP_STATE_KEY)) as StorageData;
      const state = data?.[LOOP_STATE_KEY];
      if (state) {
        this.posA = typeof state.posA === 'number' ? state.posA : null;
        this.posB = typeof state.posB === 'number' ? state.posB : null;
        this.timestampA = typeof state.timestampA === 'string' ? state.timestampA : null;
        this.timestampB = typeof state.timestampB === 'string' ? state.timestampB : null;
        this.isLooping = Boolean(state.isLooping);

        if (this.posA !== null && this.timestampA) {
          this.labelPosA.textContent = formatShortDisplay(this.posA);
          this.setABtn.classList.add('has-value');
          this.setABtn.title = `A set to ${this.timestampA} (Alt+Click to clear)`;
        }

        if (this.posB !== null && this.timestampB) {
          this.labelPosB.textContent = formatShortDisplay(this.posB);
          this.setBBtn.classList.add('has-value');
          this.setBBtn.title = `B set to ${this.timestampB} (Alt+Click to clear)`;
        }

        if (this.isLooping) {
          this.loopToggleBtn.classList.add('active');
          this.loopToggleBtn.setAttribute('aria-pressed', 'true');
          this.loopToggleBtn.title = 'A-B Loop ON (Click to turn OFF)';
        }
      }
    } catch (err) {
      console.error('Failed to load loop state:', err);
    }
  }

  private async saveLoopState(): Promise<void> {
    try {
      const state: LoopState = {
        posA: this.posA,
        posB: this.posB,
        timestampA: this.timestampA,
        timestampB: this.timestampB,
        isLooping: this.isLooping,
      };
      await chrome.storage.local.set({ [LOOP_STATE_KEY]: state });
    } catch (err) {
      console.error('Failed to save loop state:', err);
    }
  }

  private setupResizeHandles(): void {
    this.setupSingleResizeHandle(this.resizeHandleRight, 'right');
    this.setupSingleResizeHandle(this.resizeHandleLeft, 'left');

    const resetToDefault = async () => {
      if (this.isDetachedMode) {
        const currentWin = await chrome.windows.getCurrent();
        if (currentWin.id) {
          await chrome.windows.update(currentWin.id, {
            width: DEFAULT_WIDTH,
            height: DEFAULT_HEIGHT,
          }).catch(() => { });
        }
        await chrome.storage.local.set({
          [DETACHED_SIZE_KEY]: { width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT },
        });
      } else {
        document.body.style.width = `${DEFAULT_WIDTH}px`;
        document.body.style.height = `${DEFAULT_HEIGHT}px`;
        await this.savePopupSize(DEFAULT_WIDTH, DEFAULT_HEIGHT);
      }
      this.syncHighlights();
      this.showToast('Reset window to default size');
    };

    this.resizeHandleLeft.addEventListener('dblclick', resetToDefault);
    this.resizeHandleRight.addEventListener('dblclick', resetToDefault);
  }

  private setupSingleResizeHandle(handle: HTMLButtonElement, side: 'left' | 'right'): void {
    let isDragging = false;
    let startX = 0;
    let startY = 0;
    let startWidth = 0;
    let startHeight = 0;
    let currentWidth = DEFAULT_WIDTH;
    let currentHeight = DEFAULT_HEIGHT;
    let resizeRafId: number | null = null;
    let pendingResizeWidth: number | null = null;
    let pendingResizeHeight: number | null = null;

    handle.addEventListener('pointerdown', (e: PointerEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      isDragging = true;
      try {
        handle.setPointerCapture(e.pointerId);
      } catch {
        // Fallback if pointer capture is unsupported
      }
      handle.classList.add('resizing');
      document.body.style.userSelect = 'none';

      startX = e.clientX;
      startY = e.clientY;
      startWidth = document.body.offsetWidth || window.innerWidth;
      startHeight = document.body.offsetHeight || window.innerHeight;
      currentWidth = startWidth;
      currentHeight = startHeight;
    });

    handle.addEventListener('pointermove', (e: PointerEvent) => {
      if (!isDragging) return;
      e.preventDefault();

      const deltaX = side === 'right' ? e.clientX - startX : startX - e.clientX;
      const deltaY = e.clientY - startY;

      if (this.isDetachedMode) {
        currentWidth = Math.max(startWidth + deltaX, MIN_WIDTH);
        currentHeight = Math.max(startHeight + deltaY, MIN_HEIGHT);

        pendingResizeWidth = Math.round(currentWidth);
        pendingResizeHeight = Math.round(currentHeight);

        if (resizeRafId === null) {
          resizeRafId = requestAnimationFrame(async () => {
            resizeRafId = null;
            if (pendingResizeWidth !== null && pendingResizeHeight !== null && isDragging) {
              const currentWin = await chrome.windows.getCurrent();
              if (currentWin.id) {
                await chrome.windows.update(currentWin.id, {
                  width: pendingResizeWidth,
                  height: pendingResizeHeight,
                }).catch(() => { });
              }
            }
          });
        }
      } else {
        currentWidth = Math.min(Math.max(startWidth + deltaX, MIN_WIDTH), MAX_WIDTH);
        currentHeight = Math.min(Math.max(startHeight + deltaY, MIN_HEIGHT), MAX_HEIGHT);

        document.body.style.width = `${currentWidth}px`;
        document.body.style.height = `${currentHeight}px`;
      }

      this.syncHighlights();
    });

    const stopResize = async (e: PointerEvent) => {
      if (!isDragging) return;
      isDragging = false;
      try {
        handle.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
      handle.classList.remove('resizing');
      document.body.style.userSelect = '';

      if (this.isDetachedMode) {
        await chrome.storage.local.set({
          [DETACHED_SIZE_KEY]: {
            width: Math.round(currentWidth),
            height: Math.round(currentHeight),
          },
        });
      } else {
        await this.savePopupSize(currentWidth, currentHeight);
      }
      this.syncHighlights();
    };

    handle.addEventListener('pointerup', stopResize);
    handle.addEventListener('pointercancel', stopResize);
  }

  private async loadNote(): Promise<void> {
    try {
      const data = (await chrome.storage.local.get(STORAGE_KEY)) as StorageData;
      if (typeof data.swiftJotNote === 'string') {
        this.textarea.value = data.swiftJotNote;
      }
    } catch (error) {
      console.error('Failed to load note from storage:', error);
    }
  }

  private bindEvents(): void {
    this.textarea.addEventListener('input', () => {
      this.handleInput();
      this.checkCursorTimestamp();
    });

    this.textarea.addEventListener('scroll', () => {
      this.highlightLayer.scrollTop = this.textarea.scrollTop;
      this.highlightLayer.scrollLeft = this.textarea.scrollLeft;
    });

    this.textarea.addEventListener('click', async (e: MouseEvent) => {
      await this.handleTextareaClick(e);
    });

    this.textarea.addEventListener('keyup', () => {
      this.checkCursorTimestamp();
    });

    this.quickJumpBtn.addEventListener('click', async () => {
      if (this.jumpTarget == undefined) {
        return;
      }
      switch (this.jumpTarget.type) {
        case 'timestamp':
          await this.seekVideo(this.jumpTarget.value);
          break;
        case 'youtube':
          await this.openYouTubeVideo(this.jumpTarget.value);
          break;
        case 'facebook':
          await this.openFacebookUrl(this.jumpTarget.value);
          break;
        case 'local-media':
          await this.openLocalMedia(this.jumpTarget.value);
          break;
      }
    });

    this.back10sBtn.addEventListener('click', async () => {
      await this.handleRewind();
    });

    this.back10sBtn.addEventListener('contextmenu', (e: MouseEvent) => {
      e.preventDefault();
      this.toggleRewindDropdown();
    });

    this.rewindDropdownBtn.addEventListener('click', (e: MouseEvent) => {
      e.stopPropagation();
      this.toggleRewindDropdown();
    });

    this.rewindDropdownMenu.addEventListener('click', async (e: MouseEvent) => {
      const target = (e.target as HTMLElement).closest('.rewind-dropdown-item') as HTMLElement | null;
      if (target) {
        const sec = parseInt(target.getAttribute('data-seconds') || '10', 10);
        await this.setRewindSeconds(sec);
      }
    });

    document.addEventListener('click', (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest('.rewind-group')) {
        this.closeRewindDropdown();
      }
    });

    this.playPauseBtn.addEventListener('click', async () => {
      await this.handlePlayPause();
    });

    this.setABtn.addEventListener('click', async (e: MouseEvent) => {
      await this.handleSetA(e);
    });

    this.setBBtn.addEventListener('click', async (e: MouseEvent) => {
      await this.handleSetB(e);
    });

    this.setABtn.addEventListener('contextmenu', async (e: MouseEvent) => {
      e.preventDefault();
      await this.handleSetA(new MouseEvent('click', { altKey: true }));
    });

    this.setBBtn.addEventListener('contextmenu', async (e: MouseEvent) => {
      e.preventDefault();
      await this.handleSetB(new MouseEvent('click', { altKey: true }));
    });

    this.loopToggleBtn.addEventListener('click', async () => {
      await this.handleToggleLoop();
    });

    this.mediaLinkBtn.addEventListener('click', async () => {
      await this.insertMediaLink();
    });

    this.timestampBtn.addEventListener('click', async () => {
      await this.insertTimestamp();
    });

    this.copyBtn.addEventListener('click', async () => {
      await this.copyToClipboard();
    });

    this.clearBtn.addEventListener('click', async () => {
      await this.clearNote();
    });

    this.windowStateBtn.addEventListener('click', async () => {
      if (this.isDetachedMode) {
        await this.switchToSnapped();
      } else {
        await this.switchToFreelyPositioned();
      }
    });

    document.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Escape' && this.rewindDropdownMenu && !this.rewindDropdownMenu.classList.contains('hidden')) {
        this.closeRewindDropdown();
        return;
      }
      if (e.altKey && (e.key === 't' || e.key === 'T')) {
        e.preventDefault();
        this.insertTimestamp();
      } else if (e.altKey && (e.key === 'w' || e.key === 'W')) {
        e.preventDefault();
        if (this.isDetachedMode) {
          this.switchToSnapped();
        } else {
          this.switchToFreelyPositioned();
        }
      } else if (e.altKey && (e.key === 'p' || e.key === 'P')) {
        e.preventDefault();
        this.handlePlayPause();
      } else if (e.altKey && (e.key === 'j' || e.key === 'J')) {
        e.preventDefault();
        this.quickJumpBtn.click();
      } else if (
        e.altKey &&
        (e.key === 'm' ||
          e.key === 'M' ||
          e.key === 'y' ||
          e.key === 'Y' ||
          e.key === 'l' ||
          e.key === 'L' ||
          e.key === 'f' ||
          e.key === 'F')
      ) {
        e.preventDefault();
        this.insertMediaLink();
      }
    });
  }

  private getAtCursorTimestamp(): string | null {
    const start = this.textarea.selectionStart;
    const end = this.textarea.selectionEnd;
    const text = this.textarea.value;

    if (start !== end) {
      const sel = text.substring(Math.min(start, end), Math.max(start, end)).trim();
      const match = sel.match(/\b\d{2}:\d{2}:\d{2}\.\d{3}\b/);
      if (match) return match[0];

      const matchFlex = sel.match(/\b(?:(\d{1,2}):)?([0-5]?\d):([0-5]\d)(?:\.(\d{1,3}))?\b/);
      if (matchFlex) {
        const h = parseInt(matchFlex[1] || '0', 10);
        const m = parseInt(matchFlex[2], 10);
        const s = parseInt(matchFlex[3], 10);
        const ms = parseInt((matchFlex[4] || '0').padEnd(3, '0').slice(0, 3), 10);
        const pad = (n: number, z = 2) => String(n).padStart(z, '0');
        return `${pad(h)}:${pad(m)}:${pad(s)}.${pad(ms, 3)}`;
      }
    }
    return getTimestampAtPosition(text, start);
  }

  private async handleSetA(e?: MouseEvent): Promise<void> {
    if (e && (e.altKey || e.ctrlKey || e.metaKey)) {
      this.posA = null;
      this.timestampA = null;
      this.labelPosA.textContent = '--:--';
      this.setABtn.classList.remove('has-value');
      this.setABtn.title = 'Set A position (select timestamp in text first)';
      await this.saveLoopState();
      await this.syncLoopSettingsToTab();
      this.showToast('Cleared position A');
      return;
    }

    const ts = this.getAtCursorTimestamp() ?? (await this.getCurrentMediaTime());
    if (!ts) {
      if (this.posA !== null && this.timestampA) {
        this.showToast(`A is at ${this.timestampA}. Select a timestamp to change.`);
      } else {
        this.showToast('Select a timestamp in the note to set A');
      }
      return;
    }

    this.timestampA = ts;
    this.posA = parseTimestampToSeconds(ts);
    this.labelPosA.textContent = formatShortDisplay(this.posA);
    this.setABtn.classList.add('has-value');
    this.setABtn.title = `A set to ${ts} (Alt+Click to clear)`;

    await this.saveLoopState();
    await this.syncLoopSettingsToTab();
    this.showToast(`Set A: ${ts}`);
  }

  private async handleSetB(e?: MouseEvent): Promise<void> {
    if (e && (e.altKey || e.ctrlKey || e.metaKey)) {
      this.posB = null;
      this.timestampB = null;
      this.labelPosB.textContent = '--:--';
      this.setBBtn.classList.remove('has-value');
      this.setBBtn.title = 'Set B position (select timestamp in text first)';
      await this.saveLoopState();
      await this.syncLoopSettingsToTab();
      this.showToast('Cleared position B');
      return;
    }

    const ts = this.getAtCursorTimestamp() ?? (await this.getCurrentMediaTime());
    if (!ts) {
      if (this.posB !== null && this.timestampB) {
        this.showToast(`B is at ${this.timestampB}. Select a timestamp to change.`);
      } else {
        this.showToast('Select a timestamp in the note to set B');
      }
      return;
    }

    this.timestampB = ts;
    this.posB = parseTimestampToSeconds(ts);
    this.labelPosB.textContent = formatShortDisplay(this.posB);
    this.setBBtn.classList.add('has-value');
    this.setBBtn.title = `B set to ${ts} (Alt+Click to clear)`;

    await this.saveLoopState();
    await this.syncLoopSettingsToTab();
    this.showToast(`Set B: ${ts}`);
  }

  private async handleToggleLoop(): Promise<void> {
    this.isLooping = !this.isLooping;
    this.loopToggleBtn.classList.toggle('active', this.isLooping);
    this.loopToggleBtn.setAttribute('aria-pressed', String(this.isLooping));
    this.loopToggleBtn.title = this.isLooping
      ? 'A-B Loop ON (Click to turn OFF)'
      : 'A-B Loop OFF (Click to turn ON)';

    await this.saveLoopState();
    await this.syncLoopSettingsToTab();
    this.showToast(this.isLooping ? 'A-B Loop: ON' : 'A-B Loop: OFF');
  }

  private updatePlayPauseButtonUI(isPlaying: boolean): void {
    if (isPlaying) {
      this.playIcon.classList.add('hidden');
      this.pauseIcon.classList.remove('hidden');
      this.playPauseText.textContent = 'Pause';
      this.playPauseBtn.classList.add('is-playing');
      this.playPauseBtn.title = 'Pause media (Alt+P)';
    } else {
      this.playIcon.classList.remove('hidden');
      this.pauseIcon.classList.add('hidden');
      this.playPauseText.textContent = 'Play';
      this.playPauseBtn.classList.remove('is-playing');
      this.playPauseBtn.title = 'Play media (Alt+P)';
    }
  }

  private async getActiveTab(): Promise<chrome.tabs.Tab | null> {
    try {
      if (this.isDetachedMode) {
        const normalWindows = await chrome.windows.getAll({ windowTypes: ['normal'] });
        const focusedNormal = normalWindows.find((w) => w.focused);
        if (focusedNormal?.id) {
          const [tab] = await chrome.tabs.query({ active: true, windowId: focusedNormal.id });
          if (tab) return tab;
        }
        const lastFocused = await chrome.windows.getLastFocused({ windowTypes: ['normal'] }).catch(() => null);
        if (lastFocused?.id) {
          const [tab] = await chrome.tabs.query({ active: true, windowId: lastFocused.id });
          if (tab) return tab;
        }
        if (normalWindows[0]?.id) {
          const [tab] = await chrome.tabs.query({ active: true, windowId: normalWindows[0].id });
          if (tab) return tab;
        }
      }
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      return tab || null;
    } catch (err) {
      console.error('Failed to get active tab:', err);
      return null;
    }
  }

  private async handlePlayPause(): Promise<void> {
    try {
      const tab = await this.getActiveTab();
      if (!tab || !tab.id) {
        this.showToast('No active tab found');
        return;
      }

      if (tab.url?.startsWith('file://')) {
        const isAllowed = await chrome.extension.isAllowedFileSchemeAccess().catch(() => false);
        if (!isAllowed) {
          this.showToast('Enable "Allow access to file URLs" in chrome://extensions');
          return;
        }
      }

      const posA = this.posA;
      const posB = this.posB;
      const isLooping = this.isLooping;

      const results = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        args: [posA, posB, isLooping],
        func: (a: number | null, b: number | null, loop: boolean) => {
          function findMedia(): HTMLMediaElement | null {
            const yt = document.querySelector('video.html5-main-video') as HTMLVideoElement | null;
            if (yt) return yt;
            const all = Array.from(document.querySelectorAll('video, audio')) as HTMLMediaElement[];
            if (all.length === 0) return null;
            const playing = all.find((m) => !m.paused && m.currentTime > 0);
            if (playing) return playing;
            const progress = all.find((m) => m.currentTime > 0);
            if (progress) return progress;
            return all[0];
          }

          const media = findMedia();
          if (!media) return { success: false, reason: 'No media player found in tab' };

          const win = window as any;
          win.__swiftJotLoopSettings = { posA: a, posB: b, isLooping: loop };
          if (win.__swiftJotVscodeLoopInterval) {
            clearInterval(win.__swiftJotVscodeLoopInterval);
            win.__swiftJotVscodeLoopInterval = null;
          }

          if (!media.paused) {
            media.pause();
            if (win.__swiftJotLoopInterval) {
              clearInterval(win.__swiftJotLoopInterval);
              win.__swiftJotLoopInterval = null;
            }
            return { success: true, isPlaying: false, currentTime: media.currentTime };
          }

          const startA = a !== null ? Math.max(a, 0) : null;
          const endB = b !== null ? Math.min(b, media.duration || Infinity) : null;

          if (startA !== null) {
            if (media.currentTime < startA || (endB !== null && media.currentTime >= endB)) {
              media.currentTime = startA;
            }
          }

          if (win.__swiftJotLoopInterval) {
            clearInterval(win.__swiftJotLoopInterval);
            win.__swiftJotLoopInterval = null;
          }

          const checkBoundary = () => {
            const s = win.__swiftJotLoopSettings || { posA: a, posB: b, isLooping: loop };
            const currA = s.posA !== null ? Math.max(s.posA, 0) : 0;
            const currB = s.posB !== null ? Math.min(s.posB, media.duration || Infinity) : null;
            const currLoop = s.isLooping;

            if (currB !== null && media.currentTime >= currB) {
              if (currLoop) {
                media.currentTime = currA;
                media.play().catch(() => { });
              } else {
                media.currentTime = currB;
                media.pause();
                if (win.__swiftJotLoopInterval) {
                  clearInterval(win.__swiftJotLoopInterval);
                  win.__swiftJotLoopInterval = null;
                }
              }
            } else if (currLoop && media.ended) {
              media.currentTime = currA;
              media.play().catch(() => { });
            }
          };

          win.__swiftJotLoopInterval = setInterval(checkBoundary, 35);

          const onMediaPause = () => {
            if (win.__swiftJotLoopInterval) {
              clearInterval(win.__swiftJotLoopInterval);
              win.__swiftJotLoopInterval = null;
            }
            media.removeEventListener('pause', onMediaPause);
          };
          media.addEventListener('pause', onMediaPause);

          media.play().catch(() => { });
          return { success: true, isPlaying: true, currentTime: media.currentTime };
        },
      });

      const res = results?.[0]?.result;
      if (res && res.success) {
        this.isPlaying = !!res.isPlaying;
        this.updatePlayPauseButtonUI(this.isPlaying);
        if (this.isPlaying) {
          const info = this.isLooping ? 'Playing (A-B Loop ON)' : 'Playing';
          this.showToast(info);
        } else {
          this.showToast('Paused');
        }
      } else {
        this.showToast(res?.reason || 'No media player found');
      }
    } catch (err) {
      console.error('Failed to toggle play/pause:', err);
      this.showToast('Failed to control playback');
    }
  }

  private async handleRewind(): Promise<void> {
    try {
      const tab = await this.getActiveTab();
      if (!tab || !tab.id) {
        this.showToast('No active tab found');
        return;
      }

      if (tab.url?.startsWith('file://')) {
        const isAllowed = await chrome.extension.isAllowedFileSchemeAccess().catch(() => false);
        if (!isAllowed) {
          this.showToast('Enable "Allow access to file URLs" in chrome://extensions');
          return;
        }
      }

      const boundA = this.posA;
      const rewindSecs = this.rewindSeconds;

      const results = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        args: [boundA, rewindSecs],
        func: (boundAVal: number | null, rewindAmount: number) => {
          function findMedia(): HTMLMediaElement | null {
            const yt = document.querySelector('video.html5-main-video') as HTMLVideoElement | null;
            if (yt) return yt;
            const all = Array.from(document.querySelectorAll('video, audio')) as HTMLMediaElement[];
            if (all.length === 0) return null;
            const playing = all.find((m) => !m.paused && m.currentTime > 0);
            if (playing) return playing;
            const progress = all.find((m) => m.currentTime > 0);
            if (progress) return progress;
            return all[0];
          }

          const media = findMedia();
          if (!media) return { success: false, reason: 'No media player found in tab' };

          const minA = boundAVal !== null ? Math.max(boundAVal, 0) : 0;
          const targetTime = Math.max(media.currentTime - rewindAmount, minA);
          media.currentTime = targetTime;
          media.dispatchEvent(new Event('seeking', { bubbles: true }));
          media.dispatchEvent(new Event('seeked', { bubbles: true }));
          media.dispatchEvent(new Event('timeupdate', { bubbles: true }));

          return { success: true, newTime: media.currentTime };
        },
      });

      const res = results?.[0]?.result;
      if (res && res.success && typeof res.newTime === 'number') {
        const formatted = formatShortDisplay(res.newTime);
        this.showToast(`Rewound -${rewindSecs}s (${formatted})`);
      } else {
        this.showToast(res?.reason || 'No media player found in tab');
      }
    } catch (err) {
      console.error(`Failed to rewind ${this.rewindSeconds}s:`, err);
      this.showToast('Failed to rewind');
    }
  }

  private async syncLoopSettingsToTab(): Promise<void> {
    try {
      const tab = await this.getActiveTab();
      if (!tab || !tab.id) return;

      if (tab.url?.startsWith('file://')) {
        const isAllowed = await chrome.extension.isAllowedFileSchemeAccess().catch(() => false);
        if (!isAllowed) return;
      }

      const posA = this.posA;
      const posB = this.posB;
      const isLooping = this.isLooping;

      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        args: [posA, posB, isLooping],
        func: (a: number | null, b: number | null, loop: boolean) => {
          const win = window as any;
          win.__swiftJotLoopSettings = { posA: a, posB: b, isLooping: loop };
          if (win.__swiftJotVscodeLoopInterval) {
            clearInterval(win.__swiftJotVscodeLoopInterval);
            win.__swiftJotVscodeLoopInterval = null;
          }

          if ((loop || b !== null) && !win.__swiftJotLoopInterval) {
            function findMedia(): HTMLMediaElement | null {
              const yt = document.querySelector('video.html5-main-video') as HTMLVideoElement | null;
              if (yt) return yt;
              const all = Array.from(document.querySelectorAll('video, audio')) as HTMLMediaElement[];
              if (all.length === 0) return null;
              const playing = all.find((m) => !m.paused && m.currentTime > 0);
              if (playing) return playing;
              return all[0];
            }
            const media = findMedia();
            if (media && !media.paused) {
              win.__swiftJotLoopInterval = setInterval(() => {
                const s = win.__swiftJotLoopSettings;
                if (!s) return;
                const currA = s.posA !== null ? Math.max(s.posA, 0) : 0;
                const currB = s.posB !== null ? Math.min(s.posB, media.duration || Infinity) : null;
                if (currB !== null && media.currentTime >= currB) {
                  if (s.isLooping) {
                    media.currentTime = currA;
                    media.play().catch(() => { });
                  } else {
                    media.currentTime = currB;
                    media.pause();
                    if (win.__swiftJotLoopInterval) {
                      clearInterval(win.__swiftJotLoopInterval);
                      win.__swiftJotLoopInterval = null;
                    }
                  }
                } else if (s.isLooping && media.ended) {
                  media.currentTime = currA;
                  media.play().catch(() => { });
                }
              }, 35);
            }
          }
        },
      });
    } catch {
      // Ignore
    }
  }

  private async checkActiveMediaStatus(): Promise<void> {
    try {
      const tab = await this.getActiveTab();
      if (!tab) return;

      this.mediaLinkBtn.classList.remove('has-youtube', 'has-facebook', 'has-local-media', 'has-media');
      this.timestampBtn.classList.remove('has-media', 'has-youtube');

      if (isYouTubeUrl(tab.url)) {
        this.mediaLinkBtn.classList.add('has-youtube');
        this.mediaLinkBtn.title = 'Insert media link (Alt+M) • YouTube video detected';
        this.timestampBtn.classList.add('has-media');
        this.timestampBtn.title = 'Insert media timestamp (Alt+T) • YouTube video detected';
      } else if (isFacebookUrl(tab.url)) {
        this.mediaLinkBtn.classList.add('has-facebook');
        const isReel = !!(tab.url && (tab.url.includes('/reel/') || tab.url.includes('/reels/')));
        if (isReel) {
          this.mediaLinkBtn.title = 'Insert media link (Alt+M) • Facebook reel detected';
          this.timestampBtn.classList.add('has-media');
          this.timestampBtn.title = 'Insert media timestamp (Alt+T) • Facebook reel detected';
        } else {
          this.mediaLinkBtn.title = 'Insert media link (Alt+M) • Facebook video detected';
          this.timestampBtn.classList.add('has-media');
          this.timestampBtn.title = 'Insert media timestamp (Alt+T) • Facebook video detected';
        }
      } else if (tab.url?.startsWith('file://')) {
        this.mediaLinkBtn.classList.add('has-local-media');
        this.mediaLinkBtn.title = 'Insert media link (Alt+M) • Local media detected';
        this.timestampBtn.classList.add('has-media');
        this.timestampBtn.title = 'Insert media timestamp (Alt+T) • Local media detected';
      }

      if (tab.id) {
        if (tab.url?.startsWith('file://')) {
          const isAllowed = await chrome.extension.isAllowedFileSchemeAccess().catch(() => false);
          if (!isAllowed) return;
        }

        try {
          const results = await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            func: () => {
              const yt = document.querySelector('video.html5-main-video') as HTMLVideoElement | null;
              if (yt) {
                return { hasMedia: true, paused: yt.paused };
              }
              const media = (document.querySelector('video') ||
                document.querySelector('audio')) as HTMLMediaElement | null;
              if (media) {
                return { hasMedia: true, paused: media.paused };
              }
              return { hasMedia: false, paused: true };
            },
          });

          const state = results?.[0]?.result;
          if (state && state.hasMedia) {
            this.isPlaying = !state.paused;
            this.updatePlayPauseButtonUI(this.isPlaying);
            if (!isYouTubeUrl(tab.url) && !isFacebookUrl(tab.url) && !tab.url?.startsWith('file://')) {
              this.mediaLinkBtn.classList.add('has-local-media');
              this.mediaLinkBtn.title = 'Insert media link (Alt+M) • Media player detected';
              this.timestampBtn.classList.add('has-media');
              this.timestampBtn.title = 'Insert media timestamp (Alt+T) • Media player detected';
            }
          } else {
            this.isPlaying = false;
            this.updatePlayPauseButtonUI(false);
            if (!isYouTubeUrl(tab.url) && !isFacebookUrl(tab.url) && !tab.url?.startsWith('file://')) {
              this.mediaLinkBtn.title = 'Insert media link (Alt+M)';
              this.timestampBtn.title = 'Insert media timestamp (Alt+T)';
            }
          }
        } catch {
          this.isPlaying = false;
          this.updatePlayPauseButtonUI(false);
        }
      }
    } catch (err) {
      console.error('Failed to check media status:', err);
    }
  }

  private async insertMediaLink(): Promise<void> {
    try {
      const tab = await this.getActiveTab();
      if (!tab || !tab.id) {
        this.showToast('No active tab found');
        return;
      }

      if (isYouTubeUrl(tab.url)) {
        await this.insertYouTubeVideoUrl();
        return;
      }

      if (isFacebookUrl(tab.url)) {
        await this.insertFacebookLink();
        return;
      }

      if (tab.url?.startsWith('file://')) {
        await this.insertLocalMediaLink(tab);
        return;
      }

      // Check if page contains video or audio element
      try {
        const results = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: () => {
            const media = (document.querySelector('video') ||
              document.querySelector('audio')) as HTMLMediaElement | null;
            if (!media) return null;
            const src = media.currentSrc || media.src || window.location.href;
            return {
              src,
              title: document.title,
            };
          },
        });

        const info = results?.[0]?.result;
        if (info && info.src) {
          if (info.src.startsWith('file://')) {
            await this.insertLocalMediaLink({
              ...tab,
              url: info.src,
              title: info.title || tab.title,
            });
            return;
          }

          const title = (info.title || tab.title || '').replace(/\s*-\s*Google Chrome$/i, '').trim();
          const textToInsert = title ? `${info.src} ${title}\n` : `${info.src}\n`;
          this.insertTextAtCursor(textToInsert);
          this.showToast('Inserted media link');
          return;
        }
      } catch {
        // Scripting not permitted or failed
      }

      this.showToast('No media detected in current tab');
    } catch (error) {
      console.error('Failed to insert media link:', error);
      this.showToast('Could not fetch media link');
    }
  }

  private async insertLocalMediaLink(tab: chrome.tabs.Tab): Promise<void> {
    try {
      const filePath = tab.url || '';
      let title = (tab.title || '').replace(/\s*-\s*Google Chrome$/i, '').trim();

      if (!title) {
        try {
          const pathname = new URL(filePath).pathname;
          const decoded = decodeURIComponent(pathname);
          const parts = decoded.split('/');
          title = parts[parts.length - 1] || '';
        } catch {
          const parts = decodeURIComponent(filePath).split('/');
          title = parts[parts.length - 1] || '';
        }
      }

      const textToInsert = title ? `${filePath} ${title}\n` : `${filePath}\n`;
      this.insertTextAtCursor(textToInsert);
      this.showToast(`Inserted: ${title || filePath}`);
    } catch (error) {
      console.error('Failed to insert local media link:', error);
      this.showToast('Could not insert local media link');
    }
  }

  private async openLocalMedia(rawUrlOrPath: string): Promise<void> {
    try {
      const targetUrl = normalizeToLocalFileUrl(rawUrlOrPath);

      // Check if user allowed file scheme access
      const isAllowed = await chrome.extension.isAllowedFileSchemeAccess().catch(() => false);
      if (!isAllowed) {
        this.showToast('Please enable "Allow access to file URLs" in chrome://extensions');
      }

      const tab = await this.getActiveTab();
      if (!tab || !tab.id) {
        await chrome.tabs.create({ windowId: tab?.windowId, url: targetUrl });
        this.showToast('Opening media in new tab...');
        return;
      }

      const tabId = tab.id;
      const currentDecoded = decodeURI(tab.url || '');
      const targetDecoded = decodeURI(targetUrl);

      if (currentDecoded === targetDecoded) {
        // Current tab is already at this media URL: play it directly
        await chrome.scripting
          .executeScript({
            target: { tabId },
            func: () => {
              const media = (document.querySelector('video') ||
                document.querySelector('audio')) as HTMLMediaElement | null;
              if (media) {
                media.play().catch(() => { });
              }
            },
          })
          .catch(() => { });
        this.showToast('Playing media in current tab...');
        return;
      }

      // Notify service worker to auto-play once navigation completes
      try {
        await chrome.runtime.sendMessage({
          type: 'ENSURE_PLAY_ON_LOAD',
          tabId,
        });
      } catch {
        // SW listener fallback
      }

      // Also listen in popup if still alive
      const playListener = (updatedTabId: number, changeInfo: chrome.tabs.OnUpdatedInfo) => {
        if (updatedTabId === tabId && changeInfo.status === 'complete') {
          chrome.tabs.onUpdated.removeListener(playListener);
          chrome.scripting
            .executeScript({
              target: { tabId },
              func: () => {
                const media = (document.querySelector('video') ||
                  document.querySelector('audio')) as HTMLMediaElement | null;
                if (media) {
                  media.play().catch(() => { });
                }
              },
            })
            .catch(() => { });
        }
      };
      chrome.tabs.onUpdated.addListener(playListener);
      setTimeout(() => chrome.tabs.onUpdated.removeListener(playListener), 15000);

      await chrome.tabs.update(tabId, { url: targetUrl });
      this.showToast('Loading and playing media in current tab...');
    } catch (error) {
      console.error('Failed to open local media:', error);
      this.showToast('Failed to load local media');
    }
  }

  private async insertYouTubeVideoUrl(): Promise<void> {
    try {
      const tab = await this.getActiveTab();
      if (!tab || !tab.id) {
        this.showToast('No active tab found');
        return;
      }

      if (!isYouTubeUrl(tab.url)) {
        this.showToast('Current tab is not YouTube');
        return;
      }

      let videoId = extractYouTubeVideoId(tab.url);
      let videoTitle = cleanYouTubeTitle(tab.title);

      // Query the tab page for accurate player video ID and clean video title
      try {
        const results = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: () => {
            const player = document.querySelector('#movie_player') as any;
            let id: string | null = null;
            let title: string | null = null;
            if (player && typeof player.getVideoData === 'function') {
              const data = player.getVideoData();
              id = data?.video_id || null;
              title = data?.title || null;
            }

            if (!title) {
              // Title format is like "(1) Title - YouTube" where (1) is the notification count and only exists if the notification count > 0 (when the notification bell exists notification).
              title = document.title.replace(/^\(\d+\)\s*/, '').replace(/ - YouTube$/, '');
            }

            const canonical = document.querySelector('link[rel="canonical"]')?.getAttribute('href');
            return {
              id,
              title,
              canonical,
              href: window.location.href,
              docTitle: document.title,
            };
          },
        });

        const pageData = results?.[0]?.result;
        if (pageData) {
          if (!videoId && pageData.id) {
            videoId = pageData.id;
          }
          if (!videoId && pageData.canonical) {
            videoId = extractYouTubeVideoId(pageData.canonical);
          }
          if (!videoId && pageData.href) {
            videoId = extractYouTubeVideoId(pageData.href);
          }

          if (pageData.title) {
            videoTitle = cleanYouTubeTitle(pageData.title);
          } else if (pageData.docTitle && !videoTitle) {
            videoTitle = cleanYouTubeTitle(pageData.docTitle);
          }
        }
      } catch (scriptErr) {
        console.error('Failed to query tab video data:', scriptErr);
      }

      if (!videoId) {
        this.showToast('No YouTube video detected');
        return;
      }

      const shortUrl = `youtu.be/${videoId}`;
      const textToInsert = videoTitle ? `${shortUrl} ${videoTitle}\n` : `${shortUrl}\n`;
      this.insertTextAtCursor(textToInsert);
      this.showToast(`Inserted: ${shortUrl}`);
    } catch (error) {
      console.error('Failed to insert YouTube video link:', error);
      this.showToast('Could not fetch video link');
    }
  }

  private async openYouTubeVideo(url: string): Promise<void> {
    try {
      const targetUrl = /^https?:\/\//i.test(url) ? url : `https://${url}`;
      const tab = await this.getActiveTab();
      if (tab && tab.id) {
        await chrome.tabs.update(tab.id, { url: targetUrl });
        this.showToast('Loading video in current window...');
      } else {
        await chrome.tabs.create({ windowId: tab?.windowId, url: targetUrl });
        this.showToast('Loading video...');
      }
    } catch (error) {
      console.error('Failed to open YouTube video:', error);
      this.showToast('Failed to load video');
    }
  }

  private async insertFacebookLink(): Promise<void> {
    try {
      const tab = await this.getActiveTab();
      if (!tab || !tab.id) {
        this.showToast('No active tab found');
        return;
      }

      if (!isFacebookUrl(tab.url)) {
        this.showToast('Current tab is not Facebook');
        return;
      }

      let targetUrl = tab.url;

      try {
        const results = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: () => {
            // 1. Check if current page is directly on a reel or has /reel/ in URL
            const reelPathMatch = window.location.pathname.match(/\/(?:reel|reels)\/([a-zA-Z0-9_-]+)/);
            if (reelPathMatch && reelPathMatch[1]) {
              return `https://www.facebook.com/reel/${reelPathMatch[1]}`;
            }

            // 2. Find active video (Reel, feed, dialog)
            const videos = Array.from(document.querySelectorAll('video')) as HTMLVideoElement[];
            let activeVideo: HTMLVideoElement | null = videos.find((v) => !v.paused && v.currentTime > 0) || null;
            if (!activeVideo && videos.length > 0) {
              const viewCenterX = window.innerWidth / 2;
              const viewCenterY = window.innerHeight / 2;
              let bestScore = -Infinity;
              for (const v of videos) {
                const rect = v.getBoundingClientRect();
                const visibleWidth = Math.max(0, Math.min(rect.right, window.innerWidth) - Math.max(rect.left, 0));
                const visibleHeight = Math.max(0, Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0));
                const visibleArea = visibleWidth * visibleHeight;
                if (visibleArea <= 0) continue;
                const distFromCenter = Math.hypot(rect.left + rect.width / 2 - viewCenterX, rect.top + rect.height / 2 - viewCenterY);
                let score = visibleArea - distFromCenter * 50;
                if (v.currentTime > 0) score += 50000;
                if (score > bestScore) {
                  bestScore = score;
                  activeVideo = v;
                }
              }
            }

            // 3. Check if active video container has a reel or video anchor
            if (activeVideo) {
              let el: HTMLElement | null = activeVideo;
              while (el && el !== document.body) {
                const reelAnchor = el.querySelector(
                  'a[href*="/reel/"], a[href*="/reels/"], a[href*="/share/r/"]'
                ) as HTMLAnchorElement | null;
                if (reelAnchor && reelAnchor.href) return reelAnchor.href;

                const videoAnchor = el.querySelector(
                  'a[href*="/watch/"], a[href*="/videos/"], a[href*="/posts/"], a[href*="permalink.php"], a[href*="story.php"]'
                ) as HTMLAnchorElement | null;
                if (videoAnchor && videoAnchor.href) return videoAnchor.href;

                el = el.parentElement;
              }
            }

            // 4. Check modal dialog first (theater mode)
            const dialog = document.querySelector('div[role="dialog"]');
            if (dialog) {
              const permalink = dialog.querySelector(
                'a[href*="/reel/"], a[href*="/reels/"], a[href*="/watch/"], a[href*="/videos/"], a[href*="/posts/"], a[href*="permalink.php"], a[href*="story.php"]'
              ) as HTMLAnchorElement | null;
              if (permalink && permalink.href) return permalink.href;
            }

            // 5. Check visible reel anchors
            const reelAnchors = Array.from(document.querySelectorAll('a[href*="/reel/"], a[href*="/reels/"]')) as HTMLAnchorElement[];
            for (const a of reelAnchors) {
              const rect = a.getBoundingClientRect();
              if (rect.top >= -200 && rect.top <= window.innerHeight) {
                return a.href;
              }
            }

            // 6. Check most visible post article
            const articles = Array.from(document.querySelectorAll('div[role="article"]')) as HTMLElement[];
            for (const art of articles) {
              const rect = art.getBoundingClientRect();
              if (rect.top >= -100 && rect.top <= window.innerHeight / 2) {
                const anchor = art.querySelector(
                  'a[href*="/posts/"], a[href*="/videos/"], a[href*="/reel/"], a[href*="/watch/"], a[href*="permalink.php"], a[href*="story.php"]'
                ) as HTMLAnchorElement | null;
                if (anchor && anchor.href) return anchor.href;
              }
            }

            const canonical = document.querySelector('link[rel="canonical"]')?.getAttribute('href');
            const ogUrl = document.querySelector('meta[property="og:url"]')?.getAttribute('content');
            return canonical || ogUrl || window.location.href;
          },
        });

        const pageUrl = results?.[0]?.result;
        if (pageUrl && typeof pageUrl === 'string') {
          targetUrl = pageUrl;
        }
      } catch (scriptErr) {
        console.error('Failed to query Facebook tab data:', scriptErr);
      }

      if (!targetUrl || targetUrl === 'https://www.facebook.com/' || targetUrl === 'https://www.facebook.com') {
        this.showToast('No Facebook video or post detected');
        return;
      }

      const permanentUrl = cleanFacebookUrl(targetUrl);
      this.insertTextAtCursor(`${permanentUrl}\n`);
      this.showToast(`Inserted: ${permanentUrl}`);
    } catch (error) {
      console.error('Failed to insert Facebook link:', error);
      this.showToast('Could not fetch Facebook link');
    }
  }

  private async openFacebookUrl(url: string): Promise<void> {
    try {
      const targetUrl = /^https?:\/\//i.test(url) ? url : `https://${url}`;
      const tab = await this.getActiveTab();
      if (tab && tab.id) {
        await chrome.tabs.update(tab.id, { url: targetUrl });
        this.showToast('Loading Facebook in current window...');
      } else {
        await chrome.tabs.create({ windowId: tab?.windowId, url: targetUrl });
        this.showToast('Loading Facebook...');
      }
    } catch (error) {
      console.error('Failed to open Facebook URL:', error);
      this.showToast('Failed to load Facebook URL');
    }
  }

  private async getCurrentMediaTime(): Promise<string | undefined> {
    const tab = await this.getActiveTab();
    if (!tab || !tab.id) return;

    const onYouTube = isYouTubeUrl(tab.url);
    const onFacebook = isFacebookUrl(tab.url);
    const onLocalFile = !!tab.url?.startsWith('file://');

    let currentTime: number | null = null;

    if (onYouTube) {
      const results = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => {
          const video = (document.querySelector('video.html5-main-video') ||
            document.querySelector('video')) as HTMLVideoElement | null;
          if (!video) return null;
          return video.currentTime;
        },
      });
      currentTime = results?.[0]?.result ?? null;
    } else if (onFacebook) {
      const results = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => {
          const videos = Array.from(document.querySelectorAll('video')) as HTMLVideoElement[];
          if (videos.length === 0) return null;
          if (videos.length === 1) return videos[0].currentTime;

          // 1. Any currently playing video
          const playing = videos.find((v) => !v.paused && v.currentTime > 0);
          if (playing) return playing.currentTime;

          // 2. Video in dialog/modal if visible
          const dialogVideo = document.querySelector('div[role="dialog"] video') as HTMLVideoElement | null;
          if (dialogVideo) {
            const rect = dialogVideo.getBoundingClientRect();
            if (rect.width > 50 && rect.height > 50 && rect.bottom > 0 && rect.top < window.innerHeight) {
              return dialogVideo.currentTime;
            }
          }

          // 3. Find video closest to viewport center (handles Reels and feed videos even when paused)
          const viewCenterX = window.innerWidth / 2;
          const viewCenterY = window.innerHeight / 2;

          let bestVideo: HTMLVideoElement | null = null;
          let bestScore = -Infinity;

          for (const v of videos) {
            const rect = v.getBoundingClientRect();
            const visibleWidth = Math.max(0, Math.min(rect.right, window.innerWidth) - Math.max(rect.left, 0));
            const visibleHeight = Math.max(0, Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0));
            const visibleArea = visibleWidth * visibleHeight;
            if (visibleArea <= 0) continue;

            const vidCenterX = rect.left + rect.width / 2;
            const vidCenterY = rect.top + rect.height / 2;
            const distFromCenter = Math.hypot(vidCenterX - viewCenterX, vidCenterY - viewCenterY);

            let score = visibleArea - distFromCenter * 50;
            if (v.currentTime > 0) score += 50000;
            if (!v.paused) score += 500000;

            if (score > bestScore) {
              bestScore = score;
              bestVideo = v;
            }
          }

          return bestVideo ? bestVideo.currentTime : (videos[0] ? videos[0].currentTime : null);
        },
      });
      currentTime = results?.[0]?.result ?? null;
    } else {
      // Local video or audio, or any tab with HTML5 media
      if (onLocalFile) {
        const isAllowed = await chrome.extension.isAllowedFileSchemeAccess().catch(() => false);
        if (!isAllowed) {
          this.showToast('Please enable "Allow access to file URLs" in chrome://extensions');
          return;
        }
      }

      try {
        const results = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: () => {
            const mediaElements = Array.from(
              document.querySelectorAll('video, audio')
            ) as (HTMLVideoElement | HTMLAudioElement)[];
            if (mediaElements.length === 0) return null;

            // 1. Any currently playing media
            const playing = mediaElements.find((m) => !m.paused && m.currentTime > 0);
            if (playing) return playing.currentTime;

            // 2. Any media with currentTime > 0
            const progressing = mediaElements.find((m) => m.currentTime > 0);
            if (progressing) return progressing.currentTime;

            // 3. First media element
            return mediaElements[0].currentTime;
          },
        });
        currentTime = results?.[0]?.result ?? null;
      } catch (scriptErr) {
        console.error('Failed to query local media currentTime:', scriptErr);
      }
    }

    if (typeof currentTime !== 'number' || isNaN(currentTime)) return;
    return formatTimestamp(currentTime);
  }

  private async insertTimestamp(): Promise<void> {
    try {
      const currentTime = await this.getCurrentMediaTime();
      if (!currentTime) {
        this.showToast('No video or audio found on page');
        return;
      }
      this.insertTextAtCursor(`${currentTime} `);
      this.showToast(`Inserted: ${currentTime}`);
    } catch (error) {
      console.error('Failed to fetch media timestamp:', error);
      this.showToast('Could not fetch timestamp');
    }
  }

  private insertTextAtCursor(textToInsert: string): void {
    const start = this.textarea.selectionStart;
    const end = this.textarea.selectionEnd;
    const val = this.textarea.value;

    let insertion = textToInsert;
    if (val.length > 0 && start === end && start > 0 && val[start - 1] !== '\n' && val[start - 1] !== ' ') {
      insertion = `\n${textToInsert}`;
    }

    this.textarea.value = val.slice(0, start) + insertion + val.slice(end);
    const newCursorPos = start + insertion.length;
    this.textarea.selectionStart = newCursorPos;
    this.textarea.selectionEnd = newCursorPos;
    this.textarea.focus();

    this.handleInput();
  }

  private handleInput(): void {
    const text = this.textarea.value;
    this.updateCounters(text);
    this.syncHighlights();
    this.setSaveStatus('Saving...');

    if (this.saveTimeout) {
      clearTimeout(this.saveTimeout);
    }

    this.saveTimeout = setTimeout(async () => {
      await this.saveNote(text);
    }, DEBOUNCE_DELAY_MS);
  }

  private syncHighlights(): void {
    this.highlightLayer.innerHTML = renderSyntaxHighlights(this.textarea.value);
    this.highlightLayer.scrollTop = this.textarea.scrollTop;
    this.highlightLayer.scrollLeft = this.textarea.scrollLeft;
  }

  private async handleTextareaClick(e: MouseEvent): Promise<void> {
    const pos = this.textarea.selectionStart;

    // Check if user Ctrl+clicked (or Cmd+clicked) on a local media link, YouTube, or Facebook URL
    if (e.ctrlKey || e.metaKey) {
      let localUrl = getLocalMediaUrlAtPosition(this.textarea.value, pos);
      if (!localUrl && this.textarea.selectionEnd !== pos) {
        localUrl = getLocalMediaUrlAtPosition(this.textarea.value, this.textarea.selectionEnd);
      }
      if (localUrl) {
        await this.openLocalMedia(localUrl);
        return;
      }

      let ytUrl = getYouTubeUrlAtPosition(this.textarea.value, pos);
      if (!ytUrl && this.textarea.selectionEnd !== pos) {
        ytUrl = getYouTubeUrlAtPosition(this.textarea.value, this.textarea.selectionEnd);
      }
      if (ytUrl) {
        await this.openYouTubeVideo(ytUrl);
        return;
      }

      let fbUrl = getFacebookUrlAtPosition(this.textarea.value, pos);
      if (!fbUrl && this.textarea.selectionEnd !== pos) {
        fbUrl = getFacebookUrlAtPosition(this.textarea.value, this.textarea.selectionEnd);
      }
      if (fbUrl) {
        await this.openFacebookUrl(fbUrl);
        return;
      }
    }

    const ts = getTimestampAtPosition(this.textarea.value, pos);
    if (ts) {
      this.showQuickJump('timestamp', ts);
      // Only jump if the user does Ctrl+Click (or Cmd+Click) on the timestamp
      if (e.ctrlKey || e.metaKey) {
        await this.seekVideo(ts);
      }
    } else {
      this.checkCursorTimestamp();
    }
  }

  private checkCursorTimestamp(): void {
    const pos = this.textarea.selectionStart;
    const text = this.textarea.value;

    const ts = getTimestampAtPosition(text, pos);
    if (ts) {
      this.showQuickJump('timestamp', ts);
      return;
    }

    const ytUrl = getYouTubeUrlAtPosition(text, pos);
    if (ytUrl) {
      this.showQuickJump('youtube', ytUrl);
      return;
    }

    const fbUrl = getFacebookUrlAtPosition(text, pos);
    if (fbUrl) {
      this.showQuickJump('facebook', fbUrl);
      return;
    }

    const localUrl = getLocalMediaUrlAtPosition(text, pos);
    if (localUrl) {
      this.showQuickJump('local-media', localUrl);
      return;
    }

    this.hideQuickJump();
  }

  private static readonly JUMP_TYPE_CLASSES = ['jump-timestamp', 'jump-youtube', 'jump-facebook', 'jump-local-media'] as const;

  private showQuickJump(type: 'timestamp' | 'youtube' | 'facebook' | 'local-media', value: string): void {
    this.jumpTarget = { type, value };
    this.quickJumpBtn.disabled = false;
    this.quickJumpBtn.classList.remove('disabled');

    // Swap color class
    this.quickJumpBtn.classList.remove(...SwiftJotPopup.JUMP_TYPE_CLASSES);
    this.quickJumpBtn.classList.add(`jump-${type}`);

    // Set contextual title and label
    const jumpLabel = this.quickJumpBtn.querySelector('span');
    switch (type) {
      case 'timestamp':
        this.quickJumpBtn.title = `Jump media to ${value}`;
        if (jumpLabel) jumpLabel.textContent = 'Jump';
        break;
      case 'youtube':
        this.quickJumpBtn.title = `Open YouTube video`;
        if (jumpLabel) jumpLabel.textContent = 'Open';
        break;
      case 'facebook':
        this.quickJumpBtn.title = `Open Facebook link`;
        if (jumpLabel) jumpLabel.textContent = 'Open';
        break;
      case 'local-media':
        this.quickJumpBtn.title = `Open local media file`;
        if (jumpLabel) jumpLabel.textContent = 'Open';
        break;
    }
  }

  private hideQuickJump(): void {
    this.jumpTarget = null;
    this.quickJumpBtn.disabled = true;
    this.quickJumpBtn.classList.add('disabled');
    this.quickJumpBtn.title = 'Select or place cursor on a timestamp or link to jump';
  }

  private async seekVideo(timestamp: string): Promise<boolean> {
    try {
      const tab = await this.getActiveTab();
      if (!tab || !tab.id) {
        this.showToast('No active tab found');
        return false;
      }

      const onYouTube = isYouTubeUrl(tab.url);
      const onFacebook = isFacebookUrl(tab.url);
      const onLocalFile = !!tab.url?.startsWith('file://');
      const targetSeconds = parseTimestampToSeconds(timestamp);

      if (onYouTube) {
        const results = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          args: [targetSeconds],
          func: (seconds: number) => {
            const video = (document.querySelector('video.html5-main-video') ||
              document.querySelector('video')) as HTMLVideoElement | null;
            if (!video) return false;
            video.currentTime = seconds;
            return true;
          },
        });

        const success = results?.[0]?.result;
        if (success) {
          this.showToast(`Jumped video to ${timestamp}`);
          return true;
        } else {
          this.showToast('No video player found');
          return false;
        }
      } else if (onFacebook) {
        const isReel = !!(tab.url && (tab.url.includes('/reel/') || tab.url.includes('/reels/')));
        const results = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          args: [targetSeconds],
          func: (seconds: number) => {
            const videos = Array.from(document.querySelectorAll('video')) as HTMLVideoElement[];
            if (videos.length === 0) return false;

            let target: HTMLVideoElement | null = null;

            if (videos.length === 1) {
              target = videos[0];
            } else {
              target = videos.find((v) => !v.paused && v.currentTime > 0) || null;

              if (!target) {
                const dialogVideo = document.querySelector('div[role="dialog"] video') as HTMLVideoElement | null;
                if (dialogVideo) {
                  const rect = dialogVideo.getBoundingClientRect();
                  if (rect.width > 50 && rect.height > 50 && rect.bottom > 0 && rect.top < window.innerHeight) {
                    target = dialogVideo;
                  }
                }
              }

              if (!target) {
                const viewCenterX = window.innerWidth / 2;
                const viewCenterY = window.innerHeight / 2;
                let bestScore = -Infinity;

                for (const v of videos) {
                  const rect = v.getBoundingClientRect();
                  const visibleWidth = Math.max(0, Math.min(rect.right, window.innerWidth) - Math.max(rect.left, 0));
                  const visibleHeight = Math.max(0, Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0));
                  const visibleArea = visibleWidth * visibleHeight;
                  if (visibleArea <= 0) continue;

                  const vidCenterX = rect.left + rect.width / 2;
                  const vidCenterY = rect.top + rect.height / 2;
                  const distFromCenter = Math.hypot(vidCenterX - viewCenterX, vidCenterY - viewCenterY);

                  let score = visibleArea - distFromCenter * 50;
                  if (v.currentTime > 0) score += 50000;
                  if (!v.paused) score += 500000;

                  if (score > bestScore) {
                    bestScore = score;
                    target = v;
                  }
                }
              }
            }

            if (!target) {
              target = videos[0] || null;
            }

            if (!target) return false;

            target.currentTime = seconds;
            target.dispatchEvent(new Event('seeking', { bubbles: true }));
            target.dispatchEvent(new Event('seeked', { bubbles: true }));
            target.dispatchEvent(new Event('timeupdate', { bubbles: true }));
            return true;
          },
        });

        const success = results?.[0]?.result;
        if (success) {
          this.showToast(isReel ? `Jumped reel to ${timestamp}` : `Jumped Facebook video to ${timestamp}`);
          return true;
        } else {
          this.showToast(isReel ? 'No reel video found' : 'No Facebook video found');
          return false;
        }
      } else {
        // Local media or any tab with HTML5 media
        if (onLocalFile) {
          const isAllowed = await chrome.extension.isAllowedFileSchemeAccess().catch(() => false);
          if (!isAllowed) {
            this.showToast('Please enable "Allow access to file URLs" in chrome://extensions');
            return false;
          }
        }

        try {
          const results = await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            args: [targetSeconds],
            func: (seconds: number) => {
              const mediaElements = Array.from(
                document.querySelectorAll('video, audio')
              ) as (HTMLVideoElement | HTMLAudioElement)[];
              if (mediaElements.length === 0) return false;

              let target: HTMLMediaElement | null =
                mediaElements.find((m) => !m.paused && m.currentTime > 0) || null;

              if (!target) {
                target = mediaElements.find((m) => m.currentTime > 0) || null;
              }

              if (!target) {
                target = mediaElements[0] || null;
              }

              if (!target) return false;

              target.currentTime = seconds;
              target.dispatchEvent(new Event('seeking', { bubbles: true }));
              target.dispatchEvent(new Event('seeked', { bubbles: true }));
              target.dispatchEvent(new Event('timeupdate', { bubbles: true }));
              return true;
            },
          });

          const success = results?.[0]?.result;
          if (success) {
            this.showToast(`Jumped media to ${timestamp}`);
            return true;
          } else {
            this.showToast('No media player found in tab');
            return false;
          }
        } catch (scriptErr) {
          console.error('Failed to seek media:', scriptErr);
          this.showToast('Failed to jump media');
          return false;
        }
      }
    } catch (error) {
      console.error('Failed to seek media:', error);
      this.showToast('Failed to jump media');
      return false;
    }
  }

  private async saveNote(content: string): Promise<void> {
    try {
      await chrome.storage.local.set({ [STORAGE_KEY]: content });
      this.setSaveStatus('Saved');
    } catch (error) {
      console.error('Failed to save note:', error);
      this.setSaveStatus('Error saving');
    }
  }

  private updateCounters(text: string): void {
    const charCount = text.length;
    const trimmed = text.trim();
    const wordCount = trimmed.length === 0 ? 0 : trimmed.split(/\s+/).length;

    this.charCountEl.textContent = `${charCount} ${charCount === 1 ? 'char' : 'chars'}`;
    this.wordCountEl.textContent = `${wordCount} ${wordCount === 1 ? 'word' : 'words'}`;
  }

  private setSaveStatus(status: string): void {
    this.saveStatus.textContent = status;
  }

  private async copyToClipboard(): Promise<void> {
    const text = this.textarea.value;
    if (!text) {
      this.showToast('Nothing to copy');
      return;
    }

    try {
      await navigator.clipboard.writeText(text);
      this.showToast('Copied to clipboard');
    } catch (error) {
      console.error('Failed to copy text:', error);
      this.showToast('Failed to copy');
    }
  }

  private async clearNote(): Promise<void> {
    if (!this.textarea.value) return;

    this.textarea.value = '';
    this.updateCounters('');
    this.syncHighlights();
    await this.saveNote('');
    this.showToast('Note cleared');
  }

  private showToast(message: string): void {
    this.toastEl.textContent = message;
    this.toastEl.classList.add('show');

    if (this.toastTimeout) {
      clearTimeout(this.toastTimeout);
    }

    this.toastTimeout = setTimeout(() => {
      this.toastEl.classList.remove('show');
    }, 1800);
  }
}

document.addEventListener('DOMContentLoaded', () => {
  new SwiftJotPopup();
});
