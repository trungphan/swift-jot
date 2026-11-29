export type MediaType = 'youtube' | 'facebook' | 'local-media' | 'media';

export interface MediaUrlData {
  url: string;
  shortUrl?: string;
  title?: string;
  durationSeconds?: number;
  mediaType: MediaType;
}

export function formatDurationClock(totalSeconds?: number | null): string | null {
  if (typeof totalSeconds !== 'number' || !Number.isFinite(totalSeconds) || totalSeconds <= 0) {
    return null;
  }
  const total = Math.round(totalSeconds);
  if (total <= 0) {
    return null;
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (hours > 0) {
    return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

export function formatMediaUrlText(data: MediaUrlData, includeTitle = true): string {
  const parts: string[] = [data.url];
  const duration = formatDurationClock(data.durationSeconds);
  if (duration) {
    parts.push(`⏱️ ${duration}`);
  }
  if (includeTitle) {
    const cleanTitle = data.title?.trim();
    parts.push(`🏷️ ${cleanTitle && cleanTitle.length > 0 ? cleanTitle : '(untitled)'}`);
  }
  return parts.join(' ');
}

export interface MediaTimestampData {
  timestamp: string;
  seconds: number;
  mediaType: MediaType;
}

export type MediaResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export function formatTimestamp(totalSeconds: number): string {
  const clamped = Math.max(0, totalSeconds);
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = Math.floor(clamped % 60);
  const milliseconds = Math.floor((clamped % 1) * 1000);

  const pad = (n: number, z = 2) => String(n).padStart(z, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}.${pad(milliseconds, 3)}`;
}

export function cleanYouTubeTitle(rawTitle?: string): string {
  if (!rawTitle) return '';
  let title = rawTitle
    .replace(/^\(\d+\+?\)\s*/, '')
    .replace(/\s*-\s*YouTube$/i, '')
    .replace(/\s*\|\s*YouTube$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  title = title
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');

  return title;
}

export function extractYouTubeVideoId(rawUrl?: string): string | null {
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

export function isYouTubeUrl(url?: string): boolean {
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

export function isFacebookUrl(url?: string): boolean {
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

export function cleanFacebookUrl(rawUrl: string): string {
  try {
    const urlStr = /^https?:\/\//i.test(rawUrl.trim()) ? rawUrl.trim() : `https://${rawUrl.trim()}`;
    const url = new URL(urlStr);
    const host = url.hostname.toLowerCase();
    if (host.endsWith('facebook.com')) {
      url.hostname = 'www.facebook.com';
    }
    url.protocol = 'https:';

    const trackingParams = [
      'fbclid', 'ref', 'mibextid', 'rdid', '__tn__', '__cft__',
      'notif_t', 'notif_id', 'comment_id', 'reply_comment_id',
      'paipv', 'eav', 'fs', 's', 'checkpoint_src', 'sfnsn',
      '__xts__', 'set',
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

    const reelMatch = url.pathname.match(/\/(?:reel|reels)\/([a-zA-Z0-9_-]+)/);
    if (reelMatch && reelMatch[1]) {
      return `https://www.facebook.com/reel/${reelMatch[1]}`;
    }

    const shareReelMatch = url.pathname.match(/\/share\/r\/([a-zA-Z0-9_-]+)/);
    if (shareReelMatch && shareReelMatch[1]) {
      return `https://www.facebook.com/reel/${shareReelMatch[1]}`;
    }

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

const UNSAFE_FILE_IRI_CHARS = new Set([
  '%',
  '#',
  '?',
  '<',
  '>',
  '"',
  "'",
  '`',
  '\\',
  '[',
  ']',
  '^',
  '{',
  '|',
  '}',
]);

function encodeFileIriSegment(segment: string): string {
  let decoded = segment;
  try {
    decoded = decodeURIComponent(segment);
  } catch {
    // Preserve raw segment if percent-encoding is malformed
  }

  let out = '';
  for (const ch of decoded) {
    const code = ch.charCodeAt(0);
    if (code <= 0x20 || code === 0x7f || UNSAFE_FILE_IRI_CHARS.has(ch) || /\s/.test(ch)) {
      out += encodeURIComponent(ch);
    } else {
      out += ch;
    }
  }
  return out;
}

export function beautifyFileUrl(rawFileUrl: string): string {
  const trimmed = rawFileUrl.trim();
  if (!/^file:\/\//i.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'file:') {
      return trimmed;
    }
    const rebuiltPath = parsed.pathname.split('/').map(encodeFileIriSegment).join('/');
    return `file://${parsed.hostname}${rebuiltPath}`;
  } catch {
    return trimmed;
  }
}

export function detectMediaTypeFromUrl(url?: string): MediaType | null {
  if (!url) return null;
  if (isYouTubeUrl(url)) return 'youtube';
  if (isFacebookUrl(url)) return 'facebook';
  if (url.startsWith('file://')) return 'local-media';
  return null;
}

function cleanGenericTitle(rawTitle?: string): string {
  return (rawTitle || '').replace(/\s*-\s*Google Chrome$/i, '').trim();
}

export async function extractMediaUrlFromTab(tab: chrome.tabs.Tab): Promise<MediaResult<MediaUrlData>> {
  if (!tab || typeof tab.id !== 'number') {
    return { ok: false, error: 'No active tab found in selected Chrome window' };
  }

  const tabId = tab.id;
  const tabUrl = tab.url || '';

  if (isYouTubeUrl(tabUrl)) {
    let videoId = extractYouTubeVideoId(tabUrl);
    let videoTitle = cleanYouTubeTitle(tab.title);
    let durationSeconds: number | undefined;

    try {
      const results = await chrome.scripting.executeScript({
        target: { tabId },
        args: [videoId],
        func: (expectedVideoId: string | null) => {
          const isVisible = (el: Element): boolean => {
            const rect = el.getBoundingClientRect();
            if (rect.width <= 10 || rect.height <= 10) return false;
            if (
              rect.bottom <= 0 ||
              rect.top >= window.innerHeight ||
              rect.right <= 0 ||
              rect.left >= window.innerWidth
            ) {
              return false;
            }
            const style = window.getComputedStyle(el);
            return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
          };

          const isShorts = window.location.pathname.startsWith('/shorts/');
          const player = (isShorts
            ? document.querySelector('#shorts-player')
            : document.querySelector('#movie_player')) as {
            getVideoData?: () => { video_id?: string; title?: string };
          } | null;
          let id: string | null = null;
          let title: string | null = null;
          if (player && typeof player.getVideoData === 'function') {
            const data = player.getVideoData();
            const playerId = data?.video_id || null;
            if (!expectedVideoId || !playerId || playerId === expectedVideoId) {
              id = playerId;
              title = data?.title || null;
            }
          }

          if (!title && isShorts) {
            const shortsTitle = document.querySelector(
              'ytd-reel-video-renderer[is-active] h2.ytShortsVideoTitleViewModelShortsVideoTitle, ytd-reel-video-renderer[is-active] .title'
            );
            title = shortsTitle?.textContent?.trim() || null;
          }

          if (!title) {
            const cleanedDocTitle = document.title
              .replace(/^\(\d+\+?\)\s*/, '')
              .replace(/\s*-\s*YouTube$/i, '')
              .trim();
            if (cleanedDocTitle && cleanedDocTitle.toLowerCase() !== 'youtube') {
              title = cleanedDocTitle;
            }
          }

          if (!title && !isShorts) {
            const h1 = document.querySelector('h1.ytd-watch-metadata yt-formatted-string, ytd-watch-metadata h1');
            if (h1 && h1.getBoundingClientRect().height > 0) {
              title = h1.textContent?.trim() || null;
            }
          }

          let activeVideo: HTMLVideoElement | null = null;
          if (isShorts) {
            const activeShorts = [
              document.querySelector('ytd-reel-video-renderer[is-active] video.html5-main-video'),
              document.querySelector('ytd-reel-video-renderer[is-active] video'),
              document.querySelector('#shorts-player video.html5-main-video'),
              document.querySelector('#shorts-player video'),
            ].filter(Boolean) as HTMLVideoElement[];
            activeVideo =
              activeShorts.find((v) => v.readyState > 0 || v.currentTime > 0 || isVisible(v)) || null;
          }
          if (!activeVideo) {
            const videos = Array.from(
              document.querySelectorAll('video.html5-main-video, video')
            ) as HTMLVideoElement[];
            activeVideo =
              videos.find((v) => !v.paused && !v.ended && v.readyState >= 2 && isVisible(v)) ||
              videos.find((v) => !v.paused && !v.ended && (v.currentTime > 0 || v.readyState >= 2)) ||
              videos.find((v) => isVisible(v) && Number.isFinite(v.duration) && v.duration > 0) ||
              videos.find((v) => Number.isFinite(v.duration) && v.duration > 0) ||
              videos[0] ||
              null;
          }

          const duration =
            activeVideo && Number.isFinite(activeVideo.duration) && activeVideo.duration > 0
              ? activeVideo.duration
              : null;

          const canonical = document.querySelector('link[rel="canonical"]')?.getAttribute('href');
          return {
            id,
            title,
            duration,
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

        if (typeof pageData.duration === 'number' && Number.isFinite(pageData.duration) && pageData.duration > 0) {
          durationSeconds = pageData.duration;
        }
      }
    } catch (err) {
      console.error('Failed to query YouTube tab data:', err);
    }

    if (!videoId) {
      return { ok: false, error: 'No YouTube video detected in current tab' };
    }

    const shortUrl = `youtu.be/${videoId}`;
    return {
      ok: true,
      data: {
        url: `https://${shortUrl}`,
        shortUrl,
        title: videoTitle || undefined,
        durationSeconds,
        mediaType: 'youtube',
      },
    };
  }

  if (isFacebookUrl(tabUrl)) {
    let targetUrl = tabUrl;
    let durationSeconds: number | undefined;

    try {
      const results = await chrome.scripting.executeScript({
        target: { tabId },
        func: () => {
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
              const distFromCenter = Math.hypot(
                rect.left + rect.width / 2 - viewCenterX,
                rect.top + rect.height / 2 - viewCenterY
              );
              let score = visibleArea - distFromCenter * 50;
              if (v.currentTime > 0) score += 50000;
              if (score > bestScore) {
                bestScore = score;
                activeVideo = v;
              }
            }
          }

          const duration =
            activeVideo && Number.isFinite(activeVideo.duration) && activeVideo.duration > 0
              ? activeVideo.duration
              : null;

          const reelPathMatch = window.location.pathname.match(/\/(?:reel|reels)\/([a-zA-Z0-9_-]+)/);
          if (reelPathMatch && reelPathMatch[1]) {
            return { url: `https://www.facebook.com/reel/${reelPathMatch[1]}`, duration };
          }

          if (activeVideo) {
            let el: HTMLElement | null = activeVideo;
            while (el && el !== document.body) {
              const reelAnchor = el.querySelector(
                'a[href*="/reel/"], a[href*="/reels/"], a[href*="/share/r/"]'
              ) as HTMLAnchorElement | null;
              if (reelAnchor && reelAnchor.href) return { url: reelAnchor.href, duration };

              const videoAnchor = el.querySelector(
                'a[href*="/watch/"], a[href*="/videos/"], a[href*="/posts/"], a[href*="permalink.php"], a[href*="story.php"]'
              ) as HTMLAnchorElement | null;
              if (videoAnchor && videoAnchor.href) return { url: videoAnchor.href, duration };

              el = el.parentElement;
            }
          }

          const dialog = document.querySelector('div[role="dialog"]');
          if (dialog) {
            const permalink = dialog.querySelector(
              'a[href*="/reel/"], a[href*="/reels/"], a[href*="/watch/"], a[href*="/videos/"], a[href*="/posts/"], a[href*="permalink.php"], a[href*="story.php"]'
            ) as HTMLAnchorElement | null;
            if (permalink && permalink.href) return { url: permalink.href, duration };
          }

          const reelAnchors = Array.from(
            document.querySelectorAll('a[href*="/reel/"], a[href*="/reels/"]')
          ) as HTMLAnchorElement[];
          for (const a of reelAnchors) {
            const rect = a.getBoundingClientRect();
            if (rect.top >= -200 && rect.top <= window.innerHeight) {
              return { url: a.href, duration };
            }
          }

          const articles = Array.from(document.querySelectorAll('div[role="article"]')) as HTMLElement[];
          for (const art of articles) {
            const rect = art.getBoundingClientRect();
            if (rect.top >= -100 && rect.top <= window.innerHeight / 2) {
              const anchor = art.querySelector(
                'a[href*="/posts/"], a[href*="/videos/"], a[href*="/reel/"], a[href*="/watch/"], a[href*="permalink.php"], a[href*="story.php"]'
              ) as HTMLAnchorElement | null;
              if (anchor && anchor.href) return { url: anchor.href, duration };
            }
          }

          const canonical = document.querySelector('link[rel="canonical"]')?.getAttribute('href');
          const ogUrl = document.querySelector('meta[property="og:url"]')?.getAttribute('content');
          return { url: canonical || ogUrl || window.location.href, duration };
        },
      });

      const pageData = results?.[0]?.result;
      if (pageData) {
        if (typeof pageData.url === 'string' && pageData.url) {
          targetUrl = pageData.url;
        }
        if (typeof pageData.duration === 'number' && Number.isFinite(pageData.duration) && pageData.duration > 0) {
          durationSeconds = pageData.duration;
        }
      }
    } catch (err) {
      console.error('Failed to query Facebook tab data:', err);
    }

    if (!targetUrl || targetUrl === 'https://www.facebook.com/' || targetUrl === 'https://www.facebook.com') {
      return { ok: false, error: 'No Facebook video or post detected in current tab' };
    }

    return {
      ok: true,
      data: {
        url: cleanFacebookUrl(targetUrl),
        durationSeconds,
        mediaType: 'facebook',
      },
    };
  }

  if (tabUrl.startsWith('file://')) {
    let title = cleanGenericTitle(tab.title);
    let durationSeconds: number | undefined;
    if (!title) {
      try {
        const pathname = new URL(tabUrl).pathname;
        const decoded = decodeURIComponent(pathname);
        const parts = decoded.split('/');
        title = parts[parts.length - 1] || '';
      } catch {
        const parts = decodeURIComponent(tabUrl).split('/');
        title = parts[parts.length - 1] || '';
      }
    }

    try {
      const isAllowed = await chrome.extension.isAllowedFileSchemeAccess().catch(() => false);
      if (isAllowed) {
        const results = await chrome.scripting.executeScript({
          target: { tabId },
          func: () => {
            const media = (document.querySelector('video') ||
              document.querySelector('audio')) as HTMLMediaElement | null;
            return media && Number.isFinite(media.duration) && media.duration > 0 ? media.duration : null;
          },
        });
        const dur = results?.[0]?.result;
        if (typeof dur === 'number' && Number.isFinite(dur) && dur > 0) {
          durationSeconds = dur;
        }
      }
    } catch {
      // Ignore if scripting isn't permitted
    }

    return {
      ok: true,
      data: {
        url: beautifyFileUrl(tabUrl),
        title: title || undefined,
        durationSeconds,
        mediaType: 'local-media',
      },
    };
  }

  // Generic web page: try inspecting for HTML5 video/audio
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        const media = (document.querySelector('video') ||
          document.querySelector('audio')) as HTMLMediaElement | null;
        if (!media) return null;
        const rawSrc = media.currentSrc || media.src || '';
        const src =
          rawSrc && !rawSrc.startsWith('blob:') && !rawSrc.startsWith('data:')
            ? rawSrc
            : window.location.href;
        const duration = Number.isFinite(media.duration) && media.duration > 0 ? media.duration : null;
        return {
          src,
          title: document.title,
          duration,
        };
      },
    });

    const info = results?.[0]?.result;
    if (info && info.src) {
      const title = cleanGenericTitle(info.title || tab.title);
      const durationSeconds =
        typeof info.duration === 'number' && Number.isFinite(info.duration) && info.duration > 0
          ? info.duration
          : undefined;
      return {
        ok: true,
        data: {
          url: info.src,
          title: title || undefined,
          durationSeconds,
          mediaType: info.src.startsWith('file://') ? 'local-media' : 'media',
        },
      };
    }
  } catch {
    // Scripting not permitted on arbitrary host: fall back to http(s) tab URL
    if (/^https?:\/\//i.test(tabUrl)) {
      const title = cleanGenericTitle(tab.title);
      return {
        ok: true,
        data: {
          url: tabUrl,
          title: title || undefined,
          mediaType: 'media',
        },
      };
    }
  }

  return { ok: false, error: 'No media detected in current tab' };
}

export async function extractMediaTimestampFromTab(
  tab: chrome.tabs.Tab
): Promise<MediaResult<MediaTimestampData>> {
  if (!tab || typeof tab.id !== 'number') {
    return { ok: false, error: 'No active tab found in selected Chrome window' };
  }

  const tabId = tab.id;
  const tabUrl = tab.url || '';
  const onYouTube = isYouTubeUrl(tabUrl);
  const onFacebook = isFacebookUrl(tabUrl);
  const onLocalFile = tabUrl.startsWith('file://');

  if (onLocalFile) {
    const isAllowed = await chrome.extension.isAllowedFileSchemeAccess().catch(() => false);
    if (!isAllowed) {
      return {
        ok: false,
        error: 'Enable "Allow access to file URLs" for Swift Jot in chrome://extensions',
      };
    }
  }

  let currentTime: number | null = null;
  const mediaType: MediaType = onYouTube
    ? 'youtube'
    : onFacebook
      ? 'facebook'
      : onLocalFile
        ? 'local-media'
        : 'media';

  try {
    if (onYouTube) {
      const results = await chrome.scripting.executeScript({
        target: { tabId },
        func: () => {
          const isVisible = (el: Element): boolean => {
            const rect = el.getBoundingClientRect();
            if (rect.width <= 10 || rect.height <= 10) return false;
            if (
              rect.bottom <= 0 ||
              rect.top >= window.innerHeight ||
              rect.right <= 0 ||
              rect.left >= window.innerWidth
            ) {
              return false;
            }
            const style = window.getComputedStyle(el);
            return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
          };

          const isShorts = window.location.pathname.startsWith('/shorts/');
          if (isShorts) {
            const activeShorts = [
              document.querySelector('ytd-reel-video-renderer[is-active] video.html5-main-video'),
              document.querySelector('ytd-reel-video-renderer[is-active] video'),
              document.querySelector('#shorts-player video.html5-main-video'),
              document.querySelector('#shorts-player video'),
            ].filter(Boolean) as HTMLVideoElement[];

            for (const v of activeShorts) {
              if (v.readyState > 0 || v.currentTime > 0 || isVisible(v)) {
                return v.currentTime;
              }
            }
          }

          const videos = Array.from(
            document.querySelectorAll('video.html5-main-video, video')
          ) as HTMLVideoElement[];
          if (videos.length === 0) return null;

          const visiblePlaying = videos.find(
            (v) => !v.paused && !v.ended && v.readyState >= 2 && isVisible(v)
          );
          if (visiblePlaying) return visiblePlaying.currentTime;

          const playing = videos.find((v) => !v.paused && !v.ended && (v.currentTime > 0 || v.readyState >= 2));
          if (playing) return playing.currentTime;

          const viewCenterX = window.innerWidth / 2;
          const viewCenterY = window.innerHeight / 2;
          let bestVisible: HTMLVideoElement | null = null;
          let bestScore = -Infinity;
          for (const v of videos) {
            if (!isVisible(v)) continue;
            const rect = v.getBoundingClientRect();
            const visW = Math.max(0, Math.min(rect.right, window.innerWidth) - Math.max(rect.left, 0));
            const visH = Math.max(0, Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0));
            const dist = Math.hypot(
              rect.left + rect.width / 2 - viewCenterX,
              rect.top + rect.height / 2 - viewCenterY
            );
            let score = visW * visH - dist * 50;
            if (v.readyState > 0) score += 200000;
            if (v.currentTime > 0) score += 100000;
            if (Number.isFinite(v.duration) && v.duration > 0) score += 50000;
            if (score > bestScore) {
              bestScore = score;
              bestVisible = v;
            }
          }
          if (bestVisible) return bestVisible.currentTime;

          const fallback =
            videos.find((v) => v.currentTime > 0 && v.readyState > 0) ||
            videos.find((v) => v.currentTime > 0) ||
            videos.find((v) => v.readyState > 0) ||
            videos[0];
          return fallback ? fallback.currentTime : null;
        },
      });
      currentTime = results?.[0]?.result ?? null;
    } else if (onFacebook) {
      const results = await chrome.scripting.executeScript({
        target: { tabId },
        func: () => {
          const videos = Array.from(document.querySelectorAll('video')) as HTMLVideoElement[];
          if (videos.length === 0) return null;
          if (videos.length === 1) return videos[0].currentTime;

          const playing = videos.find((v) => !v.paused && v.currentTime > 0);
          if (playing) return playing.currentTime;

          const dialogVideo = document.querySelector('div[role="dialog"] video') as HTMLVideoElement | null;
          if (dialogVideo) {
            const rect = dialogVideo.getBoundingClientRect();
            if (rect.width > 50 && rect.height > 50 && rect.bottom > 0 && rect.top < window.innerHeight) {
              return dialogVideo.currentTime;
            }
          }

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
      const results = await chrome.scripting.executeScript({
        target: { tabId },
        func: () => {
          const mediaElements = Array.from(
            document.querySelectorAll('video, audio')
          ) as HTMLMediaElement[];
          if (mediaElements.length === 0) return null;

          const playing = mediaElements.find((m) => !m.paused && m.currentTime > 0);
          if (playing) return playing.currentTime;

          const progressing = mediaElements.find((m) => m.currentTime > 0);
          if (progressing) return progressing.currentTime;

          return mediaElements[0].currentTime;
        },
      });
      currentTime = results?.[0]?.result ?? null;
    }
  } catch (err) {
    console.error('Failed to extract media timestamp:', err);
    return {
      ok: false,
      error: 'Cannot read video timestamp from this tab (script access is enabled for YouTube, Facebook, and local media files)',
    };
  }

  if (typeof currentTime !== 'number' || Number.isNaN(currentTime)) {
    return { ok: false, error: 'No video or audio player found in current tab' };
  }

  return {
    ok: true,
    data: {
      timestamp: formatTimestamp(currentTime),
      seconds: currentTime,
      mediaType,
    },
  };
}

export interface LoopControlParams {
  posA: number | null;
  posB: number | null;
  isLooping: boolean;
}

export interface PlayPauseData {
  isPlaying: boolean;
  currentTime: number;
}

export interface RewindData {
  newTime: number;
  timestamp: string;
}

export interface PlaybackStatusData {
  hasMedia: boolean;
  isPlaying: boolean;
  currentTime: number | null;
}

async function checkFileAccessIfNeeded(tabUrl: string): Promise<string | null> {
  if (!tabUrl.startsWith('file://')) return null;
  const isAllowed = await chrome.extension.isAllowedFileSchemeAccess().catch(() => false);
  if (!isAllowed) {
    return 'Enable "Allow access to file URLs" for Swift Jot in chrome://extensions';
  }
  return null;
}

export async function seekMediaInTab(
  tab: chrome.tabs.Tab,
  targetSeconds: number
): Promise<MediaResult<{ seconds: number; timestamp: string }>> {
  if (!tab || typeof tab.id !== 'number') {
    return { ok: false, error: 'No active tab found in selected Chrome window' };
  }

  const tabUrl = tab.url || '';
  const fileErr = await checkFileAccessIfNeeded(tabUrl);
  if (fileErr) return { ok: false, error: fileErr };

  const onYouTube = isYouTubeUrl(tabUrl);
  const onFacebook = isFacebookUrl(tabUrl);
  const clampedTarget = Math.max(0, targetSeconds);

  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      args: [clampedTarget, onYouTube, onFacebook],
      func: (seconds: number, isYt: boolean, isFb: boolean) => {
        function findTargetMedia(): HTMLMediaElement | null {
          const isVisible = (el: Element): boolean => {
            const rect = el.getBoundingClientRect();
            if (rect.width <= 10 || rect.height <= 10) return false;
            if (
              rect.bottom <= 0 ||
              rect.top >= window.innerHeight ||
              rect.right <= 0 ||
              rect.left >= window.innerWidth
            ) {
              return false;
            }
            const style = window.getComputedStyle(el);
            return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
          };

          if (isYt) {
            if (window.location.pathname.startsWith('/shorts/')) {
              const activeShorts = [
                document.querySelector('ytd-reel-video-renderer[is-active] video.html5-main-video'),
                document.querySelector('ytd-reel-video-renderer[is-active] video'),
                document.querySelector('#shorts-player video.html5-main-video'),
                document.querySelector('#shorts-player video'),
              ].filter(Boolean) as HTMLVideoElement[];
              for (const v of activeShorts) {
                if (v.readyState > 0 || v.currentTime > 0 || isVisible(v)) return v;
              }
            }
            const ytVideos = Array.from(
              document.querySelectorAll('video.html5-main-video, video')
            ) as HTMLVideoElement[];
            return (
              ytVideos.find((v) => !v.paused && !v.ended && v.readyState >= 2 && isVisible(v)) ||
              ytVideos.find((v) => !v.paused && !v.ended && (v.currentTime > 0 || v.readyState >= 2)) ||
              ytVideos.find((v) => isVisible(v) && (v.readyState > 0 || v.currentTime > 0)) ||
              ytVideos.find((v) => v.currentTime > 0) ||
              ytVideos.find((v) => v.readyState > 0) ||
              ytVideos[0] ||
              null
            );
          }
          if (isFb) {
            const videos = Array.from(document.querySelectorAll('video')) as HTMLVideoElement[];
            if (videos.length === 0) return null;
            if (videos.length === 1) return videos[0];

            const playing = videos.find((v) => !v.paused && v.currentTime > 0);
            if (playing) return playing;

            const dialogVideo = document.querySelector('div[role="dialog"] video') as HTMLVideoElement | null;
            if (dialogVideo) {
              const rect = dialogVideo.getBoundingClientRect();
              if (rect.width > 50 && rect.height > 50 && rect.bottom > 0 && rect.top < window.innerHeight) {
                return dialogVideo;
              }
            }

            const viewCenterX = window.innerWidth / 2;
            const viewCenterY = window.innerHeight / 2;
            let best: HTMLVideoElement | null = null;
            let bestScore = -Infinity;
            for (const v of videos) {
              const rect = v.getBoundingClientRect();
              const visibleWidth = Math.max(0, Math.min(rect.right, window.innerWidth) - Math.max(rect.left, 0));
              const visibleHeight = Math.max(0, Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0));
              const visibleArea = visibleWidth * visibleHeight;
              if (visibleArea <= 0) continue;
              const distFromCenter = Math.hypot(
                rect.left + rect.width / 2 - viewCenterX,
                rect.top + rect.height / 2 - viewCenterY
              );
              let score = visibleArea - distFromCenter * 50;
              if (v.currentTime > 0) score += 50000;
              if (!v.paused) score += 500000;
              if (score > bestScore) {
                bestScore = score;
                best = v;
              }
            }
            return best || videos[0] || null;
          }

          const all = Array.from(document.querySelectorAll('video, audio')) as HTMLMediaElement[];
          if (all.length === 0) return null;
          return (
            all.find((m) => !m.paused && m.currentTime > 0) ||
            all.find((m) => m.currentTime > 0) ||
            all[0]
          );
        }

        const media = findTargetMedia();
        if (!media) return { success: false, reason: 'No media player found in tab' };

        const maxDur = Number.isFinite(media.duration) && media.duration > 0 ? media.duration : Infinity;
        const clamped = Math.min(Math.max(0, seconds), maxDur);
        media.currentTime = clamped;
        media.dispatchEvent(new Event('seeking', { bubbles: true }));
        media.dispatchEvent(new Event('seeked', { bubbles: true }));
        media.dispatchEvent(new Event('timeupdate', { bubbles: true }));
        return { success: true, currentTime: media.currentTime };
      },
    });

    const res = results?.[0]?.result;
    if (!res || !res.success || typeof res.currentTime !== 'number') {
      return { ok: false, error: res?.reason || 'No media player found in current tab' };
    }

    return {
      ok: true,
      data: {
        seconds: res.currentTime,
        timestamp: formatTimestamp(res.currentTime),
      },
    };
  } catch (err) {
    console.error('Failed to seek media in tab:', err);
    return {
      ok: false,
      error: 'Cannot seek media in this tab (script access is enabled for YouTube, Facebook, and local media files)',
    };
  }
}

