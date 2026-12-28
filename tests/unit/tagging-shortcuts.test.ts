import { expect, it } from "vitest";
import { taggingShortcut } from "@/features/analysis/tagging-shortcuts";

const goal = { key: "g", event_type: "goal", pre_seconds: 8, post_seconds: 4 };
const press = (
  keys: Partial<KeyboardEvent>,
  state: { canSave?: boolean; editing?: boolean; busy?: boolean } = {},
) =>
  taggingShortcut(
    { key: "", code: "", ctrlKey: false, metaKey: false, shiftKey: false, repeat: false, ...keys },
    { canSave: true, editing: false, busy: false, buttons: [goal], ...state },
  );

it("tags with template keys and T, and undoes or redoes with modifiers", () => {
  expect(press({ key: "g", code: "KeyG" })).toEqual({ action: "tag", button: goal });
  expect(press({ key: "t", code: "KeyT" })).toEqual({ action: "tag" });
  expect(press({ key: "z", code: "KeyZ", ctrlKey: true })).toEqual({ action: "undo" });
  expect(press({ key: "z", code: "KeyZ", metaKey: true })).toEqual({ action: "undo" });
  expect(press({ key: "Z", code: "KeyZ", ctrlKey: true, shiftKey: true })).toEqual({ action: "redo" });
  expect(press({ key: "y", code: "KeyY", ctrlKey: true })).toEqual({ action: "redo" });
  expect(press({ key: "t", code: "KeyT", metaKey: true })).toBeNull();
});

it("never tags while tagging is unavailable, busy or repeating", () => {
  for (const key of ["g", "t"]) {
    expect(press({ key }, { canSave: false })).toBeNull();
    expect(press({ key }, { busy: true })).toBeNull();
    expect(press({ key, repeat: true })).toBeNull();
  }
  expect(press({ key: "z", ctrlKey: true }, { busy: true })).toBeNull();
});

it("saves an open edit with T but never retypes it with a template key", () => {
  expect(press({ key: "t" }, { editing: true })).toEqual({ action: "tag" });
  expect(press({ key: "g" }, { editing: true })).toBeNull();
});

it("keeps playback keys working when tagging is not, including held arrows", () => {
  const off = { canSave: false, busy: true };
  expect(press({ key: " ", code: "Space" }, off)).toEqual({ action: "play" });
  expect(press({ key: "ArrowLeft", repeat: true }, off)).toEqual({ action: "back" });
  expect(press({ key: "ArrowRight", repeat: true }, off)).toEqual({ action: "forward" });
});

it("uses the physical key on Arabic layouts but the typed letter on Latin ones", () => {
  expect(press({ key: "ل", code: "KeyG" })).toEqual({ action: "tag", button: goal });
  expect(press({ key: "ف", code: "KeyT" })).toEqual({ action: "tag" });
  expect(press({ key: "ئ", code: "KeyZ", ctrlKey: true })).toEqual({ action: "undo" });
  expect(press({ key: "w", code: "KeyZ", ctrlKey: true })).toBeNull();
});
