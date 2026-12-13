import { act, fireEvent, render, screen } from "@testing-library/react";
import { FullscreenButton } from "./fullscreen-button";
import { exitedFullscreenRecently, useFullscreen } from "./use-fullscreen";

// jsdom has no Fullscreen API; this fakes the parts the hook uses.
let fullscreenElement: Element | null = null;
const requestFullscreen = jest.fn(() => {
  fullscreenElement = document.documentElement;
  document.dispatchEvent(new Event("fullscreenchange"));
  return Promise.resolve();
});
const exitFullscreen = jest.fn(() => {
  fullscreenElement = null;
  document.dispatchEvent(new Event("fullscreenchange"));
  return Promise.resolve();
});

beforeAll(() => {
  Object.defineProperty(document, "fullscreenEnabled", {
    configurable: true,
    get: () => true,
  });
  Object.defineProperty(document, "fullscreenElement", {
    configurable: true,
    get: () => fullscreenElement,
  });
  Object.defineProperty(document, "exitFullscreen", {
    configurable: true,
    value: exitFullscreen,
  });
  document.documentElement.requestFullscreen =
    requestFullscreen as unknown as typeof document.documentElement.requestFullscreen;
});

afterEach(() => {
  fullscreenElement = null;
  jest.useRealTimers();
});

function Harness() {
  const fs = useFullscreen();
  if (!fs.supported) return null;
  return (
    <FullscreenButton
      isFullscreen={fs.isFullscreen}
      onToggle={fs.toggle}
      enterLabel="Fullscreen"
      exitLabel="Exit fullscreen"
    />
  );
}

describe("FullscreenButton + useFullscreen", () => {
  it("enters and leaves real browser fullscreen", async () => {
    render(<Harness />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Fullscreen" }));
    });
    expect(requestFullscreen).toHaveBeenCalledTimes(1);
    const exitButton = screen.getByRole("button", { name: "Exit fullscreen" });
    expect(exitButton).toHaveAttribute("aria-pressed", "true");

    await act(async () => {
      fireEvent.click(exitButton);
    });
    expect(exitFullscreen).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Fullscreen" })).toBeInTheDocument();
    // Escape right after leaving fullscreen must not count as "go back".
    expect(exitedFullscreenRecently()).toBe(true);
    expect(exitedFullscreenRecently(Date.now() + 1_000)).toBe(false);
  });

  it("fades out after the mouse rests in fullscreen and returns on move", async () => {
    jest.useFakeTimers();
    render(<Harness />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Fullscreen" }));
    });
    const button = screen.getByRole("button", { name: "Exit fullscreen" });
    expect(button).not.toHaveAttribute("data-idle");

    act(() => {
      jest.advanceTimersByTime(3_000);
    });
    expect(button).toHaveAttribute("data-idle", "true");

    act(() => {
      fireEvent.pointerMove(window);
    });
    expect(button).not.toHaveAttribute("data-idle");
  });

  it("leaves fullscreen when the presentation unmounts", async () => {
    const { unmount } = render(<Harness />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Fullscreen" }));
    });
    unmount();
    expect(exitFullscreen).toHaveBeenCalled();
  });
});