export async function rewindMediaInTab(
  tab: chrome.tabs.Tab,
  rewindSeconds: number,
  boundA: number | null
): Promise<MediaResult<RewindData>> {
  if (!tab || typeof tab.id !== 'number') {
    return { ok: false, error: 'No active tab found in selected Chrome window' };
  }

  const fileErr = await checkFileAccessIfNeeded(tab.url || '');
  if (fileErr) return { ok: false, error: fileErr };

  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      args: [boundA, Math.max(0, rewindSeconds)],
      func: (boundAVal: number | null, rewindAmount: number) => {
        function findMedia(): HTMLMediaElement | null {
          const isVisible = (el: Element): boolean => {
            const rect = el.getBoundingClientRect();
            if (rect.width <= 10 || rect.height <= 10) return false;
            if (
              rect.bottom <= 0 ||
              rect.top >= window.innerHeight ||
              rect.right <= 0 ||
              rect.left >= window.innerWidth
            ) {
              return false;
            }
            const style = window.getComputedStyle(el);
            return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
          };

          if (window.location.pathname.startsWith('/shorts/')) {
            const activeShorts = [
              document.querySelector('ytd-reel-video-renderer[is-active] video.html5-main-video'),
              document.querySelector('ytd-reel-video-renderer[is-active] video'),
              document.querySelector('#shorts-player video.html5-main-video'),
              document.querySelector('#shorts-player video'),
            ].filter(Boolean) as HTMLVideoElement[];
            for (const v of activeShorts) {
              if (v.readyState > 0 || v.currentTime > 0 || isVisible(v)) return v;
            }
          }

          const all = Array.from(document.querySelectorAll('video, audio')) as HTMLMediaElement[];
          if (all.length === 0) return null;
          return (
            all.find((m) => !m.paused && !m.ended && m.readyState >= 2 && isVisible(m)) ||
            all.find((m) => !m.paused && !m.ended && (m.currentTime > 0 || m.readyState >= 2)) ||
            all.find((m) => isVisible(m) && (m.readyState > 0 || m.currentTime > 0)) ||
            all.find((m) => m.currentTime > 0) ||
            all.find((m) => m.readyState > 0) ||
            all[0]
          );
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
    if (!res || !res.success || typeof res.newTime !== 'number') {
      return { ok: false, error: res?.reason || 'No media player found in current tab' };
    }

    return {
      ok: true,
      data: {
        newTime: res.newTime,
        timestamp: formatTimestamp(res.newTime),
      },
    };
  } catch (err) {
    console.error('Failed to rewind media in tab:', err);
    return {
      ok: false,
      error: 'Cannot rewind media in this tab (script access is enabled for YouTube, Facebook, and local media files)',
    };
  }
}

export async function playPauseMediaInTab(
  tab: chrome.tabs.Tab,
  params: LoopControlParams
): Promise<MediaResult<PlayPauseData>> {
  if (!tab || typeof tab.id !== 'number') {
    return { ok: false, error: 'No active tab found in selected Chrome window' };
  }

  const fileErr = await checkFileAccessIfNeeded(tab.url || '');
  if (fileErr) return { ok: false, error: fileErr };

  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      args: [params.posA, params.posB, params.isLooping],
      func: (a: number | null, b: number | null, loop: boolean) => {
        function findMedia(): HTMLMediaElement | null {
          const isVisible = (el: Element): boolean => {
            const rect = el.getBoundingClientRect();
            if (rect.width <= 10 || rect.height <= 10) return false;
            if (
              rect.bottom <= 0 ||
              rect.top >= window.innerHeight ||
              rect.right <= 0 ||
              rect.left >= window.innerWidth
            ) {
              return false;
            }
            const style = window.getComputedStyle(el);
            return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
          };

          if (window.location.pathname.startsWith('/shorts/')) {
            const activeShorts = [
              document.querySelector('ytd-reel-video-renderer[is-active] video.html5-main-video'),
              document.querySelector('ytd-reel-video-renderer[is-active] video'),
              document.querySelector('#shorts-player video.html5-main-video'),
              document.querySelector('#shorts-player video'),
            ].filter(Boolean) as HTMLVideoElement[];
            for (const v of activeShorts) {
              if (v.readyState > 0 || v.currentTime > 0 || isVisible(v)) return v;
            }
          }

          const all = Array.from(document.querySelectorAll('video, audio')) as HTMLMediaElement[];
          if (all.length === 0) return null;
          return (
            all.find((m) => !m.paused && !m.ended && m.readyState >= 2 && isVisible(m)) ||
            all.find((m) => !m.paused && !m.ended && (m.currentTime > 0 || m.readyState >= 2)) ||
            all.find((m) => isVisible(m) && (m.readyState > 0 || m.currentTime > 0)) ||
            all.find((m) => m.currentTime > 0) ||
            all.find((m) => m.readyState > 0) ||
            all[0]
          );
        }

        const media = findMedia();
        if (!media) return { success: false, reason: 'No media player found in tab' };

        const win = window as unknown as {
          __swiftJotLoopInterval?: ReturnType<typeof setInterval> | null;
          __swiftJotVscodeLoopSettings?: { posA: number | null; posB: number | null; isLooping: boolean };
          __swiftJotVscodeLoopInterval?: ReturnType<typeof setInterval> | null;
        };

        // Always keep VS Code A-B settings isolated from Chrome popup's __swiftJotLoopSettings
        win.__swiftJotVscodeLoopSettings = { posA: a, posB: b, isLooping: loop };

        // Clear any previous loop interval (Chrome popup's or VS Code's) so VS Code's A-B bounds take precedence
        if (win.__swiftJotLoopInterval) {
          clearInterval(win.__swiftJotLoopInterval);
          win.__swiftJotLoopInterval = null;
        }
        if (win.__swiftJotVscodeLoopInterval) {
          clearInterval(win.__swiftJotVscodeLoopInterval);
          win.__swiftJotVscodeLoopInterval = null;
        }

        if (!media.paused) {
          media.pause();
          return { success: true, isPlaying: false, currentTime: media.currentTime };
        }

        const startA = a !== null ? Math.max(a, 0) : null;
        const endB = b !== null ? Math.min(b, media.duration || Infinity) : null;

        if (startA !== null) {
          if (media.currentTime < startA || (endB !== null && media.currentTime >= endB)) {
            media.currentTime = startA;
          }
        }

        const checkBoundary = () => {
          const s = win.__swiftJotVscodeLoopSettings || { posA: a, posB: b, isLooping: loop };
          const currA = s.posA !== null ? Math.max(s.posA, 0) : 0;
          const currB = s.posB !== null ? Math.min(s.posB, media.duration || Infinity) : null;
          const currLoop = s.isLooping;

          if (currB !== null && media.currentTime >= currB) {
            if (currLoop) {
              media.currentTime = currA;
              media.play().catch(() => {});
            } else {
              media.currentTime = currB;
              media.pause();
              if (win.__swiftJotVscodeLoopInterval) {
                clearInterval(win.__swiftJotVscodeLoopInterval);
                win.__swiftJotVscodeLoopInterval = null;
              }
            }
          } else if (currLoop && media.ended) {
            media.currentTime = currA;
            media.play().catch(() => {});
          }
        };

        win.__swiftJotVscodeLoopInterval = setInterval(checkBoundary, 35);

        const onMediaPause = () => {
          if (win.__swiftJotVscodeLoopInterval) {
            clearInterval(win.__swiftJotVscodeLoopInterval);
            win.__swiftJotVscodeLoopInterval = null;
          }
          media.removeEventListener('pause', onMediaPause);
        };
        media.addEventListener('pause', onMediaPause);

        media.play().catch(() => {});
        return { success: true, isPlaying: true, currentTime: media.currentTime };
      },
    });

    const res = results?.[0]?.result;
    if (!res || !res.success) {
      return { ok: false, error: res?.reason || 'No media player found in current tab' };
    }

    return {
      ok: true,
      data: {
        isPlaying: Boolean(res.isPlaying),
        currentTime: typeof res.currentTime === 'number' ? res.currentTime : 0,
      },
    };
  } catch (err) {
    console.error('Failed to play/pause media in tab:', err);
    return {
      ok: false,
      error: 'Cannot control playback in this tab (script access is enabled for YouTube, Facebook, and local media files)',
    };
  }
}

