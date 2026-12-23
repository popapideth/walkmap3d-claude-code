/** Keeps unsaved checking work on the device, so a page reload does not lose it. */
import { validateMap } from '../map/validate.ts';
import type { EditorData } from './api.ts';

export type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const KEY = 'map-editor-draft';

export function saveDraft(store: Store, draft: EditorData): boolean {
  try {
    store.setItem(KEY, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function loadDraft(store: Store): EditorData | null {
  try {
    const draft = JSON.parse(store.getItem(KEY) ?? 'null') as EditorData | null;
    const usable = draft && !validateMap(draft.map).length && Array.isArray(draft.check?.passed) && typeof draft.version === 'string';
    return usable ? draft : null;
  } catch {
    return null;
  }
}

export function clearDraft(store: Store) {
  try {
    store.removeItem(KEY);
  } catch {
    // Nothing was kept, so there is nothing to clear.
  }
}
