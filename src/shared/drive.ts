export type DriveFileFormat = 'txt' | 'md';

export interface DriveLinkedFile {
  fileId: string;
  fileName: string;
  format: DriveFileFormat;
  mimeType: string;
  webViewLink?: string;
}

export interface DriveNoteState {
  linkedFile: DriveLinkedFile | null;
  dirty: boolean;
  lastSyncedContent: string | null;
  lastSyncedAt: number | null;
  lastError: string | null;
}

export interface DriveFileListItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  size?: string;
  webViewLink?: string;
  parents?: string[];
}

export interface DriveFolderItem {
  id: string;
  name: string;
  parents?: string[];
  displayPath: string;
}

export const DRIVE_STATE_STORAGE_KEY = 'swiftJotDriveState';
export const DRIVE_FOLDER_ID_STORAGE_KEY = 'swiftJotDriveFolderId';
export const DRIVE_LAST_FOLDER_STORAGE_KEY = 'swiftJotLastDriveFolderId';
export const DRIVE_FOLDER_NAME = 'Swift Jot';

const DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';

export function createEmptyDriveState(): DriveNoteState {
  return {
    linkedFile: null,
    dirty: false,
    lastSyncedContent: null,
    lastSyncedAt: null,
    lastError: null,
  };
}

export function getMimeTypeForFormat(format: DriveFileFormat): string {
  return format === 'md' ? 'text/markdown' : 'text/plain';
}

export function detectFormatFromFile(fileName: string, mimeType?: string): DriveFileFormat {
  const lower = fileName.trim().toLowerCase();
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) {
    return 'md';
  }
  if (lower.endsWith('.txt')) {
    return 'txt';
  }
  if (mimeType && mimeType.toLowerCase().includes('markdown')) {
    return 'md';
  }
  return 'txt';
}

