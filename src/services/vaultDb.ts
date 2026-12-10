import type { MediaTrack, QuotaSettings, StorageSummary } from '../types/media';

const DB_NAME = 'drivecast-vault-v1';
const DB_VERSION = 1;
const TRACKS_STORE = 'tracks';
const BLOBS_STORE = 'blobs';
const SETTINGS_STORE = 'settings';

const DEFAULT_QUOTA_SETTINGS: QuotaSettings = {
  maxBytes: 500 * 1024 * 1024, // 500 MB default offline cap
  autoEvictUnpinned: true,
  offlineOnlyMode: false,
};

const ALLOWED_UPLOAD_EXTENSIONS = ['.mp3', '.m4a', '.mp4', '.wav', '.ogg', '.oga', '.aac', '.opus', '.flac', '.webm'];
const MAX_UPLOAD_BYTES = 250 * 1024 * 1024;

interface StoredBlobRecord {
  id: string;
  blob: Blob;
  mimeType: string;
  byteSize: number;
}

export function isSafeMediaUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('/src/assets/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'blob:';
  } catch {
    return false;
  }
}

export function validateUploadedAudioFile(file: File): { valid: boolean; reason?: string } {
  if (!file) return { valid: false, reason: 'No file selected.' };
  if (file.size <= 0) return { valid: false, reason: 'Selected file is empty.' };
  if (file.size > MAX_UPLOAD_BYTES) {
    return { valid: false, reason: 'Audio file exceeds the 250 MB upload cap.' };
  }
  const lowerName = file.name.toLowerCase();
  const hasValidExt = ALLOWED_UPLOAD_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
  const hasAudioMime = file.type.startsWith('audio/') || file.type === 'video/webm' || file.type === 'video/mp4';

  if (!hasAudioMime && !hasValidExt) {
    return { valid: false, reason: 'Unsupported file format. Please upload MP3, M4A, WAV, OGG, or AAC audio.' };
  }
  return { valid: true };
}

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(TRACKS_STORE)) {
        db.createObjectStore(TRACKS_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(BLOBS_STORE)) {
        db.createObjectStore(BLOBS_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(SETTINGS_STORE)) {
        db.createObjectStore(SETTINGS_STORE, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Failed to open offline audio vault.'));
  });
}

export async function getAllTracks(): Promise<MediaTrack[]> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TRACKS_STORE, 'readonly');
    const store = tx.objectStore(TRACKS_STORE);
    const req = store.getAll();
    req.onsuccess = () => {
      const list = (req.result as MediaTrack[]) || [];
      list.sort((a, b) => b.addedAt - a.addedAt);
      resolve(list);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function saveTrack(track: MediaTrack): Promise<void> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TRACKS_STORE, 'readwrite');
    tx.objectStore(TRACKS_STORE).put(track);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteTrackRecord(id: string): Promise<void> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([TRACKS_STORE, BLOBS_STORE], 'readwrite');
    tx.objectStore(TRACKS_STORE).delete(id);
    tx.objectStore(BLOBS_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveAudioBlob(id: string, blob: Blob): Promise<void> {
  const db = await openVaultDb();
  const record: StoredBlobRecord = {
    id,
    blob,
    mimeType: blob.type || 'audio/mpeg',
    byteSize: blob.size,
  };
  return new Promise((resolve, reject) => {
    const tx = db.transaction(BLOBS_STORE, 'readwrite');
    tx.objectStore(BLOBS_STORE).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getAudioBlob(id: string): Promise<Blob | null> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(BLOBS_STORE, 'readonly');
    const req = tx.objectStore(BLOBS_STORE).get(id);
    req.onsuccess = () => {
      const rec = req.result as StoredBlobRecord | undefined;
      resolve(rec ? rec.blob : null);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function deleteAudioBlob(id: string): Promise<void> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(BLOBS_STORE, 'readwrite');
    tx.objectStore(BLOBS_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getQuotaSettings(): Promise<QuotaSettings> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SETTINGS_STORE, 'readonly');
    const req = tx.objectStore(SETTINGS_STORE).get('quota');
    req.onsuccess = () => {
      const value = req.result?.value as QuotaSettings | undefined;
      resolve(value ? { ...DEFAULT_QUOTA_SETTINGS, ...value } : DEFAULT_QUOTA_SETTINGS);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function saveQuotaSettings(settings: QuotaSettings): Promise<void> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SETTINGS_STORE, 'readwrite');
    tx.objectStore(SETTINGS_STORE).put({ key: 'quota', value: settings });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getStorageSummary(tracks: MediaTrack[]): Promise<StorageSummary> {
  const cachedTracks = tracks.filter((t) => t.offlineStatus === 'cached' && t.hasLocalAudioBlob);
  const vaultUsedBytes = cachedTracks.reduce((sum, t) => sum + (t.byteSize || 0), 0);

  let browserUsageBytes: number | null = null;
  let browserQuotaBytes: number | null = null;

  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      browserUsageBytes = typeof est.usage === 'number' ? est.usage : null;
      browserQuotaBytes = typeof est.quota === 'number' ? est.quota : null;
    } catch {
      // ignore unsupported storage estimate errors
    }
  }

  return {
    vaultUsedBytes,
    cachedTrackCount: cachedTracks.length,
    browserUsageBytes,
    browserQuotaBytes,
  };
}

export async function enforceQuotaBeforeSave(
  incomingBytes: number,
  tracks: MediaTrack[],
  settings: QuotaSettings,
  protectTrackId?: string
): Promise<{ allowed: boolean; evictedIds: string[]; evictedTitles: string[]; reason?: string }> {
  if (incomingBytes > settings.maxBytes) {
    return {
      allowed: false,
      evictedIds: [],
      evictedTitles: [],
      reason: 'File size exceeds your configured offline storage limit. Raise your storage cap in Offline Vault.',
    };
  }

  const cached = tracks.filter(
    (t) => t.offlineStatus === 'cached' && t.hasLocalAudioBlob && t.id !== protectTrackId
  );
  let currentUsed = cached.reduce((sum, t) => sum + (t.byteSize || 0), 0);

  if (currentUsed + incomingBytes <= settings.maxBytes) {
    return { allowed: true, evictedIds: [], evictedTitles: [] };
  }

  if (!settings.autoEvictUnpinned) {
    return {
      allowed: false,
      evictedIds: [],
      evictedTitles: [],
      reason: 'Offline storage limit reached. Enable Auto-Evict Unpinned or clear space in Offline Vault.',
    };
  }

  // Evict oldest unpinned cached tracks first
  const candidates = cached
    .filter((t) => !t.pinned)
    .sort((a, b) => a.addedAt - b.addedAt);

  const evictedIds: string[] = [];
  const evictedTitles: string[] = [];

  for (const candidate of candidates) {
    if (currentUsed + incomingBytes <= settings.maxBytes) break;
    await deleteAudioBlob(candidate.id);
    const updated: MediaTrack = {
      ...candidate,
      offlineStatus: candidate.remoteAudioUrl ? 'none' : candidate.youtubeVideoId ? 'online-only' : 'none',
      hasLocalAudioBlob: false,
      byteSize: 0,
    };
    await saveTrack(updated);
    currentUsed -= candidate.byteSize || 0;
    evictedIds.push(candidate.id);
    evictedTitles.push(candidate.title);
  }

  if (currentUsed + incomingBytes > settings.maxBytes) {
    return {
      allowed: false,
      evictedIds,
      evictedTitles,
      reason: 'Not enough unpinned space available. Unpin tracks or raise your storage cap.',
    };
  }

  return { allowed: true, evictedIds, evictedTitles };
}
