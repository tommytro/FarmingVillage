import {
  migrateSaveData,
  type SaveGameData,
  type SaveMetadata,
  type SaveSlotId,
} from '../sim/saveSchema';

const STORAGE_PREFIX = 'farmingvillage.save.v1.';
const LAST_SLOT_KEY = 'farmingvillage.lastSlot';

export const ALL_SAVE_SLOTS: readonly SaveSlotId[] = ['autosave', 'slot-1', 'slot-2', 'slot-3'];

export interface SlotSummary {
  slotId: SaveSlotId;
  meta: SaveMetadata | null;
}

/**
 * Browser persistence adapter over localStorage + JSON file Export/Import.
 * Future desktop builds (Tauri/Electron) or dedicated Node.js servers can swap only this adapter
 * while reusing the exact same pure-TS `SaveGameData` schema!
 */
export class SaveStorage {
  private keyFor(slotId: SaveSlotId): string {
    return `${STORAGE_PREFIX}${slotId}`;
  }

  saveToSlot(slotId: SaveSlotId, data: SaveGameData): boolean {
    try {
      const payload: SaveGameData = {
        ...data,
        meta: {
          ...data.meta,
          slotId,
          savedAtIso: new Date().toISOString(),
        },
      };
      window.localStorage.setItem(this.keyFor(slotId), JSON.stringify(payload));
      window.localStorage.setItem(LAST_SLOT_KEY, slotId);
      return true;
    } catch (err) {
      console.error('Failed to write save slot:', err);
      return false;
    }
  }

  loadFromSlot(slotId: SaveSlotId): SaveGameData | null {
    try {
      const raw = window.localStorage.getItem(this.keyFor(slotId));
      if (!raw) return null;
      return migrateSaveData(JSON.parse(raw));
    } catch (err) {
      console.error(`Failed to read save slot ${slotId}:`, err);
      return null;
    }
  }

  deleteSlot(slotId: SaveSlotId): void {
    try {
      window.localStorage.removeItem(this.keyFor(slotId));
      if (window.localStorage.getItem(LAST_SLOT_KEY) === slotId) {
        // Point lastSlot to the next most recently saved slot, if any
        const remaining = this.listSlotSummaries()
          .filter((s) => s.meta !== null)
          .sort((a, b) => (b.meta!.savedAtIso > a.meta!.savedAtIso ? 1 : -1));
        if (remaining.length > 0) {
          window.localStorage.setItem(LAST_SLOT_KEY, remaining[0].slotId);
        } else {
          window.localStorage.removeItem(LAST_SLOT_KEY);
        }
      }
    } catch (err) {
      console.error(`Failed to delete save slot ${slotId}:`, err);
    }
  }

  getMostRecentSlotId(): SaveSlotId | null {
    try {
      const pinned = window.localStorage.getItem(LAST_SLOT_KEY) as SaveSlotId | null;
      if (pinned && ALL_SAVE_SLOTS.includes(pinned) && this.loadFromSlot(pinned)) {
        return pinned;
      }
      // Fallback: find newest non-empty slot by ISO timestamp
      const summaries = this.listSlotSummaries()
        .filter((s) => s.meta !== null)
        .sort((a, b) => (b.meta!.savedAtIso > a.meta!.savedAtIso ? 1 : -1));
      return summaries.length > 0 ? summaries[0].slotId : null;
    } catch {
      return null;
    }
  }

  clearMostRecentPointer(): void {
    try {
      window.localStorage.removeItem(LAST_SLOT_KEY);
    } catch {
      // ignore
    }
  }

  listSlotSummaries(): SlotSummary[] {
    return ALL_SAVE_SLOTS.map((slotId) => {
      const loaded = this.loadFromSlot(slotId);
      return { slotId, meta: loaded?.meta ?? null };
    });
  }

  exportSaveJson(data: SaveGameData): void {
    const safeName = data.meta.slotId.replace(/[^a-z0-9-_]/gi, '_');
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    const filename = `farmingvillage-${safeName}-${stamp}.json`;
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  parseImportedSaveJson(text: string): SaveGameData | null {
    try {
      return migrateSaveData(JSON.parse(text));
    } catch {
      return null;
    }
  }
}