export function normalizeDriveFileName(rawName: string, format: DriveFileFormat): string {
  // Strip illegal path/control characters while preserving Unicode titles
  const cleaned = rawName
    .replace(/[\\/:*?"<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const base = cleaned.replace(/\.(txt|md|markdown)$/i, '').trim() || 'Untitled Note';
  return `${base}.${format}`;
}

export function suggestNoteFileName(content: string): string {
  const lines = content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  for (const line of lines) {
    // Prefer title after 🏷️ if the user inserted a Swift Jot media link line
    const tagIdx = line.indexOf('🏷️');
    if (tagIdx !== -1) {
      const taggedTitle = line.slice(tagIdx + '🏷️'.length).trim();
      if (taggedTitle && taggedTitle !== '(untitled)') {
        const sanitized = taggedTitle.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim();
        if (sanitized) {
          return sanitized.slice(0, 60).trim();
        }
      }
    }

    // Skip lines that are purely a URL or timestamp
    if (/^(?:https?:\/\/|file:\/\/|youtu\.be\/)/i.test(line)) {
      continue;
    }

    const withoutHeading = line.replace(/^#+\s*/, '').replace(/^\d{2}:\d{2}:\d{2}\.\d{3}\s*/, '').trim();
    const sanitized = withoutHeading.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim();
    if (sanitized.length >= 2) {
      return sanitized.slice(0, 60).trim();
    }
  }

  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `Swift Jot ${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export async function loadDriveState(): Promise<DriveNoteState> {
  try {
    const data = (await chrome.storage.local.get(DRIVE_STATE_STORAGE_KEY)) as {
      [DRIVE_STATE_STORAGE_KEY]?: Partial<DriveNoteState>;
    };
    const saved = data?.[DRIVE_STATE_STORAGE_KEY];
    if (!saved || typeof saved !== 'object') {
      return createEmptyDriveState();
    }
    const linked = saved.linkedFile;
    const linkedFile: DriveLinkedFile | null =
      linked && typeof linked.fileId === 'string' && typeof linked.fileName === 'string'
        ? {
            fileId: linked.fileId,
            fileName: linked.fileName,
            format: linked.format === 'md' ? 'md' : detectFormatFromFile(linked.fileName, linked.mimeType),
            mimeType: typeof linked.mimeType === 'string' ? linked.mimeType : getMimeTypeForFormat(linked.format === 'md' ? 'md' : 'txt'),
            webViewLink: typeof linked.webViewLink === 'string' ? linked.webViewLink : undefined,
          }
        : null;

    return {
      linkedFile,
      dirty: Boolean(saved.dirty),
      lastSyncedContent: typeof saved.lastSyncedContent === 'string' ? saved.lastSyncedContent : null,
      lastSyncedAt: typeof saved.lastSyncedAt === 'number' ? saved.lastSyncedAt : null,
      lastError: typeof saved.lastError === 'string' ? saved.lastError : null,
    };
  } catch {
    return createEmptyDriveState();
  }
}

export async function saveDriveState(state: DriveNoteState): Promise<void> {
  await chrome.storage.local.set({ [DRIVE_STATE_STORAGE_KEY]: state });
}

export async function getAuthToken(interactive: boolean): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    chrome.identity.getAuthToken({ interactive }, (result) => {
      const lastErr = chrome.runtime.lastError;
      if (lastErr) {
        reject(new Error(lastErr.message || 'Google authentication failed.'));
        return;
      }
      // Handle both string and GetAuthTokenResult object shapes across Chrome/@types versions
      const token =
        typeof result === 'string'
          ? result
          : result && typeof (result as { token?: string }).token === 'string'
            ? (result as { token?: string }).token
            : undefined;
      if (!token) {
        reject(new Error('Could not obtain Google Drive access token.'));
        return;
      }
      resolve(token);
    });
  });
}

async function removeCachedToken(token: string): Promise<void> {
  return new Promise<void>((resolve) => {
    chrome.identity.removeCachedAuthToken({ token }, () => {
      resolve();
    });
  });
}

async function driveFetch(
  url: string,
  init: RequestInit,
  interactive: boolean
): Promise<Response> {
  let token = await getAuthToken(interactive);

  const run = (authToken: string) => {
    const headers = new Headers(init.headers || {});
    headers.set('Authorization', `Bearer ${authToken}`);
    return fetch(url, { ...init, headers });
  };

  let res = await run(token);
  if (res.status === 401) {
    await removeCachedToken(token);
    token = await getAuthToken(interactive);
    res = await run(token);
  }

  return res;
}

async function extractDriveErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const text = await res.text();
    if (text) {
      try {
        const parsed = JSON.parse(text) as { error?: { message?: string } };
        if (parsed?.error?.message) {
          return parsed.error.message;
        }
      } catch {
        // Not JSON
      }
      return `${fallback} (${res.status})`;
    }
  } catch {
    // Ignore read failure
  }
  return `${fallback} (${res.status})`;
}

export async function ensureSwiftJotFolder(interactive: boolean): Promise<string | null> {
  try {
    const stored = (await chrome.storage.local.get(DRIVE_FOLDER_ID_STORAGE_KEY)) as {
      [DRIVE_FOLDER_ID_STORAGE_KEY]?: string;
    };
    const cachedId = stored?.[DRIVE_FOLDER_ID_STORAGE_KEY];
    if (cachedId) {
      const checkRes = await driveFetch(
        `${DRIVE_FILES_API}/${encodeURIComponent(cachedId)}?fields=id,trashed`,
        { method: 'GET' },
        interactive
      );
      if (checkRes.ok) {
        const meta = (await checkRes.json()) as { id?: string; trashed?: boolean };
        if (meta.id && !meta.trashed) {
          return meta.id;
        }
      }
    }

    const q = encodeURIComponent(
      `name = '${DRIVE_FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
    );
    const listRes = await driveFetch(
      `${DRIVE_FILES_API}?q=${q}&fields=files(id,name)&pageSize=1&spaces=drive`,
      { method: 'GET' },
      interactive
    );
    if (listRes.ok) {
      const listData = (await listRes.json()) as { files?: Array<{ id?: string }> };
      const existingId = listData.files?.[0]?.id;
      if (existingId) {
        await chrome.storage.local.set({ [DRIVE_FOLDER_ID_STORAGE_KEY]: existingId });
        return existingId;
      }
    }

    const createRes = await driveFetch(
      `${DRIVE_FILES_API}?fields=id`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=UTF-8' },
        body: JSON.stringify({
          name: DRIVE_FOLDER_NAME,
          mimeType: 'application/vnd.google-apps.folder',
        }),
      },
      interactive
    );
    if (createRes.ok) {
      const created = (await createRes.json()) as { id?: string };
      if (created.id) {
        await chrome.storage.local.set({ [DRIVE_FOLDER_ID_STORAGE_KEY]: created.id });
        return created.id;
      }
    }
  } catch {
    // Fall back to Drive root if folder lookup/creation fails
  }
  return null;
}

