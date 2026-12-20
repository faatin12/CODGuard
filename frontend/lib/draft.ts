// A pasted chat should survive a reload or a login redirect. sessionStorage clears when the tab closes.
const PREFIX = "codguard.draft.";

export function loadDraft<T>(key: string): T | null {
  try {
    return JSON.parse(sessionStorage.getItem(PREFIX + key) ?? "null");
  } catch {
    return null;
  }
}

export function saveDraft(key: string, value: unknown) {
  try {
    if (value) sessionStorage.setItem(PREFIX + key, JSON.stringify(value));
    else sessionStorage.removeItem(PREFIX + key);
  } catch {
    // Storage full or blocked: the draft is a convenience, so ignore.
  }
}
