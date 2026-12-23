import { deleteState, loadState, saveState } from './kit/platform';
import { MAX_ALBUM_PHOTOS, PHOTO_DATA_PREFIX, PHOTO_INDEX_KEY } from './config';
import type { DayPhase, PhotoEntry } from './types';

interface PhotoMetaRecord {
  id: string;
  caption: string;
  dayNumber: number;
  dayPhase: DayPhase;
  clockText: string;
  roomLabel: string;
  timestamp: number;
}

export interface PhotoCaptureMeta {
  caption: string;
  dayNumber: number;
  dayPhase: DayPhase;
  clockText: string;
  roomLabel: string;
}

/**
 * Compresses a captured HTMLImageElement or canvas into a compact JPEG data URL
 * so each photo stays well within host storage per-key limits (~15-30 KB).
 */
export function compressSnapshotToDataUrl(
  source: HTMLImageElement | HTMLCanvasElement,
  maxWidth = 720,
  quality = 0.8,
): string {
  const srcW = source instanceof HTMLImageElement ? source.naturalWidth || source.width : source.width;
  const srcH = source instanceof HTMLImageElement ? source.naturalHeight || source.height : source.height;
  if (srcW <= 0 || srcH <= 0) return '';

  const scale = Math.min(1, maxWidth / srcW);
  const dstW = Math.max(1, Math.round(srcW * scale));
  const dstH = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = dstW;
  canvas.height = dstH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#4e3120';
  ctx.fillRect(0, 0, dstW, dstH);
  ctx.drawImage(source, 0, 0, dstW, dstH);
  try {
    return canvas.toDataURL('image/jpeg', quality);
  } catch {
    return '';
  }
}

export class PhotoAlbumStore {
  private photos: PhotoEntry[] = [];
  private loaded = false;

  async load(): Promise<PhotoEntry[]> {
    if (this.loaded) return this.photos;
    this.loaded = true;

    try {
      const index = await loadState<PhotoMetaRecord[]>(PHOTO_INDEX_KEY, []);
      if (!Array.isArray(index) || index.length === 0) {
        this.photos = [];
        return this.photos;
      }

      const hydrated: PhotoEntry[] = [];
      for (const meta of index.slice(0, MAX_ALBUM_PHOTOS)) {
        if (!meta || typeof meta.id !== 'string') continue;
        const dataUrl = await loadState<string>(`${PHOTO_DATA_PREFIX}${meta.id}`, '');
        if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/')) {
          hydrated.push({
            id: meta.id,
            dataUrl,
            caption: meta.caption || 'Miyav Anısı',
            dayNumber: Number.isFinite(meta.dayNumber) ? meta.dayNumber : 1,
            dayPhase: meta.dayPhase || 'day',
            clockText: meta.clockText || '09:00',
            roomLabel: meta.roomLabel || 'Ana Oda',
            timestamp: Number.isFinite(meta.timestamp) ? meta.timestamp : Date.now(),
          });
        }
      }
      this.photos = hydrated;
    } catch {
      this.photos = [];
    }
    return this.photos;
  }

  getPhotos(): PhotoEntry[] {
    return this.photos;
  }

  getCount(): number {
    return this.photos.length;
  }

  async addPhoto(dataUrl: string, meta: PhotoCaptureMeta): Promise<PhotoEntry | null> {
    if (!dataUrl || !dataUrl.startsWith('data:image/')) return null;

    const entry: PhotoEntry = {
      id: `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      dataUrl,
      caption: meta.caption,
      dayNumber: meta.dayNumber,
      dayPhase: meta.dayPhase,
      clockText: meta.clockText,
      roomLabel: meta.roomLabel,
      timestamp: Date.now(),
    };

    // Prepend newest photo first
    this.photos.unshift(entry);

    // Enforce max album size, removing oldest from storage
    const removed: PhotoEntry[] = [];
    while (this.photos.length > MAX_ALBUM_PHOTOS) {
      const old = this.photos.pop();
      if (old) removed.push(old);
    }

    try {
      await saveState(`${PHOTO_DATA_PREFIX}${entry.id}`, entry.dataUrl);
      for (const old of removed) {
        await deleteState(`${PHOTO_DATA_PREFIX}${old.id}`).catch(() => undefined);
      }
      await this.persistIndex();
    } catch {
      // Still keep in memory even if host storage quota is tight
    }

    return entry;
  }

  async deletePhoto(id: string): Promise<boolean> {
    const idx = this.photos.findIndex((p) => p.id === id);
    if (idx === -1) return false;
    this.photos.splice(idx, 1);

    try {
      await deleteState(`${PHOTO_DATA_PREFIX}${id}`);
      await this.persistIndex();
    } catch {
      // Non-fatal
    }
    return true;
  }

  downloadPhoto(photo: PhotoEntry): boolean {
    try {
      const dataUrl = photo.dataUrl;
      if (!dataUrl || !dataUrl.startsWith('data:image/')) return false;

      const commaIdx = dataUrl.indexOf(',');
      if (commaIdx === -1) return false;
      const header = dataUrl.slice(0, commaIdx);
      const base64 = dataUrl.slice(commaIdx + 1);
      const mimeMatch = header.match(/data:(image\/[a-zA-Z0-9.+-]+);base64/);
      const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
      const ext = mime === 'image/png' ? 'png' : 'jpg';

      // Decode base64 synchronously inside the user gesture so browser download blockers don't drop it
      const binaryStr = window.atob(base64);
      const bytes = new Uint8Array(binaryStr.length);
      for (let i = 0; i < binaryStr.length; i++) {
        bytes[i] = binaryStr.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: mime });
      const blobUrl = URL.createObjectURL(blob);

      const safeDate = new Date(photo.timestamp).toISOString().slice(0, 10);
      const safeClock = (photo.clockText || '00-00').replace(/[^0-9]/g, '');
      const filename = `miyav-mesaisi-gun${photo.dayNumber}-${safeDate}-${safeClock}.${ext}`;

      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = filename;
      link.rel = 'noopener';
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      window.setTimeout(() => {
        try {
          URL.revokeObjectURL(blobUrl);
        } catch {
          // Ignore
        }
      }, 12000);
      return true;
    } catch {
      // Fallback: try direct data URL anchor
      try {
        const link = document.createElement('a');
        link.href = photo.dataUrl;
        link.download = `miyav-mesaisi-gun${photo.dayNumber}.jpg`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        return true;
      } catch {
        return false;
      }
    }
  }

  private async persistIndex(): Promise<void> {
    const index: PhotoMetaRecord[] = this.photos.map((p) => ({
      id: p.id,
      caption: p.caption,
      dayNumber: p.dayNumber,
      dayPhase: p.dayPhase,
      clockText: p.clockText,
      roomLabel: p.roomLabel,
      timestamp: p.timestamp,
    }));
    await saveState(PHOTO_INDEX_KEY, index);
  }
}