export function buildFolderDisplayPaths(
  rawFolders: Array<{ id: string; name: string; parents?: string[] }>
): DriveFolderItem[] {
  const byId = new Map<string, { id: string; name: string; parents?: string[] }>();
  for (const folder of rawFolders) {
    byId.set(folder.id, folder);
  }

  const resolvePath = (folder: { id: string; name: string; parents?: string[] }): string => {
    const parts: string[] = [folder.name];
    const visited = new Set<string>([folder.id]);
    let parentId = folder.parents?.[0];
    while (parentId && !visited.has(parentId)) {
      const parent = byId.get(parentId);
      if (!parent) break;
      visited.add(parent.id);
      parts.unshift(parent.name);
      parentId = parent.parents?.[0];
    }
    return parts.join(' / ');
  };

  return rawFolders
    .map((f) => ({
      id: f.id,
      name: f.name,
      parents: f.parents,
      displayPath: resolvePath(f),
    }))
    .sort((a, b) => a.displayPath.localeCompare(b.displayPath, undefined, { sensitivity: 'base' }));
}

export async function listDriveFolders(interactive = true): Promise<DriveFolderItem[]> {
  const q = encodeURIComponent(
    "mimeType = 'application/vnd.google-apps.folder' and trashed = false"
  );
  const res = await driveFetch(
    `${DRIVE_FILES_API}?q=${q}&orderBy=name&pageSize=100&spaces=drive&fields=files(id,name,parents)`,
    { method: 'GET' },
    interactive
  );

  if (!res.ok) {
    throw new Error(await extractDriveErrorMessage(res, 'Failed to list Google Drive folders'));
  }

  const data = (await res.json()) as {
    files?: Array<{ id: string; name: string; parents?: string[] }>;
  };

  return buildFolderDisplayPaths(data.files || []);
}

export async function createDriveFolder(
  rawFolderName: string,
  parentFolderId?: string | null,
  interactive = true
): Promise<DriveFolderItem> {
  const name = rawFolderName
    .replace(/[\\/:*?"<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!name) {
    throw new Error('Folder name cannot be empty.');
  }

  const metadata: Record<string, unknown> = {
    name,
    mimeType: 'application/vnd.google-apps.folder',
  };
  if (parentFolderId) {
    metadata.parents = [parentFolderId];
  }

  const res = await driveFetch(
    `${DRIVE_FILES_API}?fields=id,name,parents`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify(metadata),
    },
    interactive
  );

  if (!res.ok) {
    throw new Error(await extractDriveErrorMessage(res, 'Failed to create folder in Google Drive'));
  }

  const created = (await res.json()) as { id: string; name: string; parents?: string[] };
  return {
    id: created.id,
    name: created.name || name,
    parents: created.parents,
    displayPath: created.name || name,
  };
}

export async function createDriveNote(
  rawFileName: string,
  format: DriveFileFormat,
  content: string,
  options?: { folderId?: string | null; interactive?: boolean }
): Promise<DriveLinkedFile> {
  const interactive = options?.interactive ?? true;
  const fileName = normalizeDriveFileName(rawFileName, format);
  const mimeType = getMimeTypeForFormat(format);

  let targetFolderId: string | null = null;
  if (options && 'folderId' in options) {
    targetFolderId = options.folderId || null;
  } else {
    targetFolderId = await ensureSwiftJotFolder(interactive);
  }

  const metadata: Record<string, unknown> = {
    name: fileName,
    mimeType,
  };
  if (targetFolderId) {
    metadata.parents = [targetFolderId];
  }

  const boundary = `swift_jot_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${mimeType}; charset=UTF-8\r\n\r\n` +
    `${content}\r\n` +
    `--${boundary}--`;

  const res = await driveFetch(
    `${DRIVE_UPLOAD_API}?uploadType=multipart&fields=id,name,mimeType,webViewLink`,
    {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    },
    interactive
  );

  if (!res.ok) {
    throw new Error(await extractDriveErrorMessage(res, 'Failed to create file in Google Drive'));
  }

  const data = (await res.json()) as {
    id: string;
    name: string;
    mimeType?: string;
    webViewLink?: string;
  };

  return {
    fileId: data.id,
    fileName: data.name || fileName,
    format,
    mimeType: data.mimeType || mimeType,
    webViewLink: data.webViewLink,
  };
}

export async function updateDriveNote(
  fileId: string,
  content: string,
  mimeType: string,
  interactive = false
): Promise<{ id: string; name?: string; modifiedTime?: string }> {
  const res = await driveFetch(
    `${DRIVE_UPLOAD_API}/${encodeURIComponent(fileId)}?uploadType=media&fields=id,name,modifiedTime`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': `${mimeType || 'text/plain'}; charset=UTF-8`,
      },
      body: content,
    },
    interactive
  );

  if (!res.ok) {
    if (res.status === 404) {
      throw new Error('Linked Google Drive file was deleted or is no longer accessible.');
    }
    throw new Error(await extractDriveErrorMessage(res, 'Failed to save note to Google Drive'));
  }

  return (await res.json()) as { id: string; name?: string; modifiedTime?: string };
}