export async function syncVscodeLoopInTab(
  tab: chrome.tabs.Tab,
  params: LoopControlParams
): Promise<MediaResult<{ synced: boolean }>> {
  if (!tab || typeof tab.id !== 'number') {
    return { ok: false, error: 'No active tab found in selected Chrome window' };
  }

  const fileErr = await checkFileAccessIfNeeded(tab.url || '');
  if (fileErr) return { ok: false, error: fileErr };

  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      args: [params.posA, params.posB, params.isLooping],
      func: (a: number | null, b: number | null, loop: boolean) => {
        const win = window as unknown as {
          __swiftJotLoopInterval?: ReturnType<typeof setInterval> | null;
          __swiftJotVscodeLoopSettings?: { posA: number | null; posB: number | null; isLooping: boolean };
          __swiftJotVscodeLoopInterval?: ReturnType<typeof setInterval> | null;
        };

        // Update only VS Code's isolated loop settings; never touch Chrome popup's settings
        win.__swiftJotVscodeLoopSettings = { posA: a, posB: b, isLooping: loop };

        if ((loop || b !== null) && !win.__swiftJotVscodeLoopInterval) {
          const isVisible = (el: Element): boolean => {
            const rect = el.getBoundingClientRect();
            if (rect.width <= 10 || rect.height <= 10) return false;
            if (
              rect.bottom <= 0 ||
              rect.top >= window.innerHeight ||
              rect.right <= 0 ||
              rect.left >= window.innerWidth
            ) {
              return false;
            }
            const style = window.getComputedStyle(el);
            return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
          };
          const shortsActive = window.location.pathname.startsWith('/shorts/')
            ? ((document.querySelector('ytd-reel-video-renderer[is-active] video.html5-main-video') ||
                document.querySelector('#shorts-player video.html5-main-video')) as HTMLVideoElement | null)
            : null;
          const all = Array.from(document.querySelectorAll('video, audio')) as HTMLMediaElement[];
          const media =
            (shortsActive && (shortsActive.readyState > 0 || shortsActive.currentTime > 0) ? shortsActive : null) ||
            all.find((m) => !m.paused && !m.ended && m.readyState >= 2 && isVisible(m)) ||
            all.find((m) => !m.paused && !m.ended && (m.currentTime > 0 || m.readyState >= 2)) ||
            all.find((m) => isVisible(m) && m.readyState > 0) ||
            all[0] ||
            null;
          if (media && !media.paused) {
            if (win.__swiftJotLoopInterval) {
              clearInterval(win.__swiftJotLoopInterval);
              win.__swiftJotLoopInterval = null;
            }
            win.__swiftJotVscodeLoopInterval = setInterval(() => {
              const s = win.__swiftJotVscodeLoopSettings;
              if (!s) return;
              const currA = s.posA !== null ? Math.max(s.posA, 0) : 0;
              const currB = s.posB !== null ? Math.min(s.posB, media.duration || Infinity) : null;
              if (currB !== null && media.currentTime >= currB) {
                if (s.isLooping) {
                  media.currentTime = currA;
                  media.play().catch(() => {});
                } else {
                  media.currentTime = currB;
                  media.pause();
                  if (win.__swiftJotVscodeLoopInterval) {
                    clearInterval(win.__swiftJotVscodeLoopInterval);
                    win.__swiftJotVscodeLoopInterval = null;
                  }
                }
              } else if (s.isLooping && media.ended) {
                media.currentTime = currA;
                media.play().catch(() => {});
              }
            }, 35);
          }
        }
      },
    });
    return { ok: true, data: { synced: true } };
  } catch {
    return { ok: true, data: { synced: false } };
  }
}

