import { isPlayPauseShortcut, isReplayShortcut } from "./host-media-controls";

function key(overrides: Partial<Parameters<typeof isReplayShortcut>[0]> = {}) {
  return {
    code: "KeyR",
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    repeat: false,
    defaultPrevented: false,
    target: document.body,
    ...overrides,
  };
}

describe("isReplayShortcut", () => {
  it("accepts a plain R press, whatever the keyboard layout", () => {
    // `code` is the physical key: the Bulgarian layout types "р" on it.
    expect(isReplayShortcut(key())).toBe(true);
  });

  it("does not clash with the shell's SPACE / P / L / ESC", () => {
    for (const code of ["Space", "KeyP", "KeyL", "Escape"]) {
      expect(isReplayShortcut(key({ code }))).toBe(false);
    }
  });

  it("leaves Ctrl/Cmd+R as the browser reload", () => {
    expect(isReplayShortcut(key({ ctrlKey: true }))).toBe(false);
    expect(isReplayShortcut(key({ metaKey: true }))).toBe(false);
    expect(isReplayShortcut(key({ altKey: true }))).toBe(false);
  });

  it("ignores held-down repeats and keys another handler already took", () => {
    expect(isReplayShortcut(key({ repeat: true }))).toBe(false);
    expect(isReplayShortcut(key({ defaultPrevented: true }))).toBe(false);
  });

  it("ignores typing in a text field", () => {
    expect(
      isReplayShortcut(key({ target: document.createElement("input") }))
    ).toBe(false);
    expect(
      isReplayShortcut(key({ target: document.createElement("textarea") }))
    ).toBe(false);
  });
});

describe("isPlayPauseShortcut", () => {
  it("is a plain SPACE press only", () => {
    expect(isPlayPauseShortcut(key({ code: "Space" }))).toBe(true);
    for (const code of ["KeyR", "KeyP", "Enter"]) {
      expect(isPlayPauseShortcut(key({ code }))).toBe(false);
    }
  });

  it("ignores repeats, modifiers, handled keys and text fields", () => {
    expect(isPlayPauseShortcut(key({ code: "Space", repeat: true }))).toBe(false);
    expect(isPlayPauseShortcut(key({ code: "Space", ctrlKey: true }))).toBe(false);
    expect(
      isPlayPauseShortcut(key({ code: "Space", defaultPrevented: true }))
    ).toBe(false);
    expect(
      isPlayPauseShortcut(
        key({ code: "Space", target: document.createElement("input") })
      )
    ).toBe(false);
  });
});
