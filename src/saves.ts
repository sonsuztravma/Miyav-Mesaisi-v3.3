import { deleteState, loadState, saveState } from './kit/platform';
import {
  DEFAULT_DIFFICULTY,
  DEFAULT_OWNER_NAME,
  DIFFICULTY_CONFIG,
  MAX_SAVE_SLOTS,
  SAVE_SLOT_DATA_PREFIX,
  SAVE_SLOTS_INDEX_KEY,
  SAVE_STORAGE_KEY,
  formatClockFromDayTime,
  getDayPhaseFromDayTime,
} from './config';
import type { DifficultyLevel, SaveDataV1, SaveSlotMeta } from './types';

function isValidSavePayload(raw: unknown): raw is SaveDataV1 {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Partial<SaveDataV1>;
  const hasHouses =
    Array.isArray(obj.houses) &&
    obj.houses.some((h) => h && Array.isArray(h.cats) && h.cats.length > 0);
  const hasLegacyCats = Array.isArray(obj.cats) && obj.cats.length > 0;
  return (hasHouses || hasLegacyCats) && Number.isFinite(obj.hygiene);
}

function computeStatusSummary(hygiene: number, catCount: number, houseCount: number): string {
  const h = Math.round(hygiene);
  const mood =
    h >= 80
      ? 'Huzurlu Ev'
      : h >= 50
        ? 'İdare Eder'
        : h >= 25
          ? 'Temizlik Gerekli'
          : 'Kritik Durum!';
  const houseTxt = houseCount > 1 ? ` • ${houseCount} Ev` : '';
  return `${mood} • %${h} Hijyen${houseTxt} (${catCount} Kedi)`;
}

export function buildSlotMetaFromSave(
  id: string,
  payload: SaveDataV1,
  slotName?: string,
  note?: string,
): SaveSlotMeta {
  const catCount =
    Array.isArray(payload.houses) && payload.houses.length > 0
      ? payload.houses.reduce((sum, h) => sum + (Array.isArray(h.cats) ? h.cats.length : 0), 0)
      : Array.isArray(payload.cats)
        ? payload.cats.length
        : 0;
  const houseCount = payload.secondHouseUnlocked ? 2 : 1;
  const ownerName = (payload.ownerName || DEFAULT_OWNER_NAME).slice(0, 18);
  const dayNumber = Number.isFinite(payload.dayNumber) && (payload.dayNumber ?? 0) >= 1 ? payload.dayNumber! : 1;
  const difficulty: DifficultyLevel =
    payload.difficulty && DIFFICULTY_CONFIG[payload.difficulty] ? payload.difficulty : DEFAULT_DIFFICULTY;
  const hygiene = Number.isFinite(payload.hygiene) ? Math.max(0, Math.min(100, Math.round(payload.hygiene))) : 100;
  const cleanName = (slotName ?? '').trim().slice(0, 36) || `${ownerName} — Gün ${dayNumber}`;
  const cleanNote = (note ?? '').trim().slice(0, 140);

  return {
    id,
    slotName: cleanName,
    note: cleanNote,
    ownerName,
    dayNumber,
    dayPhase: getDayPhaseFromDayTime(payload.dayTime),
    clockText: formatClockFromDayTime(payload.dayTime),
    score: Math.floor(Number.isFinite(payload.score) ? payload.score : 0),
    difficulty,
    catCount,
    houseCount,
    hygiene,
    statusSummary: computeStatusSummary(hygiene, catCount, houseCount),
    savedAt: Number.isFinite(payload.savedAt) ? payload.savedAt : Date.now(),
  };
}

export class SaveSlotsStore {
  private slots: SaveSlotMeta[] = [];
  private loaded = false;

  async load(): Promise<SaveSlotMeta[]> {
    if (this.loaded) return this.slots;
    this.loaded = true;

    try {
      const rawIndex = await loadState<SaveSlotMeta[]>(SAVE_SLOTS_INDEX_KEY, []);
      const validSlots: SaveSlotMeta[] = [];
      if (Array.isArray(rawIndex)) {
        for (const item of rawIndex) {
          if (!item || typeof item.id !== 'string') continue;
          validSlots.push({
            id: item.id,
            slotName: item.slotName || `${item.ownerName || DEFAULT_OWNER_NAME} — Gün ${item.dayNumber || 1}`,
            note: typeof item.note === 'string' ? item.note : '',
            ownerName: item.ownerName || DEFAULT_OWNER_NAME,
            dayNumber: Number.isFinite(item.dayNumber) ? item.dayNumber : 1,
            dayPhase: item.dayPhase || 'day',
            clockText: item.clockText || '09:00',
            score: Number.isFinite(item.score) ? Math.floor(item.score) : 0,
            difficulty:
              item.difficulty && DIFFICULTY_CONFIG[item.difficulty] ? item.difficulty : DEFAULT_DIFFICULTY,
            catCount: Number.isFinite(item.catCount) ? item.catCount : 3,
            houseCount: item.houseCount === 2 ? 2 : 1,
            hygiene: Number.isFinite(item.hygiene) ? Math.round(item.hygiene) : 100,
            statusSummary:
              item.statusSummary ||
              computeStatusSummary(item.hygiene ?? 100, item.catCount ?? 3, item.houseCount ?? 1),
            savedAt: Number.isFinite(item.savedAt) ? item.savedAt : Date.now(),
          });
        }
      }

      // Migrate legacy single-slot save if slots list is empty
      if (validSlots.length === 0) {
        const legacy = await loadState<SaveDataV1 | null>(SAVE_STORAGE_KEY, null).catch(() => null);
        if (isValidSavePayload(legacy)) {
          const migratedId = 'slot_legacy_1';
          const meta = buildSlotMetaFromSave(migratedId, legacy, `${legacy.ownerName || DEFAULT_OWNER_NAME} — Kayıt 1`, '');
          await saveState(`${SAVE_SLOT_DATA_PREFIX}${migratedId}`, legacy).catch(() => undefined);
          validSlots.push(meta);
          this.slots = validSlots;
          await this.persistIndex().catch(() => undefined);
          return this.slots;
        }
      }

      validSlots.sort((a, b) => b.savedAt - a.savedAt);
      this.slots = validSlots;
    } catch {
      this.slots = [];
    }
    return this.slots;
  }