export async function listDriveNotes(interactive = true): Promise<DriveFileListItem[]> {
  const q = encodeURIComponent(
    "trashed = false and mimeType != 'application/vnd.google-apps.folder'"
  );
  const res = await driveFetch(
    `${DRIVE_FILES_API}?q=${q}&orderBy=modifiedTime desc&pageSize=100&spaces=drive&fields=files(id,name,mimeType,modifiedTime,size,webViewLink,parents)`,
    { method: 'GET' },
    interactive
  );

  if (!res.ok) {
    throw new Error(await extractDriveErrorMessage(res, 'Failed to list Google Drive notes'));
  }

  const data = (await res.json()) as { files?: DriveFileListItem[] };
  const files = data.files || [];

  return files.filter((file) => {
    const lowerName = (file.name || '').toLowerCase();
    const lowerMime = (file.mimeType || '').toLowerCase();
    return (
      lowerName.endsWith('.txt') ||
      lowerName.endsWith('.md') ||
      lowerName.endsWith('.markdown') ||
      lowerMime === 'text/plain' ||
      lowerMime === 'text/markdown' ||
      lowerMime === 'text/x-markdown'
    );
  });
}

export async function downloadDriveNote(
  fileId: string,
  interactive = true
): Promise<string> {
  const res = await driveFetch(
    `${DRIVE_FILES_API}/${encodeURIComponent(fileId)}?alt=media`,
    { method: 'GET' },
    interactive
  );

  if (!res.ok) {
    throw new Error(await extractDriveErrorMessage(res, 'Failed to open file from Google Drive'));
  }

  return res.text();
}

export interface FlushDriveResult {
  ok: boolean;
  skipped?: boolean;
  error?: string;
}

const NOTE_STORAGE_KEY = 'swiftJotNote';
let inFlightFlush: Promise<FlushDriveResult> | null = null;

export async function flushPendingDriveSave(
  override?: { fileId: string; content: string; mimeType: string; interactive?: boolean }
): Promise<FlushDriveResult> {
  if (inFlightFlush) {
    return inFlightFlush;
  }

  const run = async (): Promise<FlushDriveResult> => {
    try {
      const state = await loadDriveState();
      const targetFileId = override?.fileId ?? state.linkedFile?.fileId;
      const targetMimeType = override?.mimeType ?? state.linkedFile?.mimeType ?? 'text/plain';
      if (!targetFileId) {
        return { ok: true, skipped: true };
      }

      let contentToUpload = override?.content;
      if (typeof contentToUpload !== 'string') {
        const stored = (await chrome.storage.local.get(NOTE_STORAGE_KEY)) as {
          [NOTE_STORAGE_KEY]?: string;
        };
        contentToUpload = typeof stored?.[NOTE_STORAGE_KEY] === 'string' ? stored[NOTE_STORAGE_KEY] : '';
      }

      if (!override && !state.dirty && state.lastSyncedContent === contentToUpload) {
        return { ok: true, skipped: true };
      }

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        const current = await loadDriveState();
        if (current.linkedFile?.fileId === targetFileId) {
          await saveDriveState({
            ...current,
            dirty: true,
            lastError: 'Offline — will sync when reconnected',
          });
        }
        return { ok: false, error: 'Offline — will sync when reconnected' };
      }

      await updateDriveNote(
        targetFileId,
        contentToUpload,
        targetMimeType,
        Boolean(override?.interactive)
      );

      // Re-read current state & note to avoid clobbering newer edits or file switches
      const [latestState, latestStored] = await Promise.all([
        loadDriveState(),
        chrome.storage.local.get(NOTE_STORAGE_KEY) as Promise<{ [NOTE_STORAGE_KEY]?: string }>,
      ]);

      if (latestState.linkedFile?.fileId === targetFileId) {
        const latestContent =
          typeof latestStored?.[NOTE_STORAGE_KEY] === 'string' ? latestStored[NOTE_STORAGE_KEY] : '';
        const stillDirty = latestContent !== contentToUpload;
        await saveDriveState({
          ...latestState,
          dirty: stillDirty,
          lastSyncedContent: contentToUpload,
          lastSyncedAt: Date.now(),
          lastError: null,
        });
      }

      return { ok: true };
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to save to Google Drive';
      const current = await loadDriveState();
      if (current.linkedFile) {
        await saveDriveState({
          ...current,
          dirty: true,
          lastError: errorMsg,
        });
      }
      return { ok: false, error: errorMsg };
    } finally {
      inFlightFlush = null;
    }
  };

  inFlightFlush = run();
  return inFlightFlush;
}