export function normalizeToLocalFileUrl(pathOrUrl: string): string {
  const trimmed = pathOrUrl.trim().replace(/[.,;:!?)]+$/, '');
  if (/^file:\/\//i.test(trimmed)) {
    const fixed = /^file:\/\/[a-zA-Z]:/i.test(trimmed)
      ? trimmed.replace(/^file:\/\//i, 'file:///')
      : trimmed;
    try {
      return new URL(fixed).href;
    } catch {
      return fixed;
    }
  }
  if (/^[a-zA-Z]:[/\\]/.test(trimmed)) {
    const normalizedPath = trimmed.replace(/\\/g, '/');
    const segments = normalizedPath.split('/');
    const encoded = segments
      .map((seg, idx) => (idx === 0 && /^[a-zA-Z]:$/.test(seg) ? seg : encodeURIComponent(seg)))
      .join('/');
    return `file:///${encoded}`;
  }
  if (trimmed.startsWith('/')) {
    const encoded = trimmed
      .split('/')
      .map((seg) => encodeURIComponent(seg))
      .join('/');
    return `file://${encoded}`;
  }
  return trimmed;
}

export async function openMediaUrlInWindow(
  windowId: number | undefined,
  rawUrl: string
): Promise<MediaResult<{ url: string }>> {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, error: 'Empty media URL' };
  }

  const isLocalPath =
    trimmed.startsWith('file://') || /^[a-zA-Z]:[/\\]/.test(trimmed) || trimmed.startsWith('/');
  const targetUrl = isLocalPath
    ? normalizeToLocalFileUrl(trimmed)
    : /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;

  if (isLocalPath) {
    const isAllowed = await chrome.extension.isAllowedFileSchemeAccess().catch(() => false);
    if (!isAllowed) {
      return {
        ok: false,
        error: 'Enable "Allow access to file URLs" for Swift Jot in chrome://extensions',
      };
    }
  }

  try {
    let tab: chrome.tabs.Tab | undefined;
    if (typeof windowId === 'number') {
      const tabs = await chrome.tabs.query({ active: true, windowId });
      tab = tabs[0];
    }
    if (!tab) {
      const normalWindows = await chrome.windows.getAll({ windowTypes: ['normal'], populate: true });
      const targetWin = normalWindows.find((w) => w.focused) || normalWindows[0];
      tab = targetWin?.tabs?.find((t) => t.active) || targetWin?.tabs?.[0];
    }

    if (!tab || typeof tab.id !== 'number') {
      await chrome.tabs.create({ windowId, url: targetUrl });
      return { ok: true, data: { url: targetUrl } };
    }

    const tabId = tab.id;
    if (isLocalPath) {
      const currentNormalized = beautifyFileUrl(tab.url || '');
      const targetNormalized = beautifyFileUrl(targetUrl);
      if (currentNormalized === targetNormalized) {
        await chrome.scripting
          .executeScript({
            target: { tabId },
            func: () => {
              const media = (document.querySelector('video') ||
                document.querySelector('audio')) as HTMLMediaElement | null;
              if (media) {
                media.play().catch(() => {});
              }
            },
          })
          .catch(() => {});
        return { ok: true, data: { url: targetUrl } };
      }

      const playOnComplete = (updatedTabId: number, changeInfo: chrome.tabs.OnUpdatedInfo) => {
        if (updatedTabId === tabId && changeInfo.status === 'complete') {
          chrome.tabs.onUpdated.removeListener(playOnComplete);
          chrome.scripting
            .executeScript({
              target: { tabId },
              func: () => {
                const media = (document.querySelector('video') ||
                  document.querySelector('audio')) as HTMLMediaElement | null;
                if (media) {
                  media.play().catch(() => {});
                }
              },
            })
            .catch(() => {});
        }
      };
      chrome.tabs.onUpdated.addListener(playOnComplete);
      setTimeout(() => chrome.tabs.onUpdated.removeListener(playOnComplete), 15000);
    }

    await chrome.tabs.update(tabId, { url: targetUrl });
    return { ok: true, data: { url: targetUrl } };
  } catch (err) {
    console.error('Failed to open media URL in Chrome window:', err);
    return { ok: false, error: 'Failed to open media link in Chrome' };
  }
}