  getSlots(): SaveSlotMeta[] {
    return this.slots;
  }

  getSlotMeta(id: string): SaveSlotMeta | null {
    return this.slots.find((s) => s.id === id) ?? null;
  }

  async loadSlotData(id: string): Promise<SaveDataV1 | null> {
    try {
      const raw = await loadState<SaveDataV1 | null>(`${SAVE_SLOT_DATA_PREFIX}${id}`, null);
      if (isValidSavePayload(raw)) return raw;
      // Fallback to legacy key if migrated slot wasn't persisted yet
      if (id === 'slot_legacy_1') {
        const legacy = await loadState<SaveDataV1 | null>(SAVE_STORAGE_KEY, null);
        if (isValidSavePayload(legacy)) return legacy;
      }
      return null;
    } catch {
      return null;
    }
  }

  /**
   * Saves a game payload.
   * - If `existingSlotId` is provided and `overwriteExisting` is true, updates that slot in place.
   *   If `customName` / `customNote` are omitted/empty, preserves the existing slot's name/note!
   * - Otherwise creates a new save slot (evicting the oldest if MAX_SAVE_SLOTS is exceeded).
   */
  async saveSlot(
    payload: SaveDataV1,
    opts: {
      existingSlotId?: string | null;
      overwriteExisting?: boolean;
      customName?: string;
      customNote?: string;
    } = {},
  ): Promise<{ meta: SaveSlotMeta; overwritten: boolean }> {
    const existing = opts.existingSlotId ? this.getSlotMeta(opts.existingSlotId) : null;
    const shouldOverwrite = Boolean(existing && opts.overwriteExisting);

    const slotId = shouldOverwrite
      ? existing!.id
      : `slot_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

    const trimmedName = (opts.customName ?? '').trim();
    const trimmedNote = (opts.customNote ?? '').trim();

    const finalName = shouldOverwrite
      ? trimmedName || existing!.slotName
      : trimmedName || `${payload.ownerName || DEFAULT_OWNER_NAME} — Gün ${payload.dayNumber ?? 1}`;

    const finalNote = shouldOverwrite
      ? trimmedNote !== ''
        ? trimmedNote
        : existing!.note
      : trimmedNote;

    const meta = buildSlotMetaFromSave(slotId, payload, finalName, finalNote);

    if (shouldOverwrite) {
      this.slots = this.slots.filter((s) => s.id !== slotId);
    }
    this.slots.unshift(meta);

    // Enforce max save slots
    const removed: SaveSlotMeta[] = [];
    while (this.slots.length > MAX_SAVE_SLOTS) {
      const old = this.slots.pop();
      if (old) removed.push(old);
    }

    await saveState(`${SAVE_SLOT_DATA_PREFIX}${slotId}`, payload);
    // Keep legacy key synced to latest save for seamless quick-continue & autosave
    await saveState(SAVE_STORAGE_KEY, payload).catch(() => undefined);
    for (const old of removed) {
      await deleteState(`${SAVE_SLOT_DATA_PREFIX}${old.id}`).catch(() => undefined);
    }
    await this.persistIndex();

    return { meta, overwritten: shouldOverwrite };
  }

  async deleteSlot(id: string): Promise<boolean> {
    const idx = this.slots.findIndex((s) => s.id === id);
    if (idx === -1) return false;
    this.slots.splice(idx, 1);

    try {
      await deleteState(`${SAVE_SLOT_DATA_PREFIX}${id}`);
      await this.persistIndex();
      // If no slots remain, also clear legacy quick-save key
      if (this.slots.length === 0) {
        await deleteState(SAVE_STORAGE_KEY).catch(() => undefined);
      }
    } catch {
      // Non-fatal
    }
    return true;
  }

  private async persistIndex(): Promise<void> {
    await saveState(SAVE_SLOTS_INDEX_KEY, this.slots);
  }
}
