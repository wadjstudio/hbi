export type TagButton = {
  key: string;
  event_type: string;
  pre_seconds: number;
  post_seconds: number;
};

type Shortcut =
  | { action: "play" | "back" | "forward" | "undo" | "redo" }
  | { action: "tag"; button?: TagButton };

type Keys = Pick<
  KeyboardEvent,
  "key" | "code" | "ctrlKey" | "metaKey" | "shiftKey" | "repeat"
>;

// Fall back to the physical key only when the layout typed a non-Latin
// character (Arabic), so AZERTY/QWERTZ users keep the letters they see.
function latinKey(e: Keys) {
  const key = e.key.toLowerCase();
  if (/^[a-z0-9]$/.test(key) || key.length > 2) return key;
  return /^(?:Key|Digit)([A-Z0-9])$/.exec(e.code)?.[1]?.toLowerCase() ?? key;
}

export function taggingShortcut(
  e: Keys,
  {
    canSave,
    editing,
    busy,
    buttons,
  }: { canSave: boolean; editing: boolean; busy: boolean; buttons: TagButton[] },
): Shortcut | null {
  if (e.key === "ArrowLeft") return { action: "back" };
  if (e.key === "ArrowRight") return { action: "forward" };
  if (e.repeat) return null;
  if (e.code === "Space") return { action: "play" };
  if (busy) return null;
  const key = latinKey(e);
  if (e.ctrlKey || e.metaKey) {
    if (key === "z") return { action: e.shiftKey ? "redo" : "undo" };
    return key === "y" ? { action: "redo" } : null;
  }
  if (!canSave) return null;
  const button =
    buttons.find((b) => b.key && b.key === e.key.toLowerCase()) ??
    buttons.find((b) => b.key && b.key === key);
  // While editing, T saves the open event; a template key would retype it.
  if (button) return editing ? null : { action: "tag", button };
  return key === "t" ? { action: "tag" } : null;
}