export async function getPlaybackStatusInTab(
  tab: chrome.tabs.Tab
): Promise<MediaResult<PlaybackStatusData>> {
  if (!tab || typeof tab.id !== 'number') {
    return { ok: false, error: 'No active tab found in selected Chrome window' };
  }

  const fileErr = await checkFileAccessIfNeeded(tab.url || '');
  if (fileErr) return { ok: false, error: fileErr };

  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        const isVisible = (el: Element): boolean => {
          const rect = el.getBoundingClientRect();
          if (rect.width <= 10 || rect.height <= 10) return false;
          if (
            rect.bottom <= 0 ||
            rect.top >= window.innerHeight ||
            rect.right <= 0 ||
            rect.left >= window.innerWidth
          ) {
            return false;
          }
          const style = window.getComputedStyle(el);
          return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
        };

        if (window.location.pathname.startsWith('/shorts/')) {
          const activeShorts = [
            document.querySelector('ytd-reel-video-renderer[is-active] video.html5-main-video'),
            document.querySelector('ytd-reel-video-renderer[is-active] video'),
            document.querySelector('#shorts-player video.html5-main-video'),
            document.querySelector('#shorts-player video'),
          ].filter(Boolean) as HTMLVideoElement[];
          for (const v of activeShorts) {
            if (v.readyState > 0 || v.currentTime > 0 || isVisible(v)) {
              return { hasMedia: true, isPlaying: !v.paused, currentTime: v.currentTime };
            }
          }
        }

        const all = Array.from(document.querySelectorAll('video, audio')) as HTMLMediaElement[];
        if (all.length === 0) {
          return { hasMedia: false, isPlaying: false, currentTime: null };
        }
        const media =
          all.find((m) => !m.paused && !m.ended && m.readyState >= 2 && isVisible(m)) ||
          all.find((m) => !m.paused && !m.ended && (m.currentTime > 0 || m.readyState >= 2)) ||
          all.find((m) => isVisible(m) && (m.readyState > 0 || m.currentTime > 0)) ||
          all.find((m) => m.currentTime > 0) ||
          all.find((m) => m.readyState > 0) ||
          all[0];
        return { hasMedia: true, isPlaying: !media.paused, currentTime: media.currentTime };
      },
    });

    const res = results?.[0]?.result;
    return {
      ok: true,
      data: {
        hasMedia: Boolean(res?.hasMedia),
        isPlaying: Boolean(res?.isPlaying),
        currentTime: typeof res?.currentTime === 'number' ? res.currentTime : null,
      },
    };
  } catch {
    return {
      ok: true,
      data: { hasMedia: false, isPlaying: false, currentTime: null },
    };
  }
}
