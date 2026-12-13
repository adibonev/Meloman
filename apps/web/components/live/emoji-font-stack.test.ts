import { emojiFontStack } from "./emoji-font-stack";

describe("emojiFontStack", () => {
  const stack = emojiFontStack("'Noto Color Emoji', 'Noto Color Emoji Fallback'");
  const families = stack.split(",").map((f) => f.trim());

  it("puts Apple's own emoji font first, so iPhones never use the Noto web font", () => {
    expect(families[0]).toBe('"Apple Color Emoji"');
  });

  it("keeps Noto before Segoe UI Emoji for Windows and Android", () => {
    const noto = families.indexOf("'Noto Color Emoji'");
    expect(noto).toBeGreaterThan(0);
    expect(noto).toBeLessThan(families.indexOf('"Segoe UI Emoji"'));
  });

  it("ends with a generic family", () => {
    expect(families.at(-1)).toBe("sans-serif");
  });
});
